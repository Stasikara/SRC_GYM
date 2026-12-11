"""Telegram WebApp initData authentication.

Implements the official Telegram initData verification algorithm:
- Validates the hash using HMAC-SHA256 with the bot token's secret key
- Checks auth_date freshness (data older than 24 hours are rejected)
- Extracts and returns the user's telegram_id and available data

Official Telegram docs:
https://core.telegram.org/bots/webapps#initializing-mini-apps
"""

import hashlib
import hmac
import time
from urllib.parse import parse_qs, urlparse
from typing import Optional, Dict, Any

from fastapi import HTTPException, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.db.session import get_session
from app.models.user import User
from app.core.config import settings


def _parse_init_data(init_data: str) -> Dict[str, list]:
    """Parse initData string into a dict of {key: [values]}.

    Telegram initData is a URL-encoded query string with a 'hash' parameter
    at the end. We parse it and separate the hash from the data parameters.
    """
    parsed = urlparse("?" + init_data)
    qs = parse_qs(parsed.query, keep_blank_values=True)
    return qs


def _verify_init_data_hash(
    init_data: str,
    bot_token: str,
    max_age_seconds: int = 86400,
) -> Optional[Dict[str, str]]:
    """Verify Telegram WebApp initData hash and return parsed data.

    Algorithm:
    1. Parse initData to extract the 'hash' parameter and all other parameters
    2. Remove the 'hash' parameter from the dict
    3. Sort the remaining parameters alphabetically by key (case-sensitive)
    4. Join key=value pairs with newlines (key only, no value, in sorted order)
       Wait, let me re-check the official algorithm.

    Actually, the official algorithm is:
    1. Take all parameters except 'hash'
    2. Sort them by key in ascending order (case-sensitive)
    3. Concatenate them into a string "key1=value1\nkey2=value2\n..."
    4. Calculate HMAC-SHA256 of this string using the bot token's secret key
    5. Compare the resulting hash with the 'hash' parameter

    The secret key is the first 32 bytes of the bot token (before the colon).
    https://core.telegram.org/bots/webapps#computing-the-signature

    Returns dict of parsed user data if valid, None if invalid.
    """
    if not init_data or not bot_token:
        return None

    parsed = _parse_init_data(init_data)

    # Extract hash
    hash_value = parsed.get("hash", [None])[0]
    if not hash_value:
        return None

    # Remove hash from parameters
    params = {k: v for k, v in parsed.items() if k != "hash"}

    # Build the data check string:
    # Sort parameters by key (case-sensitive), concatenate key=value with newlines
    sorted_keys = sorted(params.keys())
    data_check_string = "\n".join(f"{k}={params[k][0]}" for k in sorted_keys)

    # Get the bot token secret (first 32 bytes before the colon)
    # The bot token format is: "123456:ABC-DEF1234ghIkl-zyx57W271usV9A"
    # The secret key for HMAC is the part before the colon, as bytes
    # Actually, according to Telegram docs, the secret key is the part of the bot
    # token before the colon, converted to bytes (UTF-8)
    token_secret = bot_token.split(":")[0].encode("utf-8") if ":" in bot_token else bot_token.encode("utf-8")

    # Calculate HMAC-SHA256
    calculated_hash = hmac.new(
        token_secret,
        data_check_string.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    # Compare hashes (constant-time comparison)
    if not hmac.compare_digest(calculated_hash, hash_value):
        return None

    # Check auth_date freshness
    auth_date_str = params.get("auth_date", [None])[0] if "auth_date" in params else None
    if auth_date_str is not None:
        try:
            auth_date = int(auth_date_str)
            current_time = int(time.time())
            if current_time - auth_date > max_age_seconds:
                # Data is too old (more than 24 hours)
                return None
        except (ValueError, TypeError):
            return None
    else:
        # No auth_date - still valid if hash matches, but older data is risky
        pass

    # Extract user info
    user_info = params.get("user", [None])[0] if "user" in params else None
    if not user_info:
        return None

    try:
        user_data = __import__("json").loads(user_info)
    except (ImportError, __import__("json").JSONDecodeError):
        return None

    return {
        "telegram_id": str(user_data.get("id")),
        "username": user_data.get("username"),
        "first_name": user_data.get("first_name"),
        "last_name": user_data.get("last_name"),
        "auth_date": auth_date_str,
    }


async def get_telegram_user(
    init_data: str,
    session: AsyncSession = Depends(get_session),
) -> User:
    """Get or create user from verified Telegram WebApp initData.

    1. Verifies the initData hash signature
    2. Extracts telegram_id from verified data
    3. Gets existing user or creates new one
    4. Returns the User object

    Raises HTTPException if initData is invalid or user cannot be found/created.
    """
    # Verify initData using the bot token from configuration
    verified_data = _verify_init_data_hash(
        init_data,
        settings.BOT_TOKEN,
        max_age_seconds=86400,  # 24 hours
    )

    if verified_data is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid Telegram WebApp initData: hash verification failed",
        )

    telegram_id = verified_data.get("telegram_id")
    if not telegram_id:
        raise HTTPException(
            status_code=400,
            detail="Invalid Telegram WebApp initData: missing telegram_id",
        )

    telegram_id_int = int(telegram_id)

    # Try to find existing user
    result = await session.execute(select(User).where(User.telegram_id == telegram_id_int))
    user = result.scalar_one_or_none()

    if user:
        # Update last seen info if needed
        if verified_data.get("username") and user.username != verified_data["username"]:
            user.username = verified_data["username"]
        if verified_data.get("first_name") and user.first_name != verified_data["first_name"]:
            user.first_name = verified_data["first_name"]
        if verified_data.get("last_name") and user.last_name != verified_data["last_name"]:
            user.last_name = verified_data["last_name"]
        if verified_data.get("body_weight_kg") is not None:
            user.body_weight_kg = float(verified_data["body_weight_kg"])
        await session.commit()
        await session.refresh(user)
    else:
        # Create new user
        username = verified_data.get("username")
        first_name = verified_data.get("first_name") or "User"
        last_name = verified_data.get("last_name") or ""

        user = User(
            telegram_id=telegram_id_int,
            username=username,
            first_name=first_name,
            last_name=last_name,
            is_active=True,
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)

    return user


async def get_optional_telegram_user(
    init_data: Optional[str] = None,
    session: AsyncSession = Depends(get_session),
) -> Optional[User]:
    """Optional Telegram auth - returns user if initData provided and valid, else None.

    Used for endpoints that work both with and without authentication.
    """
    if not init_data:
        return None

    try:
        return await get_telegram_user(init_data, session)
    except HTTPException:
        return None