import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import TestReviewWorkspace from "../screens/TestReviewWorkspace";

const { rpc, createClient } = vi.hoisted(() => ({ rpc: vi.fn(), createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); window.localStorage.clear(); });

function pagedRpcResult<T>(rows: T[]) {
  const query = {
    order: () => query,
    range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
  };
  return query;
}

it("filters assignments independently of the screen language and keeps the exact review version", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const items = ["ko", "uk"].map((language, index) => ({
    language, problem_key: "paired", static_id: index + 1, version: language + "-v2",
    title: language === "ko" ? "한국어 문항" : "Завдання", grade: "3", category: "곱셈",
  }));
  const assignments = items.map(item => ({ ...item, id: item.static_id, batch: "pilot", verdict: null,
    opened_at: null, draft_version: 0, draft_note: "", draft_verdict: null }));
  createClient.mockReturnValue({
    auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { eq: () => ({ maybeSingle: async () => ({ data: { display_name: "reviewer" }, error: null }) }) }
      : { order: () => ({ range: async () => ({ data: [
        ...assignments,
        { ...assignments[0], id: 50, version: "ko-v1", title: "이전 배포 문항", verdict: "fail" },
        { ...assignments[1], id: 51, title: "중복 배정 문항", verdict: "pass" },
      ], error: null }) }) } }),
    rpc: vi.fn(async () => ({ data: [], error: null })),
  });
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "b", items });
    const item = items[1];
    return Response.json({ id: 2, problem_id: "paired", language: "uk", prompt: "Обчисліть вираз.",
      _review_version: item.version, _review_build_id: "b" });
  });
  vi.stubGlobal("fetch", fetch);
  render(<TestReviewWorkspace />);
  expect(await screen.findByRole("button", { name: "전체 (2)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "내 완료 (1)" })).toBeTruthy();
  expect(screen.queryByText("이전 배포 문항")).toBeNull();
  expect(screen.queryByText("중복 배정 문항")).toBeNull();
  fireEvent.change(await screen.findByLabelText("문항 언어"), { target: { value: "uk" } });
  expect(screen.queryByText("한국어 문항")).toBeNull();
  fireEvent.change(screen.getByLabelText("화면 언어"), { target: { value: "uk" } });
  expect(screen.getByLabelText("Мова завдань")).toHaveValue("uk");
  fireEvent.click(screen.getByRole("button", { name: "Продовжити перевірку" }));
  expect(await screen.findByText("Обчисліть вираз.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Порівняти з оригіналом" })).toBeTruthy();
  expect(fetch.mock.calls.some(([url]) => url.includes("/1.json"))).toBe(false);
  fireEvent.change(screen.getByLabelText("Мова інтерфейсу"), { target: { value: "ko" } });
  expect(screen.getByText("Обчисліть вираз.")).toBeTruthy();
});

