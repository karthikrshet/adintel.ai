import type { Role } from "@prisma/client";

// Permission matrix. Kept flat and explicit on purpose: RBAC bugs are
// security bugs, and a giant switch is easier to audit than clever
// bitmasking.
const PERMISSIONS = {
  "campaign:read": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "campaign:write": ["OWNER", "ADMIN", "MEMBER"],
  "budget:apply": ["OWNER", "ADMIN"],
  "integration:manage": ["OWNER", "ADMIN"],
  "report:generate": ["OWNER", "ADMIN", "MEMBER"],
  "report:export": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "creative:analyze": ["OWNER", "ADMIN", "MEMBER"],
  "copilot:use": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "org:manage": ["OWNER", "ADMIN"],
  "user:invite": ["OWNER", "ADMIN"],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function assertCan(role: Role | undefined | null, permission: Permission) {
  if (!can(role, permission)) {
    throw new Error(`FORBIDDEN: role "${role ?? "none"}" lacks permission "${permission}"`);
  }
}
