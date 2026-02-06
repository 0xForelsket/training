export type AssetType = "machine" | "workstation" | "line";

export interface UserScope {
  scopeType: string;
  scopeValue: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  scopes: UserScope[];
}

export interface AuthSession {
  tokenType: "Bearer";
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  sessionId: string;
  user: AuthUser;
}

export interface AuthMeResponse {
  sessionId: string;
  user: AuthUser;
  scopes: UserScope[];
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface InstructionSummary {
  instructionId: string;
  title: string;
  version: number;
  status: string;
}

export interface ScanContextResponse {
  asset: {
    type: AssetType;
    id: string;
    name: string;
    line: string;
  };
  codeValue?: string;
  instructions: InstructionSummary[];
  quickActions: string[];
}

export type FormFieldType = "text" | "number" | "boolean" | "select";

export interface FormTemplateField {
  fieldId: string;
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  order: number;
  options: string[];
}

export interface FormTemplateSummary {
  templateId: string;
  machineId: string;
  title: string;
  description: string | null;
  status: "active" | "archived";
  createdAt: string;
  fields: FormTemplateField[];
  latestSubmission: {
    submissionId: string;
    status: string;
    createdAt: string;
    submittedBy: {
      id: string;
      displayName: string;
      email: string;
    };
  } | null;
}

export interface FormListResponse {
  items: FormTemplateSummary[];
}

export interface FormSubmissionResponse {
  submissionId: string;
  templateId: string;
  machineId: string;
  status: string;
  createdAt: string;
  valuesStored: number;
  operationReplayed?: boolean;
}

export interface WorkInstructionResponse {
  instructionId: string;
  title: string;
  machineId: string;
  publishedVersion: {
    version: number;
    content: unknown;
    publishedAt: string;
  };
  signatureRequirement: {
    required: boolean;
    meaning: string;
  };
}

export interface SignatureCreateResponse {
  signatureId: string;
  documentType: string;
  documentId: string;
  documentVersion: number;
  meaning: string;
  signedAt: string;
}

export interface IssueCreateResponse {
  issueId: string;
  status: string;
  createdAt: string;
  notificationQueued: boolean;
  notificationJobId?: string;
  notificationDriver?: "redis" | "memory";
  operationReplayed?: boolean;
}

export interface IssueActor {
  id: string;
  displayName: string;
  email: string;
}

export interface IssueListItem {
  issueId: string;
  machineId: string;
  category: string;
  priority: "low" | "medium" | "high" | "critical";
  title: string;
  description: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  reporter: IssueActor;
  assignee: IssueActor | null;
  resolvedBy: IssueActor | null;
}

export interface IssueListResponse {
  items: IssueListItem[];
}

export type IssueUpdateResponse = IssueListItem;

export interface AuditEventItem {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  occurredAt: string;
  metadata: unknown;
}

export interface AuditEventsResponse {
  items: AuditEventItem[];
}

export type FeedPostType = "announcement" | "call_for_help";

export interface FeedPostItem {
  postId: string;
  type: FeedPostType;
  line: string;
  machineId: string | null;
  title: string;
  message: string;
  createdAt: string;
  author: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface FeedListResponse {
  items: FeedPostItem[];
}

export type FeedCreateResponse = FeedPostItem;

export type SkillAssignmentStatus = "assigned" | "in_progress" | "completed";

export interface SkillItem {
  skillId: string;
  key: string;
  name: string;
  description: string | null;
  line: string;
  active: boolean;
  createdAt: string;
  createdBy: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface SkillListResponse {
  items: SkillItem[];
}

export interface SkillAssignmentItem {
  assignmentId: string;
  line: string;
  status: SkillAssignmentStatus;
  dueAt: string | null;
  completedAt: string | null;
  note: string | null;
  assignedAt: string;
  updatedAt: string;
  triggeredByInstructionVersionId: string | null;
  skill: {
    skillId: string;
    key: string;
    name: string;
    description: string | null;
    active: boolean;
  };
  assignee: {
    id: string;
    displayName: string;
    email: string;
  };
  assignedBy: {
    id: string;
    displayName: string;
    email: string;
  };
  completedBy: {
    id: string;
    displayName: string;
    email: string;
  } | null;
}

export interface SkillAssignmentListResponse {
  items: SkillAssignmentItem[];
}

export interface SkillMatrixSkill {
  skillId: string;
  key: string;
  name: string;
  description: string | null;
  active: boolean;
}

export interface SkillMatrixCell {
  assignmentId: string;
  userId: string;
  skillId: string;
  status: SkillAssignmentStatus;
  dueAt: string | null;
  completedAt: string | null;
  assignedAt: string;
}

export interface SkillMatrixSummaryItem {
  userId: string;
  assigned: number;
  inProgress: number;
  completed: number;
}

export interface SkillMatrixResponse {
  line: string;
  skills: SkillMatrixSkill[];
  users: Array<{
    id: string;
    displayName: string;
    email: string;
  }>;
  cells: SkillMatrixCell[];
  summary: SkillMatrixSummaryItem[];
}

export type SkillCreateResponse = SkillItem;
export type SkillAssignmentCreateResponse = SkillAssignmentItem;
export type SkillAssignmentUpdateResponse = SkillAssignmentItem;

export type HuddleCardStatus = "open" | "in_progress" | "blocked" | "done";

export interface HuddleCardItem {
  cardId: string;
  line: string;
  title: string;
  description: string | null;
  status: HuddleCardStatus;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: {
    id: string;
    displayName: string;
    email: string;
  } | null;
  createdBy: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface HuddleBoardResponse {
  line: string;
  users: Array<{
    id: string;
    displayName: string;
    email: string;
  }>;
  blockers: HuddleCardItem[];
  openIssues: Array<{
    issueId: string;
    machineId: string;
    machineName: string;
    title: string;
    status: "open" | "in_progress" | "resolved" | "closed";
    priority: "low" | "medium" | "high" | "critical";
    createdAt: string;
    assignee: {
      id: string;
      displayName: string;
      email: string;
    } | null;
    reporter: {
      id: string;
      displayName: string;
      email: string;
    };
  }>;
  callsForHelp: Array<{
    postId: string;
    line: string;
    machineId: string | null;
    title: string;
    message: string;
    createdAt: string;
    author: {
      id: string;
      displayName: string;
      email: string;
    };
  }>;
  summary: {
    openBlockers: number;
    inProgressBlockers: number;
    blockedBlockers: number;
    overdueBlockers: number;
    openIssues: number;
    callsForHelp: number;
  };
}

export type HuddleCardCreateResponse = HuddleCardItem;
export type HuddleCardUpdateResponse = HuddleCardItem;

export type MesKpiTrend = "up" | "down" | "flat";
export type MesKpiStatus = "on_track" | "watch" | "off_track";
export type MesKpiSourceDriver = "mock" | "http";

export interface MesKpiItem {
  kpiKey: string;
  label: string;
  value: number;
  unit: string;
  target: number;
  trend: MesKpiTrend;
  status: MesKpiStatus;
  machineId: string | null;
  capturedAt: string;
}

export interface MesKpiSnapshotResponse {
  line: string;
  machineId: string | null;
  windowMinutes: number;
  capturedAt: string;
  source: {
    driver: MesKpiSourceDriver;
    attempts: number;
    timeoutMs: number;
    maxAttempts: number;
  };
  items: MesKpiItem[];
  summary: {
    onTrack: number;
    watch: number;
    offTrack: number;
  };
}

export type MesWorkOrderStatus = "planned" | "in_progress" | "completed" | "cancelled";
export type MesWorkOrderOperationStatus = "planned" | "in_progress" | "completed" | "skipped";

export interface MesWorkOrderOperationItem {
  operationId: string;
  sequence: number;
  code: string;
  name: string;
  status: MesWorkOrderOperationStatus;
  assignedUser: {
    id: string;
    displayName: string;
    email: string;
  } | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MesWorkOrderItem {
  workOrderId: string;
  line: string;
  machineId: string | null;
  machine: {
    id: string;
    name: string;
    line: string;
  } | null;
  orderCode: string;
  partNumber: string;
  description: string | null;
  targetQuantity: number;
  producedQuantity: number;
  scrapQuantity: number;
  status: MesWorkOrderStatus;
  scheduledStartAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: {
    id: string;
    displayName: string;
    email: string;
  };
  startedBy: {
    id: string;
    displayName: string;
    email: string;
  } | null;
  completedBy: {
    id: string;
    displayName: string;
    email: string;
  } | null;
  operations: MesWorkOrderOperationItem[];
}

export interface MesDispatchBoardResponse {
  line: string;
  summary: {
    planned: number;
    inProgress: number;
    completed: number;
    cancelled: number;
    totalTarget: number;
    totalProduced: number;
  };
  items: MesWorkOrderItem[];
}

export type MesWorkOrderCreateResponse = MesWorkOrderItem;
export type MesWorkOrderStatusUpdateResponse = MesWorkOrderItem;
