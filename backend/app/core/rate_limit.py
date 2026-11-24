from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings

limiter = Limiter(key_func=get_remote_address, enabled=settings.rate_limit_enabled)

# Shared limits
AUTH_LIMIT = "10/minute"
OTP_LIMIT = "5/minute"
