import { ScopeType } from "@prisma/client";

export type Permission =
  | "scan:read"
  | "work_instruction:read"
  | "signature:create"
  | "issue:create"
  | "audit:read";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  authSecret: string;
}

export interface AuthScope {
  scopeType: ScopeType;
  scopeValue: string;
}

export interface AuthContext {
  user: AuthUser;
  scopes: AuthScope[];
}
