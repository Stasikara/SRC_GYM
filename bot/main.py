"""Telegram bot entry point for SRC_GYM.

The bot is intentionally thin: it greets the athlete and opens the Telegram
Mini App, where all data operations happen (authenticated with initData).
"""

import logging
import os

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update, WebAppInfo
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("srcgym-bot")
# httpx logs the full request URL at INFO, which contains the bot token.
logging.getLogger("httpx").setLevel(logging.WARNING)

WELCOME_TEXT = (
    "SRC_GYM — планировщик силовых циклов.\n\n"
    "Откройте мини-приложение, чтобы вести циклы, микроциклы и тренировки."
)

HELP_TEXT = (
    "Доступные команды:\n"
    "/start — открыть мини-приложение\n"
    "/create_cycle — как создать тренировочный цикл\n"
    "/help — эта справка"
)


def _mini_app_url() -> str:
    url = os.getenv("MINI_APP_URL", "").strip()
    if not url or "your-domain.com" in url:
        return ""
    return url


def _app_keyboard() -> InlineKeyboardMarkup | None:
    url = _mini_app_url()
    if not url:
        return None
    return InlineKeyboardMarkup(
        [[InlineKeyboardButton("Открыть SRC_GYM", web_app=WebAppInfo(url=url))]]
    )


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """/start — greet and offer the Mini App button."""
    if update.effective_message is None:
        return

    if _mini_app_url():
        await update.effective_message.reply_text(WELCOME_TEXT, reply_markup=_app_keyboard())
    else:
        await update.effective_message.reply_text(
            WELCOME_TEXT
            + "\n\nMini App URL не настроен: задайте MINI_APP_URL (https) в .env и перезапустите бота."
        )


async def create_cycle_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """/create_cycle — explain that cycles are created inside the Mini App."""
    if update.effective_message is None:
        return

    text = (
        "Циклы создаются в мини-приложении:\n"
        "1. Откройте SRC_GYM.\n"
        "2. Нажмите «Создать цикл» и задайте название.\n"
        "3. Внутри цикла добавьте микроциклы, дни и упражнения."
    )
    await update.effective_message.reply_text(text, reply_markup=_app_keyboard())


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """/help — command list."""
    if update.effective_message is None:
        return
    await update.effective_message.reply_text(HELP_TEXT, reply_markup=_app_keyboard())


async def web_app_data_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Acknowledge data sent from the Mini App (telegram.WebApp.sendData)."""
    if update.effective_message is None:
        return
    await update.effective_message.reply_text(
        "Данные из мини-приложения получены.",
        reply_markup=_app_keyboard(),
    )


async def error_handler(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    logger.exception("Bot error while handling update", exc_info=context.error)


def main() -> None:
    token = os.getenv("BOT_TOKEN", "").strip()
    if not token:
        logger.error("BOT_TOKEN is not set — bot cannot start")
        return

    application = Application.builder().token(token).build()

    application.add_handler(CommandHandler("start", start_command))
    application.add_handler(CommandHandler("create_cycle", create_cycle_command))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, web_app_data_handler))
    application.add_error_handler(error_handler)

    logger.info("SRC_GYM bot started (Mini App URL: %s)", _mini_app_url() or "not configured")
    application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