it("resumes a saved note and only advances after the versioned submission succeeds", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  vi.stubEnv("VITE_REVIEW_PROTECTED_DETAILS", "true");
  const items = [1, 2].map((id) => ({ problem_key: `problem-${id}`, version: `version-${id}`, language: "ko", static_id: id }));
  const assignments = items.map((item) => ({ ...item, id: item.static_id, title: `배정 문항 ${item.static_id}`,
    batch: "첫 단원", verdict: null, opened_at: item.static_id === 1 ? "2026-12-06T00:00:00Z" : null,
    draft_version: item.static_id === 1 ? 3 : 0, draft_note: item.static_id === 1 ? "제출 버튼이 가려짐" : "",
    draft_verdict: item.static_id === 1 ? "improve" : null }));
  createClient.mockReturnValue({
    auth: { getSession: async () => ({ data: { session: { access_token: "reviewer.jwt.fixture" } } }),
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { eq: () => ({ maybeSingle: async () => ({ data: { display_name: "검토자" }, error: null }) }) }
      : { order: () => ({ range: async () => ({ data: assignments, error: null }) }) } }),
    rpc,
  });
  rpc.mockImplementation(async (name: string) => name === "review_save" ? { data: null, error: { message: "offline" } } : {});
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "test-build", items });
    const path = new URL(url, window.location.href);
    const item = path.pathname.endsWith("1.json") ? items[0] : items[1];
    expect(init?.headers).toMatchObject({ Authorization: "Bearer reviewer.jwt.fixture" });
    expect(path.searchParams.get("build")).toBe("test-build");
    expect(path.searchParams.get("version")).toBe(item.version);
    return Response.json({ id: item.static_id, problem_id: item.problem_key, language: "ko",
      _review_version: item.version, _review_build_id: "test-build", prompt: "문제를 풀어 보세요." });
  }));
  render(<TestReviewWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "이어서 검토" }));
  await screen.findByText("문제를 풀어 보세요.");
  expect(screen.getByText("문항 평가 · 개선 필요")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: /검토 메모/ })).toHaveValue("제출 버튼이 가려짐");
  expect(screen.getByRole("radio", { name: "개선 필요" })).toBeChecked();
  const suggestion = screen.getByRole("button", { name: "캔버스·배치" });
  const combinedNote = "제출 버튼이 가려짐\n학생 화면에서 지문, 그림, 답 입력 영역이 잘 보이도록 캔버스의 크기와 배치를 조정해 주세요.";
  fireEvent.click(suggestion);
  expect(suggestion).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(suggestion);
  expect(screen.getByRole("textbox", { name: /검토 메모/ })).toHaveValue(combinedNote);
  fireEvent.click(screen.getByRole("button", { name: "저장 후 다음" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장을 확인하지 못했습니다.");
  expect(screen.getByRole("textbox", { name: /검토 메모/ })).toHaveValue(combinedNote);
  rpc.mockResolvedValue({ data: 4, error: null });
  fireEvent.click(screen.getByRole("button", { name: "저장 후 다음" }));
  await screen.findByRole("heading", { name: "배정 문항 2" });
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("review_save", {
    assignment_id: 1, expected_version: 3, selected_verdict: "improve", review_note: combinedNote, submitted_build: "test-build",
  }));
});

