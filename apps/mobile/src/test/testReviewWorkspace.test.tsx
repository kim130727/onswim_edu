import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import TestReviewWorkspace from "../screens/TestReviewWorkspace";

const { rpc, createClient } = vi.hoisted(() => ({ rpc: vi.fn(), createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("resumes a saved note and only advances after the versioned submission succeeds", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const items = [1, 2].map((id) => ({ problem_key: `problem-${id}`, version: `version-${id}`, language: "ko", static_id: id }));
  const assignments = items.map((item) => ({ ...item, id: item.static_id, title: `배정 문항 ${item.static_id}`,
    batch: "첫 단원", verdict: null, opened_at: item.static_id === 1 ? "2026-12-06T00:00:00Z" : null,
    draft_version: item.static_id === 1 ? 3 : 0, draft_note: item.static_id === 1 ? "제출 버튼이 가려짐" : "",
    draft_verdict: item.static_id === 1 ? "improve" : null }));
  createClient.mockReturnValue({
    auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { maybeSingle: async () => ({ data: { display_name: "검토자" }, error: null }) }
      : { order: () => ({ range: async () => ({ data: assignments, error: null }) }) } }),
    rpc,
  });
  rpc.mockImplementation(async (name: string) => name === "review_save" ? { data: null, error: { message: "offline" } } : {});
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "test-build", items });
    const item = url.endsWith("1.json") ? items[0] : items[1];
    return Response.json({ id: item.static_id, problem_id: item.problem_key, language: "ko",
      _review_version: item.version, _review_build_id: "test-build", prompt: "문제를 풀어 보세요." });
  }));
  render(<TestReviewWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "이어서 검토" }));
  await screen.findByText("문제를 풀어 보세요.");
  expect(screen.getByText("문항 평가 · 개선 필요")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: /검토 메모/ })).toHaveValue("제출 버튼이 가려짐");
  expect(screen.getByRole("radio", { name: "개선 필요" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "저장 후 다음" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장을 확인하지 못했습니다.");
  expect(screen.getByRole("textbox", { name: /검토 메모/ })).toHaveValue("제출 버튼이 가려짐");
  rpc.mockResolvedValue({ data: 4, error: null });
  fireEvent.click(screen.getByRole("button", { name: "저장 후 다음" }));
  await screen.findByRole("heading", { name: "배정 문항 2" });
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("review_save", {
    assignment_id: 1, expected_version: 3, selected_verdict: "improve", review_note: "제출 버튼이 가려짐", submitted_build: "test-build",
  }));
});
