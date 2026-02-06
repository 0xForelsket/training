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