it("prioritizes blue (fixed) then gray (unreviewed) before yellow/green and supports all-problem access", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const items = [
    { problem_key: "p-green", version: "v1", language: "ko", static_id: 1, title: "초록 문항", grade: "3", category: "곱셈" },
    { problem_key: "p-yellow", version: "v1", language: "ko", static_id: 2, title: "노랑 문항", grade: "3", category: "곱셈" },
    { problem_key: "p-gray", version: "v1", language: "ko", static_id: 3, title: "회색 미진행 문항", grade: "3", category: "곱셈" },
    { problem_key: "p-blue", version: "v2", language: "ko", static_id: 4, title: "파랑 수정완료 문항", grade: "3", category: "곱셈" },
  ];
  const collaborativeRows = [
    { problem_key: "p-green", language: "ko", fail_count: 0, improve_count: 0, pass_count: 1, workflow_status: "open", workflow_updated_by: "", workflow_note: "" },
    { problem_key: "p-yellow", language: "ko", fail_count: 0, improve_count: 1, pass_count: 1, workflow_status: "open", workflow_updated_by: "", workflow_note: "" },
    { problem_key: "p-gray", language: "ko", fail_count: 0, improve_count: 0, pass_count: 0, workflow_status: "open", workflow_updated_by: "", workflow_note: "" },
    { problem_key: "p-blue", language: "ko", fail_count: 1, improve_count: 0, pass_count: 0, workflow_status: "fixed_pending_deploy", workflow_updated_by: "editor", workflow_note: "오타 수정함" },
  ];
  let profileStatus = 200;
  const selectProfile = vi.fn((column: string, userId: string) => ({
    maybeSingle: async () => profileStatus === 200
      ? { data: { display_name: "협업검토자", can_review_all: true }, error: null, status: 200 }
      : { data: null, error: { code: "offline" }, status: profileStatus },
  }));

  createClient.mockReturnValue({
    auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer-all" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { eq: selectProfile }
      : { order: () => ({ range: async () => ({ data: [], error: null }) }) } }),
    rpc,
  });

  rpc.mockImplementation((name: string, args?: Record<string, unknown>) => {
    if (name === "review_collaborative_status") return pagedRpcResult(collaborativeRows);
    if (name === "review_ensure_assignment") {
      const target = items.find((i) => i.problem_key === args?.target_problem_key)!;
      return Promise.resolve({
        data: {
          id: 100 + target.static_id,
          batch: "전체 협업 검토",
          problem_key: target.problem_key,
          language: target.language,
          version: target.version,
          title: target.title,
          original_review_id: null,
          opened_at: "2026-12-07T00:00:00Z",
          draft_version: 0,
          draft_verdict: null,
          draft_note: "",
          verdict: null,
        },
        error: null,
      });
    }
    if (name === "review_save") return Promise.resolve({ data: 1, error: null });
    return Promise.resolve({ data: null, error: null });
  });

  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "collab-build", items });
    const item = items.find((i) => url.endsWith(`${i.static_id}.json`)) ?? items[3];
    return Response.json({
      id: item.static_id,
      problem_id: item.problem_key,
      language: "ko",
      _review_version: item.version,
      _review_build_id: "collab-build",
      prompt: `${item.title} 지문`,
    });
  }));

  render(<TestReviewWorkspace />);
  await screen.findByText("전체 문항 권한");
  expect(screen.getByRole("button", { name: "개선 (1)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "합격 (1)" })).toBeTruthy();
  expect(selectProfile).toHaveBeenCalledWith("id", "reviewer-all");

  // Verify priority ordering in the rendered list: blue -> gray -> yellow -> green
  const listItems = await screen.findAllByRole("listitem");
  const titles = listItems.map((el) => el.textContent ?? "");
  expect(titles[0]).toContain("파랑 수정완료 문항");
  expect(titles[1]).toContain("회색 미진행 문항");
  expect(titles[2]).toContain("노랑 문항");
  expect(titles[3]).toContain("초록 문항");

  // Clicking "이어서 검토" opens the highest-priority (blue) item via review_ensure_assignment
  fireEvent.click(screen.getByRole("button", { name: "이어서 검토" }));
  await screen.findByText("파랑 수정완료 문항 지문");
  expect(screen.getByText("파란색 · 수정 완료 확인 대상")).toBeTruthy();
  expect(screen.getByText("수정 메모: 오타 수정함")).toBeTruthy();

  // Selecting 합격 shows the confirm button and advances to the 2nd priority (gray) item
  fireEvent.click(screen.getByRole("radio", { name: "합격" }));
  fireEvent.click(screen.getByRole("button", { name: "수정 확인 · 확정 저장" }));
  await screen.findByText("회색 미진행 문항 지문");

  profileStatus = 503;
  fireEvent.click(screen.getByRole("button", { name: "검토 목록" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("마지막으로 불러온 문항을 표시합니다.");
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "최종 확정 (1)" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByRole("listitem")).toHaveTextContent("파랑 수정완료 문항");

  profileStatus = 401;
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("로그아웃한 뒤 다시 로그인");
  expect(screen.queryByRole("listitem")).toBeNull();
});

it("backs up edits locally without periodic auto-save and saves only on explicit draft save or back", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const items = [{ problem_key: "p-1", version: "v1", language: "ko", static_id: 1, title: "문항 1" }];
  const assignments = [{
    id: 77,
    batch: "1차",
    problem_key: "p-1",
    language: "ko",
    version: "v1",
    title: "문항 1",
    original_review_id: null,
    opened_at: null,
    draft_version: 0,
    draft_verdict: null,
    draft_note: "",
    verdict: null,
  }];
  createClient.mockReturnValue({
    auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { eq: () => ({ maybeSingle: async () => ({ data: { display_name: "검토자", can_review_all: false }, error: null }) }) }
      : { order: () => ({ range: async () => ({ data: assignments, error: null }) }) } }),
    rpc,
  });
  rpc.mockImplementation((name: string) => {
    if (name === "review_collaborative_status") return pagedRpcResult([]);
    if (name === "review_save") return Promise.resolve({ data: 1, error: null });
    return Promise.resolve({ data: null, error: null });
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "b1", items });
    return Response.json({ id: 1, problem_id: "p-1", language: "ko", _review_version: "v1", _review_build_id: "b1", prompt: "테스트 문제" });
  }));

  render(<TestReviewWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "이어서 검토" }));
  await screen.findByText("테스트 문제");

  fireEvent.click(screen.getByRole("radio", { name: "개선 필요" }));
  fireEvent.change(screen.getByRole("textbox", { name: /검토 메모/ }), { target: { value: "보기 간격이 좁음" } });

  // Local backup is written immediately, and review_save is NOT called automatically.
  expect(JSON.parse(window.localStorage.getItem("onswim-review-draft:77") ?? "{}")).toMatchObject({
    draft_version: 0,
    verdict: "improve",
    note: "보기 간격이 좁음",
  });
  expect(rpc).not.toHaveBeenCalledWith("review_save", expect.anything());

  // Explicit "임시저장" saves to server and clears local backup.
  fireEvent.click(screen.getByRole("button", { name: "임시저장" }));
  await screen.findByText("임시저장 완료");
  expect(rpc).toHaveBeenCalledWith("review_save", {
    assignment_id: 77,
    expected_version: 0,
    selected_verdict: "improve",
    review_note: "보기 간격이 좁음",
    submitted_build: null,
  });
  expect(window.localStorage.getItem("onswim-review-draft:77")).toBeNull();
});

