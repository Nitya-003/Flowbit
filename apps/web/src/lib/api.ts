import type { AuthSessionResponse, AuthUser, WorkspaceRole } from '@flowbit/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('flowbit_csrf='));
  return match ? decodeURIComponent(match.split('=')[1] ?? '') : null;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  role: WorkspaceRole;
  memberCount: number;
  createdAt: string;
}

export interface MemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface InvitationDto {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
}

export interface ProjectDto {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  dueDate: string | null;
  archivedAt: string | null;
  memberCount: number;
  taskCount: number;
  completedTaskCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: 'LEAD' | 'CONTRIBUTOR' | 'VIEWER';
  joinedAt: string;
}

export interface ProjectOverviewDto {
  project: ProjectDto;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  todoTasks: number;
  completionPercent: number;
  statusBreakdown: {
    id: string;
    name: string;
    category: string;
    color: string;
    count: number;
  }[];
  upcomingDeadlines: {
    id: string;
    key: string;
    title: string;
    priority: string;
    dueAt: string;
    statusName: string;
    assigneeName: string | null;
  }[];
  recentActivity: {
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorName: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }[];
  members: ProjectMemberDto[];
}

export interface TaskDto {
  id: string;
  workspaceId: string;
  projectId: string;
  statusId: string;
  assigneeId: string | null;
  number: number;
  key: string;
  title: string;
  description: string | null;
  priority: string;
  estimate: number | null;
  position: string;
  version: number;
  dueAt: string | null;
  createdAt: string;
}

export interface CommentDto {
  id: string;
  workspaceId: string;
  taskId: string;
  authorId: string;
  authorName: string;
  parentCommentId: string | null;
  body: string;
  createdAt: string;
}

export interface AiBreakdownDraftDto {
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  estimate: number | null;
}

export interface AiProjectSummaryDto {
  summary: string;
  highlights: string[];
  counts: {
    completedCount: number;
    inProgressCount: number;
    overdueCount: number;
    blockedCount: number;
  };
  mentionedTasks: {
    taskId: string;
    key: string;
    title: string;
    statusName: string;
  }[];
  generatedAt: string;
}

export interface AiCatchUpItemDto {
  text: string;
  sourceCommentId: string;
  authorName: string;
  commentCreatedAt: string;
}

export interface AiCatchUpActionItemDto extends AiCatchUpItemDto {
  suggestedTitle: string;
  suggestedPriority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
}

export interface AiCatchUpDto {
  decisions: AiCatchUpItemDto[];
  openQuestions: AiCatchUpItemDto[];
  actionItems: AiCatchUpActionItemDto[];
  commentCount: number;
  generatedAt: string;
}

export interface AiRiskTaskDto {
  taskId: string;
  key: string;
  title: string;
  priority: string;
  dueAt: string | null;
  riskReasons: string[];
  oneLineReason: string;
}

export interface AiRiskAnalysisDto {
  tasks: AiRiskTaskDto[];
  scannedCount: number;
  generatedAt: string;
}

export interface AiAssigneeSuggestionDto {
  userId: string;
  name: string;
  email: string;
  openTaskCount: number;
  openEstimatePoints: number;
  similarTaskKeys: string[];
  why: string;
}

export interface AiSuggestAssigneesDto {
  suggestions: AiAssigneeSuggestionDto[];
  autoAssigned: boolean;
  generatedAt: string;
}

type TokenGetter = () => string | null;
type TokenRefresher = () => Promise<string | null>;

let getToken: TokenGetter = () => null;
let refreshTokens: TokenRefresher = async () => null;

export function configureApiAuth(getter: TokenGetter, refresher: TokenRefresher): void {
  getToken = getter;
  refreshTokens = refresher;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: { skipAuth?: boolean; retryOn401?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!options.skipAuth) {
    const token = getToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const csrf = getCsrfCookie();
  if (csrf && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', csrf);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && options.retryOn401 !== false && !options.skipAuth) {
    const nextToken = await refreshTokens();
    if (nextToken) {
      headers.set('Authorization', `Bearer ${nextToken}`);
      const retryResp = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
        credentials: 'include',
      });
      return parseResponse<T>(retryResp);
    }
  }

  return parseResponse<T>(response);
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const err = payload?.error;
    throw new ApiClientError(
      response.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `Request failed with status ${response.status}`,
      err?.details,
    );
  }
  return payload as T;
}

export const authApi = {
  signup: (body: { name: string; email: string; password: string }) =>
    apiFetch<AuthSessionResponse>(
      '/auth/signup',
      { method: 'POST', body: JSON.stringify(body) },
      { skipAuth: true },
    ),
  login: (body: { email: string; password: string }) =>
    apiFetch<AuthSessionResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(body) },
      { skipAuth: true },
    ),
  refresh: () =>
    apiFetch<AuthSessionResponse>(
      '/auth/refresh',
      { method: 'POST' },
      { skipAuth: true, retryOn401: false },
    ),
  logout: () =>
    apiFetch<{ message: string }>('/auth/logout', { method: 'POST' }),
  verifyEmail: (token: string) =>
    apiFetch<AuthUser>(
      '/auth/verify-email',
      { method: 'POST', body: JSON.stringify({ token }) },
      { skipAuth: true },
    ),
  resendVerification: () =>
    apiFetch<{ message: string }>('/auth/resend-verification', { method: 'POST' }),
  forgotPassword: (email: string) =>
    apiFetch<{ message: string }>(
      '/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) },
      { skipAuth: true },
    ),
  resetPassword: (body: { token: string; newPassword: string }) =>
    apiFetch<{ message: string }>(
      '/auth/reset-password',
      { method: 'POST', body: JSON.stringify(body) },
      { skipAuth: true },
    ),
  me: () => apiFetch<AuthUser>('/auth/me'),
  googleAuthorize: () =>
    apiFetch<{ authorizationUrl: string }>('/auth/google', {}, { skipAuth: true }),
  googleAuthorizeUrl: () => `${API_BASE}/auth/google?redirect=true`,
};

