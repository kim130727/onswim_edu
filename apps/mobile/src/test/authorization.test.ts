import { describe, expect, it } from "vitest";
import {
  canAccessMode,
  canPerformAction,
  getAllowedModes,
  resolveAppRole,
} from "../authorization/roles";
import type { AuthUser } from "../services/api";

const studentUser: AuthUser = { id: 1, username: "stu1", email: "s@ex.com", is_staff: false, role: "student" };
const reviewerUser: AuthUser = { id: 2, username: "rev1", email: "r@ex.com", is_staff: false, role: "reviewer" };
const adminUser: AuthUser = { id: 3, username: "adm1", email: "a@ex.com", is_staff: true, role: "admin" };

describe("role authorization guard (SEC-001)", () => {
  it("restricts unauthenticated users and static mode strictly to student role", () => {
    expect(resolveAppRole(null, false)).toBe("student");
    expect(resolveAppRole(adminUser, true)).toBe("student");
    expect(canAccessMode(adminUser, "admin", true)).toBe(false);
    expect(canAccessMode(reviewerUser, "review", true)).toBe(false);
  });

  it("blocks student users from review/admin modes and privileged actions", () => {
    const role = resolveAppRole(studentUser, false);
    expect(role).toBe("student");
    expect(getAllowedModes(role)).toEqual(["student"]);
    expect(canAccessMode(studentUser, "review", false)).toBe(false);
    expect(canAccessMode(studentUser, "admin", false)).toBe(false);
    expect(canPerformAction(role, "solve_public")).toBe(true);
    expect(canPerformAction(role, "view_unapproved")).toBe(false);
    expect(canPerformAction(role, "approve_publish")).toBe(false);
  });

  it("allows reviewer mode and review actions without admin approval privileges", () => {
    const role = resolveAppRole(reviewerUser, false);
    expect(role).toBe("reviewer");
    expect(getAllowedModes(role)).toEqual(["student", "review"]);
    expect(canAccessMode(reviewerUser, "review", false)).toBe(true);
    expect(canAccessMode(reviewerUser, "admin", false)).toBe(false);
    expect(canPerformAction(role, "submit_review")).toBe(true);
    expect(canPerformAction(role, "request_mcp_repair")).toBe(true);
    expect(canPerformAction(role, "assign_reviewers")).toBe(false);
    expect(canPerformAction(role, "approve_publish")).toBe(false);
  });

  it("grants admin access to all modes and approval/restore actions", () => {
    const role = resolveAppRole(adminUser, false);
    expect(role).toBe("admin");
    expect(getAllowedModes(role)).toEqual(["student", "review", "admin"]);
    expect(canAccessMode(adminUser, "admin", false)).toBe(true);
    expect(canPerformAction(role, "assign_reviewers")).toBe(true);
    expect(canPerformAction(role, "approve_publish")).toBe(true);
    expect(canPerformAction(role, "restore_version")).toBe(true);
  });
});
