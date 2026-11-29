from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator

from app.schemas.auth import validate_password


class UserSettingsUpdate(BaseModel):
    theme: Literal["dark", "light", "system"] | None = None
    motion: bool | None = None
    sound: bool | None = None
    volume: float | None = Field(default=None, ge=0, le=1)
    daily_goal: int | None = Field(default=None, ge=1, le=50)
    music_on_focus: bool | None = None
    timezone: str | None = Field(default=None, max_length=64)
    # Privacy
    invisible: bool | None = None  # friends see you as offline
    show_activity: bool | None = None  # friends see what area you're in
    # Personalisation
    tour_version: int | None = Field(default=None, ge=0, le=1000)  # last guided tour finished or skipped
    narration: bool | None = None  # read the tour and guides aloud
    ui_sounds: bool | None = None  # clicks on buttons (sound must also be on)
    voice_name: str | None = Field(default=None, max_length=128)  # browser voice; "" = clearest available
    speech_rate: float | None = Field(default=None, ge=0.5, le=1.5)
    accent: Literal["violet", "ocean", "emerald", "sunset", "rose", "gold"] | None = None
    hidden_widgets: list[Literal["quests", "goal", "streak", "due", "activity", "solved", "recent", "accounts"]] | None = Field(default=None, max_length=8)

    @field_validator("timezone")
    @classmethod
    def check_tz(cls, v: str | None) -> str | None:
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown timezone") from None
        return v


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=64)
    settings: UserSettingsUpdate | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    _password = field_validator("new_password")(validate_password)
