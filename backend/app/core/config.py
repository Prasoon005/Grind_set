from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Grindset API"
    environment: str = "development"  # development | test | production
    api_prefix: str = "/api"

    database_url: str = "postgresql+psycopg://grindset:grindset@localhost:5432/grindset"

    # Security
    secret_key: str = "dev-insecure-secret-key-change-me-in-prod"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    totp_challenge_minutes: int = 5
    otp_minutes: int = 10
    otp_max_attempts: int = 5
    otp_resend_cooldown_seconds: int = 60

    # CORS / cookies
    frontend_origin: str = "http://localhost:3000"
    extra_cors_origins: list[str] = []
    cookie_secure: bool = False
    cookie_samesite: str = "lax"  # "none" in production when frontend and API are on different sites

    # Email. Brevo's HTTP API wins (works on hosts that block SMTP ports, such as Render's free plan),
    # then SMTP (Gmail app password / Brevo relay), then Resend; with none, codes print to the console.
    brevo_api_key: str | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    resend_api_key: str | None = None
    email_from: str | None = None  # defaults to "Grindset <SMTP_USER>"

    @property
    def email_backend(self) -> str:
        if self.brevo_api_key:
            return "brevo"
        if self.smtp_host and self.smtp_user and self.smtp_password:
            return "smtp"
        if self.resend_api_key:
            return "resend"
        return "console"

    @property
    def email_sender(self) -> str:
        if self.email_from:
            return self.email_from
        if self.email_backend in ("smtp", "brevo") and self.smtp_user:
            return f"Grindset <{self.smtp_user}>"
        return "Grindset <onboarding@resend.dev>"

    rate_limit_enabled: bool = True

    # Code runner (Judge0). Default: free public Judge0 CE.
    judge0_url: str = "https://ce.judge0.com"
    judge0_rapidapi_key: str | None = None

    # AI (Gemini free tier). Without a key, AI features use a local fallback.
    gemini_api_key: str | None = None
    # Aliases track Google's current models (fixed names get retired for new keys).
    gemini_model: str = "gemini-flash-latest"
    gemini_fallback_models: list[str] = ["gemini-flash-lite-latest", "gemini-3.1-flash-lite"]
    ai_daily_limit: int = 60

    # Background jobs
    scheduler_enabled: bool = True
    sync_interval_hours: int = 4

    @field_validator("database_url")
    @classmethod
    def normalise_db_url(cls, v: str) -> str:
        # Supabase/Neon/Render hand out postgres:// URLs; SQLAlchemy needs the driver.
        if v.startswith("postgres://"):
            v = "postgresql+psycopg://" + v[len("postgres://"):]
        elif v.startswith("postgresql://"):
            v = "postgresql+psycopg://" + v[len("postgresql://"):]
        return v

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def cors_origins(self) -> list[str]:
        return [self.frontend_origin, *self.extra_cors_origins]


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.is_production and s.secret_key == "dev-insecure-secret-key-change-me-in-prod":
        raise RuntimeError("SECRET_KEY must be set in production")
    return s


settings = get_settings()
