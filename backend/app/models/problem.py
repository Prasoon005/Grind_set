"""Module 1: question bank (topics, canonical problems, platform links, companies)."""

import uuid
from typing import Any

from sqlalchemy import JSON, Boolean, Column, ForeignKey, Index, Integer, String, Table, Text, UniqueConstraint, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, Created, Timestamps, UUIDPk, str_enum
from app.models.enums import CompanyTier, Difficulty, LadderTier, Platform, ProblemDomain


class Topic(UUIDPk, Created, Base):
    """A topic (Arrays, DP) or a sub-pattern (DP > Knapsack) via parent_id."""

    __tablename__ = "topics"

    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(96))
    description: Mapped[str | None] = mapped_column(Text)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"), index=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    icon: Mapped[str | None] = mapped_column(String(32))

    parent: Mapped["Topic | None"] = relationship(remote_side="Topic.id", back_populates="children")
    children: Mapped[list["Topic"]] = relationship(back_populates="parent", order_by="Topic.order_index")


class ProblemTopic(Base):
    __tablename__ = "problem_topics"

    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True)
    topic_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True)
    ladder_tier: Mapped[LadderTier] = mapped_column(str_enum(LadderTier, "ladder_tier"), default=LadderTier.classic)
    ladder_order: Mapped[int] = mapped_column(Integer, default=0)


problem_companies = Table(
    "problem_companies",
    Base.metadata,
    Column("problem_id", Uuid, ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True),
    Column("company_id", Uuid, ForeignKey("companies.id", ondelete="CASCADE"), primary_key=True),
    Column("frequency", Integer, nullable=False, default=1),
)


class Problem(UUIDPk, Timestamps, Base):
    """One canonical problem; the same problem on several platforms has several links."""

    __tablename__ = "problems"

    title: Mapped[str] = mapped_column(String(256))
    slug: Mapped[str] = mapped_column(String(256), index=True)
    domain: Mapped[ProblemDomain] = mapped_column(str_enum(ProblemDomain, "problem_domain"), default=ProblemDomain.dsa)
    difficulty: Mapped[Difficulty | None] = mapped_column(str_enum(Difficulty, "difficulty"))
    rating: Mapped[int | None] = mapped_column(Integer)  # e.g. Codeforces rating
    frequency: Mapped[int] = mapped_column(Integer, default=0)  # how often asked / listed
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    meta: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # e.g. GATE year/marks, seed list names

    is_premium: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", index=True)  # LeetCode Premium
    # Custom problems are private to their creator.
    is_custom: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)

    links: Mapped[list["ProblemLink"]] = relationship(back_populates="problem", cascade="all, delete-orphan")
    topics: Mapped[list[Topic]] = relationship(secondary="problem_topics")
    companies: Mapped[list["Company"]] = relationship(secondary=problem_companies, back_populates="problems")


class ProblemLink(UUIDPk, Created, Base):
    __tablename__ = "problem_links"

    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    platform: Mapped[Platform] = mapped_column(str_enum(Platform, "platform"))
    url: Mapped[str] = mapped_column(String(512), unique=True)
    external_id: Mapped[str | None] = mapped_column(String(160), index=True)
    platform_difficulty: Mapped[str | None] = mapped_column(String(32))
    # NULL = shared link; set = a link a user attached to a shared problem (visible only to them).
    added_by_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)

    problem: Mapped[Problem] = relationship(back_populates="links")


class Company(UUIDPk, Created, Base):
    __tablename__ = "companies"

    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(96))
    tier: Mapped[CompanyTier] = mapped_column(str_enum(CompanyTier, "company_tier"), default=CompanyTier.product)

    problems: Mapped[list[Problem]] = relationship(secondary=problem_companies, back_populates="companies")


class SeedList(UUIDPk, Created, Base):
    """Curated lists such as Striver A2Z, NeetCode 150, Love Babbar 450."""

    __tablename__ = "seed_lists"

    slug: Mapped[str] = mapped_column(String(64), unique=True)
    name: Mapped[str] = mapped_column(String(96))
    source_url: Mapped[str | None] = mapped_column(String(512))


class SeedListItem(Base):
    __tablename__ = "seed_list_items"
    __table_args__ = (UniqueConstraint("seed_list_id", "position"),)

    seed_list_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("seed_lists.id", ondelete="CASCADE"), primary_key=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True)
    position: Mapped[int] = mapped_column(Integer)


class ProblemStatement(UUIDPk, Timestamps, Base):
    """Statement + sample tests shown beside the editor.

    user_id set: text that user pasted, visible only to them. NULL: shared, from an openly licensed source.
    """

    __tablename__ = "problem_statements"
    __table_args__ = (
        UniqueConstraint("problem_id", "user_id"),
        # NULLs don't collide in a unique constraint, so the shared row needs its own index.
        Index("uq_problem_statements_shared", "problem_id", unique=True,
              postgresql_where=text("user_id IS NULL"), sqlite_where=text("user_id IS NULL")),
    )

    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text)  # Markdown
    examples: Mapped[list[dict[str, str]]] = mapped_column(JSON, default=list)  # [{input, output}]
    source: Mapped[str] = mapped_column(String(16))  # user / cses
    source_url: Mapped[str | None] = mapped_column(String(512))