it("auto-fills 100 points when pass is selected and allows manual rubric adjustment", async () => {
  vi.stubEnv("VITE_REVIEW_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "fixture");
  const items = [{ problem_key: "p-pass", version: "v1", language: "ko", static_id: 1, title: "합격 테스트 문항" }];
  const assignments = [{
    id: 88,
    batch: "1차",
    problem_key: "p-pass",
    language: "ko",
    version: "v1",
    title: "합격 테스트 문항",
    original_review_id: null,
    opened_at: null,
    draft_version: 0,
    draft_verdict: null,
    draft_note: "",
    verdict: null,
  }];
  createClient.mockReturnValue({
    auth: { onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
      callback("INITIAL_SESSION", { user: { id: "reviewer" } });
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } },
    from: (table: string) => ({ select: () => table === "review_reviewers"
      ? { eq: () => ({ maybeSingle: async () => ({ data: { display_name: "검토자", can_review_all: false }, error: null }) }) }
      : { order: () => ({ range: async () => ({ data: assignments, error: null }) }) } }),
    rpc,
  });
  rpc.mockImplementation((name: string) => {
    if (name === "review_collaborative_status") return pagedRpcResult([]);
    if (name === "review_save") return Promise.resolve({ data: 1, error: null });
    return Promise.resolve({ data: null, error: null });
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("review-manifest.json")) return Response.json({ build_id: "b1", items });
    return Response.json({ id: 1, problem_id: "p-pass", language: "ko", _review_version: "v1", _review_build_id: "b1", prompt: "합격 테스트 지문" });
  }));

  render(<TestReviewWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "이어서 검토" }));
  await screen.findByText("합격 테스트 지문");

  expect(screen.getByTestId("review-human-score")).toHaveTextContent("미채점");
  fireEvent.click(screen.getByRole("radio", { name: "합격" }));
  expect(screen.getByTestId("review-human-score")).toHaveTextContent("100 / 100점");

  // Switching from auto-filled 합격(100) to 불량 resets the score so stale 100 is not kept
  fireEvent.click(screen.getByRole("radio", { name: "불량" }));
  expect(screen.getByTestId("review-human-score")).toHaveTextContent("미채점");

  // Switching back to 합격 auto-fills 100 again, then adjust one rubric item from 5 to 4 -> 95 / 100
  fireEvent.click(screen.getByRole("radio", { name: "합격" }));
  expect(screen.getByTestId("review-human-score")).toHaveTextContent("100 / 100점");
  const mobileGroup = screen.getByRole("group", { name: "모바일 입력 UX" });
  fireEvent.click(mobileGroup.querySelectorAll("button")[3]);
  expect(screen.getByTestId("review-human-score")).toHaveTextContent("95 / 100점");

  fireEvent.click(screen.getByRole("button", { name: "저장 후 다음" }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("review_save", expect.objectContaining({
    assignment_id: 88,
    selected_verdict: "pass",
    p_human_score: 95,
    p_rubric_scores: { content_accuracy: 5, visual_layout: 5, mobile_ux: 4, answer_grading: 5 },
  })));
});
