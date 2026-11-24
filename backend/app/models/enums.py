import enum


class OtpPurpose(str, enum.Enum):
    verify_email = "verify_email"
    reset_password = "reset_password"


class Platform(str, enum.Enum):
    leetcode = "leetcode"
    codeforces = "codeforces"
    codingninjas = "codingninjas"
    gfg = "gfg"
    cses = "cses"
    interviewbit = "interviewbit"
    codechef = "codechef"
    hackerrank = "hackerrank"
    atcoder = "atcoder"
    other = "other"


class Difficulty(str, enum.Enum):
    easy = "easy"
    medium = "medium"
    hard = "hard"


class LadderTier(str, enum.Enum):
    easy = "easy"
    classic = "classic"
    hard = "hard"


class ProblemDomain(str, enum.Enum):
    dsa = "dsa"
    sql = "sql"
    gate = "gate"


class ProblemStatus(str, enum.Enum):
    todo = "todo"
    solved = "solved"
    attempted = "attempted"
    stuck = "stuck"
    revise_later = "revise_later"


class Language(str, enum.Enum):
    cpp = "cpp"
    java = "java"
    python = "python"


class NoteSource(str, enum.Enum):
    text = "text"
    voice = "voice"


class MistakeCategory(str, enum.Enum):
    off_by_one = "off_by_one"
    overflow = "overflow"
    wrong_pattern = "wrong_pattern"
    edge_case = "edge_case"
    tle = "tle"
    other = "other"


class RevisionMode(str, enum.Enum):
    revise2 = "revise2"
    spaced = "spaced"
    revise_only = "revise_only"
    topic = "topic"
    fill_blanks = "fill_blanks"
    bug_hunt = "bug_hunt"
    pattern_flash = "pattern_flash"


class RevisionResult(str, enum.Enum):
    remembered = "remembered"
    partial = "partial"
    forgot = "forgot"


class ContestStatus(str, enum.Enum):
    active = "active"
    finished = "finished"
    abandoned = "abandoned"


class AiRequestKind(str, enum.Enum):
    note_convert = "note_convert"
    cheat_sheet = "cheat_sheet"
    mistake_classify = "mistake_classify"
    hint = "hint"
    explain_check = "explain_check"
    interviewer = "interviewer"
    tle_predict = "tle_predict"
    edge_cases = "edge_cases"
    bug_hunt = "bug_hunt"
    countdown_plan = "countdown_plan"


class CompanyTier(str, enum.Enum):
    product = "product"
    service = "service"
    startup = "startup"


class FriendshipStatus(str, enum.Enum):
    pending = "pending"
    accepted = "accepted"
    blocked = "blocked"


class DuelStatus(str, enum.Enum):
    pending = "pending"
    active = "active"
    finished = "finished"
    declined = "declined"
    expired = "expired"


class BadgeKind(str, enum.Enum):
    topic = "topic"
    streak = "streak"
    milestone = "milestone"
    special = "special"
