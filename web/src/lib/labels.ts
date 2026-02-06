const issueStatusLabels: Record<string, string> = {
  open: "Open",
  in_progress: "In Progress",
  resolved: "Resolved",
  closed: "Closed",
};

const feedTypeLabels: Record<string, string> = {
  call_for_help: "Call for Help",
  announcement: "Announcement",
};

const assetTypeLabels: Record<string, string> = {
  machine: "Machine",
  workstation: "Workstation",
  line: "Line",
};

const entityTypeLabels: Record<string, string> = {
  work_instruction: "Work Instruction",
  issue: "Issue",
};

const priorityLabels: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

const errorCodeLabels: Record<string, string> = {
  ACCOUNT_LOCKED: "Account Locked",
  RATE_LIMITED: "Rate Limited",
  INVALID_CREDENTIALS: "Invalid Credentials",
  UNAUTHORIZED: "Unauthorized",
  FORBIDDEN: "Forbidden",
  NOT_FOUND: "Not Found",
  UNKNOWN: "Unknown Error",
};

export function issueStatusLabel(status: string): string {
  return issueStatusLabels[status] ?? status;
}

export function feedTypeLabel(type: string): string {
  return feedTypeLabels[type] ?? type;
}

export function assetTypeLabel(type: string): string {
  return assetTypeLabels[type] ?? type;
}

export function entityTypeLabel(type: string): string {
  return entityTypeLabels[type] ?? type;
}

export function priorityLabel(priority: string): string {
  return priorityLabels[priority] ?? priority;
}

export function errorCodeLabel(code: string): string {
  return errorCodeLabels[code] ?? code;
}

export function scopeDisplay(scopes: Array<{ scopeType: string; scopeValue: string }>): string {
  return scopes.map((s) => s.scopeValue).join(", ");
}
