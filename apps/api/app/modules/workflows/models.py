import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)
from app.db.types import GUID


class Workflow(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "workflows"

    workspace_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    statuses: Mapped[list["Status"]] = relationship(
        back_populates="workflow", cascade="all, delete-orphan"
    )
    transitions: Mapped[list["Transition"]] = relationship(
        back_populates="workflow", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_workflows_workspace_project", "workspace_id", "project_id"),
    )


class Status(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "statuses"

    workspace_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    workflow_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("workflows.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    slug: Mapped[str] = mapped_column(String(64), nullable=False)
    category: Mapped[str] = mapped_column(String(24), nullable=False, default="TODO")
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="#9A9AA8")
    position: Mapped[str] = mapped_column(String(64), nullable=False)
    wip_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)

    workflow: Mapped["Workflow"] = relationship(back_populates="statuses")

    __table_args__ = (
        UniqueConstraint("workflow_id", "slug", name="uq_statuses_workflow_slug"),
        Index("ix_statuses_workspace_workflow_pos", "workspace_id", "workflow_id", "position"),
    )


class Transition(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "transitions"

    workspace_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    workflow_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("workflows.id", ondelete="CASCADE"), nullable=False
    )
    from_status_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("statuses.id", ondelete="CASCADE"), nullable=False
    )
    to_status_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("statuses.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str | None] = mapped_column(String(80), nullable=True)

    workflow: Mapped["Workflow"] = relationship(back_populates="transitions")

    __table_args__ = (
        UniqueConstraint(
            "workflow_id",
            "from_status_id",
            "to_status_id",
            name="uq_transitions_workflow_from_to",
        ),
        CheckConstraint(
            "from_status_id != to_status_id",
            name="ck_transitions_distinct_statuses",
        ),
        Index("ix_transitions_workspace_workflow", "workspace_id", "workflow_id"),
    )