export const workspaceApi = {
  list: () => apiFetch<WorkspaceDto[]>('/workspaces'),
  create: (body: { name: string; slug?: string }) =>
    apiFetch<WorkspaceDto>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (workspaceId: string, body: { name: string }) =>
    apiFetch<WorkspaceDto>(`/workspaces/${workspaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  listMembers: (workspaceId: string) =>
    apiFetch<MemberDto[]>(`/workspaces/${workspaceId}/members`),
  updateMemberRole: (workspaceId: string, userId: string, role: WorkspaceRole) =>
    apiFetch<MemberDto>(`/workspaces/${workspaceId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  removeMember: (workspaceId: string, userId: string) =>
    apiFetch<void>(`/workspaces/${workspaceId}/members/${userId}`, {
      method: 'DELETE',
    }),
  listInvitations: (workspaceId: string) =>
    apiFetch<InvitationDto[]>(`/workspaces/${workspaceId}/invitations`),
  createInvitation: (
    workspaceId: string,
    body: { email: string; role: WorkspaceRole; expiresInDays?: number },
  ) =>
    apiFetch<InvitationDto>(`/workspaces/${workspaceId}/invitations`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  revokeInvitation: (workspaceId: string, invitationId: string) =>
    apiFetch<InvitationDto>(
      `/workspaces/${workspaceId}/invitations/${invitationId}`,
      { method: 'DELETE' },
    ),
  acceptInvitation: (token: string) =>
    apiFetch<WorkspaceDto>('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
};

export const projectApi = {
  list: (workspaceId: string, includeArchived = false) =>
    apiFetch<ProjectDto[]>(
      `/workspaces/${workspaceId}/projects?includeArchived=${includeArchived}`,
    ),
  create: (
    workspaceId: string,
    body: {
      name: string;
      key: string;
      description?: string | null;
      color?: string;
      icon?: string;
      dueDate?: string | null;
    },
  ) =>
    apiFetch<ProjectDto>(`/workspaces/${workspaceId}/projects`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    workspaceId: string,
    projectId: string,
    body: {
      name?: string;
      description?: string | null;
      color?: string;
      icon?: string;
      dueDate?: string | null;
      archived?: boolean;
    },
  ) =>
    apiFetch<ProjectDto>(`/workspaces/${workspaceId}/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  overview: (workspaceId: string, projectId: string) =>
    apiFetch<ProjectOverviewDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/overview`,
    ),
  addMember: (
    workspaceId: string,
    projectId: string,
    body: { userId: string; role: 'LEAD' | 'CONTRIBUTOR' | 'VIEWER' },
  ) =>
    apiFetch<ProjectMemberDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/members`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  removeMember: (workspaceId: string, projectId: string, userId: string) =>
    apiFetch<void>(
      `/workspaces/${workspaceId}/projects/${projectId}/members/${userId}`,
      { method: 'DELETE' },
    ),
  listTasks: (workspaceId: string, projectId: string) =>
    apiFetch<TaskDto[]>(`/workspaces/${workspaceId}/projects/${projectId}/tasks`),
  createTask: (
    workspaceId: string,
    projectId: string,
    body: {
      title: string;
      description?: string;
      priority?: string;
      estimate?: number | null;
      dueAt?: string | null;
    },
  ) =>
    apiFetch<TaskDto>(`/workspaces/${workspaceId}/projects/${projectId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  bulkCreateTasks: (
    workspaceId: string,
    projectId: string,
    tasks: AiBreakdownDraftDto[],
  ) =>
    apiFetch<TaskDto[]>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/bulk`,
      {
        method: 'POST',
        body: JSON.stringify({ tasks }),
      },
    ),
  updateTask: (
    workspaceId: string,
    projectId: string,
    taskId: string,
    body: {
      title?: string;
      description?: string | null;
      priority?: string;
      estimate?: number | null;
      assigneeId?: string | null;
      dueAt?: string | null;
      expectedVersion: number;
    },
  ) =>
    apiFetch<TaskDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    ),
};

export const commentApi = {
  list: (workspaceId: string, projectId: string, taskId: string) =>
    apiFetch<CommentDto[]>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments`,
    ),
  create: (
    workspaceId: string,
    projectId: string,
    taskId: string,
    body: { body: string; parentCommentId?: string | null },
  ) =>
    apiFetch<CommentDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
};

export const aiApi = {
  breakdown: (workspaceId: string, projectId: string, goal: string) =>
    apiFetch<{ tasks: AiBreakdownDraftDto[] }>(
      `/workspaces/${workspaceId}/projects/${projectId}/ai/breakdown`,
      {
        method: 'POST',
        body: JSON.stringify({ goal }),
      },
    ),
  summarizeProject: (
    workspaceId: string,
    projectId: string,
    body: { fromDate: string; toDate: string },
  ) =>
    apiFetch<AiProjectSummaryDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/ai/summarize`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  catchUpTask: (workspaceId: string, projectId: string, taskId: string) =>
    apiFetch<AiCatchUpDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/ai/catch-up`,
      { method: 'POST' },
    ),
  riskAnalysis: (workspaceId: string, projectId: string) =>
    apiFetch<AiRiskAnalysisDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/ai/risk-analysis`,
      { method: 'POST' },
    ),
  suggestAssignees: (workspaceId: string, projectId: string, taskId: string) =>
    apiFetch<AiSuggestAssigneesDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/tasks/${taskId}/ai/suggest-assignees`,
      { method: 'POST' },
    ),
};
