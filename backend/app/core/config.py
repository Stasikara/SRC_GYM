"""Application configuration (Pydantic settings from environment variables)."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_ENV: str = "development"
    APP_DEBUG: bool = True
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8000

    BOT_TOKEN: str = ""
    BOT_USERNAME: str = ""
    MINI_APP_URL: str = ""

    POSTGRES_USER: str = "srcgym"
    POSTGRES_PASSWORD: str = "change_me_in_production"
    POSTGRES_DB: str = "srcgym"
    POSTGRES_HOST: str = "db"
    POSTGRES_PORT: int = 5432

    DATABASE_URL: str = (
        "postgresql+asyncpg://srcgym:change_me_in_production@db:5432/srcgym"
    )

    CORS_ORIGINS: str = "https://your-domain.com,https://web.telegram.org"
    SECRET_KEY: str = "change_me_in_production"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


settings = Settings()
