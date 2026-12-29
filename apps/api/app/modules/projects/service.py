import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.permissions import has_permission
from app.modules.audit.models import ActivityLog, OutboxEvent
from app.modules.auth.models import User
from app.modules.projects.models import Project, ProjectMember
from app.modules.projects.schemas import (
    ActivityItem,
    CreateProjectRequest,
    ProjectMemberOut,
    ProjectOut,
    ProjectOverviewOut,
    StatusBreakdownItem,
    UpcomingDeadlineItem,
    UpdateProjectRequest,
)
from app.modules.tasks.models import Task
from app.modules.workflows.models import Status, Transition, Workflow
from app.modules.workspaces.models import Membership


class ProjectsService:
    def _to_project_out(self, db: Session, project: Project) -> ProjectOut:
        member_count = db.scalar(
            select(func.count(ProjectMember.id)).where(
                ProjectMember.project_id == project.id,
                ProjectMember.workspace_id == project.workspace_id,
            )
        ) or 0
        task_count = db.scalar(
            select(func.count(Task.id)).where(
                Task.project_id == project.id,
                Task.workspace_id == project.workspace_id,
                Task.deleted_at.is_(None),
            )
        ) or 0
        completed_count = db.scalar(
            select(func.count(Task.id))
            .join(Status, Status.id == Task.status_id)
            .where(
                Task.project_id == project.id,
                Task.workspace_id == project.workspace_id,
                Task.deleted_at.is_(None),
                Status.category == "DONE",
            )
        ) or 0
        return ProjectOut(
            id=project.id,
            workspace_id=project.workspace_id,
            key=project.key,
            name=project.name,
            description=project.description,
            color=project.color,
            icon=project.icon,
            due_date=project.due_date,
            archived_at=project.archived_at,
            member_count=int(member_count),
            task_count=int(task_count),
            completed_task_count=int(completed_count),
            created_at=project.created_at,
            updated_at=project.updated_at,
        )

    def _get_project_row(
        self, db: Session, workspace_id: uuid.UUID, project_id: uuid.UUID
    ) -> Project:
        project = db.scalar(
            select(Project).where(
                Project.id == project_id,
                Project.workspace_id == workspace_id,
                Project.deleted_at.is_(None),
            )
        )
        if project is None:
            raise AppError(404, "PROJECT_NOT_FOUND", "Project not found in this workspace.")
        return project

    def list_projects(
        self, db: Session, workspace_id: uuid.UUID, include_archived: bool = False
    ) -> list[ProjectOut]:
        stmt = select(Project).where(
            Project.workspace_id == workspace_id,
            Project.deleted_at.is_(None),
        )
        if not include_archived:
            stmt = stmt.where(Project.archived_at.is_(None))
        stmt = stmt.order_by(Project.created_at.desc())
        projects = db.scalars(stmt).all()
        return [self._to_project_out(db, p) for p in projects]

    def create_project(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        actor: User,
        data: CreateProjectRequest,
    ) -> ProjectOut:
        normalized_key = data.key.strip().upper()
        existing = db.scalar(
            select(Project.id).where(
                Project.workspace_id == workspace_id,
                Project.key == normalized_key,
            )
        )
        if existing is not None:
            raise AppError(
                409,
                "PROJECT_KEY_EXISTS",
                f"Project key '{normalized_key}' already exists in this workspace.",
            )

        project = Project(
            workspace_id=workspace_id,
            key=normalized_key,
            name=data.name.strip(),
            description=data.description.strip() if data.description else None,
            color=data.color,
            icon=data.icon,
            due_date=data.due_date,
            created_by_id=actor.id,
        )
        db.add(project)
        db.flush()

        db.add(
            ProjectMember(
                workspace_id=workspace_id,
                project_id=project.id,
                user_id=actor.id,
                role="LEAD",
            )
        )

        workflow = Workflow(
            workspace_id=workspace_id,
            project_id=project.id,
            name="Default Workflow",
            is_default=True,
        )
        db.add(workflow)
        db.flush()

        st_backlog = Status(
            workspace_id=workspace_id,
            workflow_id=workflow.id,
            name="Backlog",
            slug="backlog",
            category="TODO",
            color="#9A9AA8",
            position="a0",
        )
        st_todo = Status(
            workspace_id=workspace_id,
            workflow_id=workflow.id,
            name="Todo",
            slug="todo",
            category="TODO",
            color="#22D3EE",
            position="a1",
        )
        st_progress = Status(
            workspace_id=workspace_id,
            workflow_id=workflow.id,
            name="In Progress",
            slug="in_progress",
            category="IN_PROGRESS",
            color="#8B5CF6",
            position="a2",
        )
        st_done = Status(
            workspace_id=workspace_id,
            workflow_id=workflow.id,
            name="Done",
            slug="done",
            category="DONE",
            color="#34D399",
            position="a3",
        )
        db.add_all([st_backlog, st_todo, st_progress, st_done])
        db.flush()

        db.add_all(
            [
                Transition(
                    workspace_id=workspace_id,
                    workflow_id=workflow.id,
                    from_status_id=st_backlog.id,
                    to_status_id=st_todo.id,
                    name="Plan",
                ),
                Transition(
                    workspace_id=workspace_id,
                    workflow_id=workflow.id,
                    from_status_id=st_todo.id,
                    to_status_id=st_progress.id,
                    name="Start",
                ),
                Transition(
                    workspace_id=workspace_id,
                    workflow_id=workflow.id,
                    from_status_id=st_progress.id,
                    to_status_id=st_done.id,
                    name="Complete",
                ),
            ]
        )

        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="project",
                entity_id=project.id,
                action="project.created",
                metadata_json={"key": project.key, "name": project.name},
            )
        )
        db.add(
            OutboxEvent(
                workspace_id=workspace_id,
                event_type="project.created",
                aggregate_type="project",
                aggregate_id=project.id,
                payload_json={"key": project.key, "name": project.name},
            )
        )
        db.commit()
        db.refresh(project)
        return self._to_project_out(db, project)

    def get_project(
        self, db: Session, workspace_id: uuid.UUID, project_id: uuid.UUID
    ) -> ProjectOut:
        project = self._get_project_row(db, workspace_id, project_id)
        return self._to_project_out(db, project)

    def update_project(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        project_id: uuid.UUID,
        actor: User,
        membership: Membership,
        data: UpdateProjectRequest,
    ) -> ProjectOut:
        if data.archived is not None and not has_permission(membership.role, "project:archive"):
            raise AppError(
                403,
                "PERMISSION_DENIED",
                "You do not have permission to archive or unarchive projects.",
            )

        project = self._get_project_row(db, workspace_id, project_id)
        fields_set = data.model_fields_set

        if "name" in fields_set and data.name is not None:
            project.name = data.name.strip()
        if "description" in fields_set:
            project.description = data.description.strip() if data.description else None
        if "color" in fields_set and data.color is not None:
            project.color = data.color
        if "icon" in fields_set and data.icon is not None:
            project.icon = data.icon
        if "due_date" in fields_set:
            project.due_date = data.due_date
        if "archived" in fields_set and data.archived is not None:
            project.archived_at = datetime.now(UTC) if data.archived else None

        action = "project.archived" if data.archived is True else (
            "project.unarchived" if data.archived is False else "project.updated"
        )
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="project",
                entity_id=project.id,
                action=action,
                metadata_json={"key": project.key, "name": project.name},
            )
        )
        db.commit()
        db.refresh(project)
        return self._to_project_out(db, project)

    def list_project_members(
        self, db: Session, workspace_id: uuid.UUID, project_id: uuid.UUID
    ) -> list[ProjectMemberOut]:
        self._get_project_row(db, workspace_id, project_id)
        rows = db.execute(
            select(ProjectMember, User)
            .join(User, User.id == ProjectMember.user_id)
            .where(
                ProjectMember.workspace_id == workspace_id,
                ProjectMember.project_id == project_id,
            )
            .order_by(ProjectMember.created_at.asc())
        ).all()
        return [
            ProjectMemberOut(
                id=pm.id,
                user_id=u.id,
                name=u.name,
                email=u.email,
                avatar_url=u.avatar_url,
                role=pm.role,
                joined_at=pm.created_at,
            )
            for pm, u in rows
        ]

    def add_project_member(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        project_id: uuid.UUID,
        actor: User,
        target_user_id: uuid.UUID,
        role: str,
    ) -> ProjectMemberOut:
        self._get_project_row(db, workspace_id, project_id)

        ws_member = db.scalar(
            select(Membership).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id == target_user_id,
            )
        )
        if ws_member is None:
            raise AppError(
                400,
                "USER_NOT_IN_WORKSPACE",
                "Only active members of this workspace can be added to a project.",
            )

        existing = db.scalar(
            select(ProjectMember).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == target_user_id,
            )
        )
        if existing is not None:
            existing.role = role
            pm = existing
        else:
            pm = ProjectMember(
                workspace_id=workspace_id,
                project_id=project_id,
                user_id=target_user_id,
                role=role,
            )
            db.add(pm)

        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="project",
                entity_id=project_id,
                action="project.member_added",
                metadata_json={"target_user_id": str(target_user_id), "role": role},
            )
        )
        db.commit()
        db.refresh(pm)

        user = db.scalar(select(User).where(User.id == target_user_id))
        assert user is not None
        return ProjectMemberOut(
            id=pm.id,
            user_id=user.id,
            name=user.name,
            email=user.email,
            avatar_url=user.avatar_url,
            role=pm.role,
            joined_at=pm.created_at,
        )

    def remove_project_member(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        project_id: uuid.UUID,
        actor: User,
        target_user_id: uuid.UUID,
    ) -> None:
        self._get_project_row(db, workspace_id, project_id)
        pm = db.scalar(
            select(ProjectMember).where(
                ProjectMember.workspace_id == workspace_id,
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == target_user_id,
            )
        )
        if pm is None:
            raise AppError(404, "PROJECT_MEMBER_NOT_FOUND", "Project member not found.")
        db.delete(pm)
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="project",
                entity_id=project_id,
                action="project.member_removed",
                metadata_json={"target_user_id": str(target_user_id)},
            )
        )
        db.commit()

    def get_project_overview(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        project_id: uuid.UUID,
    ) -> ProjectOverviewOut:
        project_out = self.get_project(db, workspace_id, project_id)
        members = self.list_project_members(db, workspace_id, project_id)

        statuses = db.scalars(
            select(Status)
            .join(Workflow, Workflow.id == Status.workflow_id)
            .where(
                Workflow.workspace_id == workspace_id,
                Workflow.project_id == project_id,
                Workflow.deleted_at.is_(None),
            )
            .order_by(Status.position.asc())
        ).all()

        counts_rows = db.execute(
            select(Task.status_id, func.count(Task.id))
            .where(
                Task.workspace_id == workspace_id,
                Task.project_id == project_id,
                Task.deleted_at.is_(None),
            )
            .group_by(Task.status_id)
        ).all()
        counts_by_status = {row[0]: int(row[1]) for row in counts_rows}

        breakdown: list[StatusBreakdownItem] = []
        total_tasks = 0
        completed_tasks = 0
        in_progress_tasks = 0
        todo_tasks = 0

        for st in statuses:
            cnt = counts_by_status.get(st.id, 0)
            total_tasks += cnt
            if st.category == "DONE":
                completed_tasks += cnt
            elif st.category == "IN_PROGRESS":
                in_progress_tasks += cnt
            else:
                todo_tasks += cnt
            breakdown.append(
                StatusBreakdownItem(
                    id=st.id,
                    name=st.name,
                    category=st.category,
                    color=st.color,
                    count=cnt,
                )
            )

        completion_percent = (
            round((completed_tasks / total_tasks) * 100) if total_tasks > 0 else 0
        )

        deadline_rows = db.execute(
            select(Task, Status.name, User.name)
            .join(Status, Status.id == Task.status_id)
            .outerjoin(User, User.id == Task.assignee_id)
            .where(
                Task.workspace_id == workspace_id,
                Task.project_id == project_id,
                Task.deleted_at.is_(None),
                Task.due_at.is_not(None),
                Status.category != "DONE",
            )
            .order_by(Task.due_at.asc())
            .limit(10)
        ).all()

        upcoming_deadlines = [
            UpcomingDeadlineItem(
                id=t.id,
                key=t.key,
                title=t.title,
                priority=t.priority,
                due_at=t.due_at,  # type: ignore[arg-type]
                status_name=status_name,
                assignee_name=assignee_name,
            )
            for t, status_name, assignee_name in deadline_rows
        ]

        project_task_ids_subq = select(Task.id).where(
            Task.workspace_id == workspace_id,
            Task.project_id == project_id,
        )
        activity_rows = db.execute(
            select(ActivityLog, User.name)
            .outerjoin(User, User.id == ActivityLog.actor_id)
            .where(
                ActivityLog.workspace_id == workspace_id,
                or_(
                    (ActivityLog.entity_type == "project")
                    & (ActivityLog.entity_id == project_id),
                    (ActivityLog.entity_type == "task")
                    & (ActivityLog.entity_id.in_(project_task_ids_subq)),
                ),
            )
            .order_by(ActivityLog.created_at.desc())
            .limit(15)
        ).all()

        recent_activity = [
            ActivityItem(
                id=log.id,
                action=log.action,
                entity_type=log.entity_type,
                entity_id=log.entity_id,
                actor_name=actor_name,
                metadata=log.metadata_json,
                created_at=log.created_at,
            )
            for log, actor_name in activity_rows
        ]

        return ProjectOverviewOut(
            project=project_out,
            total_tasks=total_tasks,
            completed_tasks=completed_tasks,
            in_progress_tasks=in_progress_tasks,
            todo_tasks=todo_tasks,
            completion_percent=completion_percent,
            status_breakdown=breakdown,
            upcoming_deadlines=upcoming_deadlines,
            recent_activity=recent_activity,
            members=members,
        )


projects_service = ProjectsService()
