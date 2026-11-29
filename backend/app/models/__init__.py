"""Import every model so Base.metadata (and Alembic autogenerate) sees the full schema."""

from app.models.base import Base
from app.models.extras import Contest, ContestReminder, UpsolveItem, VideoLink
from app.models.learning import (
    CheatSheet,
    CodeSubmission,
    CodeTemplate,
    FocusSession,
    Mistake,
    Note,
    RevisionLog,
    SolveSnapshot,
)
from app.models.practice import (
    AiRequest,
    CompanyOaNote,
    HintRequest,
    InterviewPlan,
    InterviewSession,
    MockContest,
    MockContestProblem,
)
from app.models.problem import Company, Problem, ProblemLink, ProblemStatement, ProblemTopic, SeedList, SeedListItem, Topic, problem_companies
from app.models.social import (
    Badge,
    ChatMessage,
    Duel,
    Feedback,
    Friendship,
    League,
    LeagueMember,
    SharedProblem,
    UserBadge,
    XpEvent,
)
from app.models.tracking import ActivityDay, SolveSession, UserProblem
from app.models.user import ApiToken, EmailOtp, PlatformAccount, RefreshToken, User

__all__ = [name for name in dir() if not name.startswith("_")]
