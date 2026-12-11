"""Test script to verify Stage 2.1 fixes for SRC_GYM."""

import asyncio
import sys
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text

DATABASE_URL = "postgresql+asyncpg://srcgym:change_me_in_production@localhost:5432/srcgym"

async def test_db_connection():
    """Test database connectivity."""
    try:
        engine = create_async_engine(DATABASE_URL, echo=False)
        async with engine.begin() as conn:
            result = await conn.execute(text("SELECT 1"))
        print("✅ Database connection successful")
        await engine.dispose()
        return True
    except Exception as e:
        print(f"❌ Database connection failed: {e}")
        return False

async def main():
    print("SRC_GYM - Stage 2.1 Verification")
    print("=" * 40)

    db_ok = await test_db_connection()

    if db_ok:
        print("\n✅ Database is available - proceeding with verification")
    else:
        print("\n⚠️  Database not available - check PostgreSQL setup")

    print("\nNote: Full endpoint testing requires running the FastAPI app")
    print("with a live PostgreSQL instance containing the migration tables.")

asyncio.run(main())