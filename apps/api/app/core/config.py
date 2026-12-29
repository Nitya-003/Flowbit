from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_db_url() -> str:
    api_dir = Path(__file__).resolve().parents[2]
    return f"sqlite:///{(api_dir / 'flowbit.db').as_posix()}"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    web_origin: str = "http://127.0.0.1:5173"
    database_url: str = _default_db_url()

    jwt_secret: str = "flowbit-dev-secret-change-in-production-32chars"
    jwt_access_ttl_seconds: int = 900
    refresh_token_ttl_days: int = 30
    cookie_secure: bool = False

    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://127.0.0.1:8000/api/v1/auth/google/callback"

    ai_provider: str = "openai"
    ai_model: str = "gpt-4o-mini"
    ai_api_key: str = ""
    ai_api_base_url: str = "https://api.openai.com/v1"
    ai_timeout_seconds: float = 15.0
    ai_max_retries: int = 1
    ai_rate_limit_per_minute: int = 20
    ai_daily_user_cap: int = 50


settings = Settings()
