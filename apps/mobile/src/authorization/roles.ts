import type { AuthUser } from "../services/api";

export type AppRole = "student" | "reviewer" | "admin";
export type AppMode = "student" | "review" | "admin";

export type AppPermission =
  | "solve_public"
  | "view_unapproved"
  | "submit_review"
  | "capture_svg"
  | "request_mcp_repair"
  | "assign_reviewers"
  | "approve_publish"
  | "restore_version";

const ROLE_PERMISSIONS: Record<AppRole, ReadonlySet<AppPermission>> = {
  student: new Set<AppPermission>(["solve_public"]),
  reviewer: new Set<AppPermission>([
    "solve_public",
    "view_unapproved",
    "submit_review",
    "capture_svg",
    "request_mcp_repair",
  ]),
  admin: new Set<AppPermission>([
    "solve_public",
    "view_unapproved",
    "submit_review",
    "capture_svg",
    "request_mcp_repair",
    "assign_reviewers",
    "approve_publish",
    "restore_version",
  ]),
};

/**
 * Resolves the effective client UI role from an authenticated AuthUser.
 * Security note: UI role gating is convenience only; server APIs and Supabase RLS
 * must enforce actual data access and mutation permissions (SEC-001).
 */
export function resolveAppRole(user: AuthUser | null, staticMode: boolean): AppRole {
  if (staticMode || !user) return "student";
  const normalized = String(user.role ?? "").trim().toLowerCase();
  if (user.is_staff || normalized === "admin" || normalized === "superuser" || normalized === "staff") {
    return "admin";
  }
  if (normalized === "reviewer" || normalized === "teacher" || normalized === "editor") {
    return "reviewer";
  }
  return "student";
}

export function getAllowedModes(role: AppRole): AppMode[] {
  if (role === "admin") return ["student", "review", "admin"];
  if (role === "reviewer") return ["student", "review"];
  return ["student"];
}

export function canAccessMode(user: AuthUser | null, mode: AppMode, staticMode: boolean): boolean {
  const role = resolveAppRole(user, staticMode);
  return getAllowedModes(role).includes(mode);
}

export function canPerformAction(role: AppRole, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}
