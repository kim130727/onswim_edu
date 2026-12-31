import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { normalizeProblemContent } from "@modu/student-renderer";
import { App } from "../App";
import { ProblemOrientationHint } from "../components/ProblemOrientationHint";
import { PracticeLearningScreen } from "../screens/PracticeLearningScreen";
import { PracticeTypeFlow } from "../components/PracticeTypeFlow";
import { ProblemLibraryScreen } from "../screens/ProblemLibraryScreen";
import { ApiError, StudentApiClient } from "../services/api";

describe("Student React App (auth, session persistence, locale, practice)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("loads one public projection without credentials and rejects a changed version", async () => {
    vi.stubEnv("VITE_CONTENT_GATEWAY", "true");
    const api = new StudentApiClient("https://backend.example.test");
    const version = `studio:3:${"b".repeat(64)}`;
    const hash = "a".repeat(64);
    let revision = version;
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async url =>
      new Response(JSON.stringify(String(url).includes("manifest")
        ? { schemaVersion: 1, problems: [{ id: 7, version, hash }] }
        : { id: 7, revision, prompt: "Approved" })));
    expect(await api.getStudentProblem(7, { scope: "public" })).toMatchObject({ revision });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://backend.example.test/api/v1/content/manifest/?id=7",
      `https://backend.example.test/api/v1/content/problems/7/?hash=${hash}`,
    ]);
    expect(fetcher.mock.calls[1][1]?.credentials).toBe("omit");
    revision = "changed";
    await expect(api.getStudentProblem(7, { scope: "public" })).rejects.toMatchObject({ status: 409 });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("reads approved public detail without sending the session, and keeps class detail and grading on Django", async () => {
    vi.stubEnv("VITE_STUDIO_PUBLIC_SNAPSHOT", "true");
    vi.stubEnv("VITE_STATIC_MODE", "false");
    const api = new StudentApiClient("https://backend.example.test");
    await api.saveSession("session", { id: 2, username: "student", email: "", is_staff: false, role: "student" });
    const revision = `studio:1:${"a".repeat(64)}`;
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).includes("student-public")) {
        return new Response(JSON.stringify({ id: 7, prompt: "Approved", revision }));
      }
      if (String(url).includes("attempts")) return new Response(JSON.stringify({ is_correct: true }));
      return new Response(JSON.stringify({ id: 7, prompt: "Live", revision }));
    });

    expect(await api.getStudentProblem(7, { scope: "public" })).toMatchObject({ prompt: "Approved" });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/student-public\/problems\/7\.json$/), expect.objectContaining({
      credentials: "omit", headers: { Accept: "application/json" },
    }));
    expect(await api.getStudentProblem(7, { scope: "class" })).toMatchObject({ prompt: "Live" });
    expect(await api.getStudentProblem(7, { scope: "public", live: true })).toMatchObject({ prompt: "Live" });
    expect(await api.submitPracticeAttempt({ problem: 7, submitted_answer: "7", content_revision: revision }))
      .toEqual({ is_correct: true });
    expect(fetcher.mock.calls.slice(1).map(([url]) => url)).toEqual([
      "https://backend.example.test/api/v1/problems/7/?presentation=student",
      "https://backend.example.test/api/v1/problems/7/?presentation=student",
      "https://backend.example.test/api/v1/attempts/",
    ]);
    expect(fetcher.mock.calls[3][1]?.headers).toMatchObject({ Authorization: "Token session" });
  });

  it("falls back to Django when the public snapshot file is missing or cannot be used", async () => {
    vi.stubEnv("VITE_STUDIO_PUBLIC_SNAPSHOT", "true");
    vi.stubEnv("VITE_STATIC_MODE", "false");
    const api = new StudentApiClient("");
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 7, prompt: "Fallback" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: 7, revision: `studio:1:${"a".repeat(64)}`, _answer: { value: 7 },
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 7, prompt: "Fallback" })));
    for (let trial = 0; trial < 2; trial += 1) {
      expect(await api.getStudentProblem(7, { scope: "public" })).toMatchObject({ prompt: "Fallback" });
    }
    expect(fetcher.mock.calls[1][0]).toBe("/api/v1/problems/7/?presentation=student");
    expect(fetcher.mock.calls[3][0]).toBe("/api/v1/problems/7/?presentation=student");
  });

  it("ends a stalled catalog load and lets the student retry", async () => {
    const api = new StudentApiClient("");
    vi.spyOn(api, "getStudentClasses").mockResolvedValue([]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchCatalog = vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
        options?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        revision: "updated",
        grades: [{ grade: 3, count: 1, categories: [] }],
        goal: { date: "2026-12-10", target: 1, completed_ids: [] },
      })));

    vi.useFakeTimers();
    try {
      render(<ProblemLibraryScreen api={api} locale="ko" active onOpenProblem={() => {}} />);
      await act(() => vi.advanceTimersByTimeAsync(12_000));
      expect(screen.getByRole("alert")).toHaveTextContent("문제 목록을 불러오지 못했어요.");
      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("Problem library request failed", expect.objectContaining({ outcome: "timeout" }));
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "다시 시도" })));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText("3학년")).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("routes public practice through the gateway even without static snapshots", async () => {
    vi.stubEnv("VITE_CONTENT_GATEWAY", "true");
    vi.stubEnv("VITE_STUDIO_PUBLIC_SNAPSHOT", "false");
    const api = new StudentApiClient("https://backend.example.test");
    const version = `studio:1:${"b".repeat(64)}`;
    const hash = "a".repeat(64);
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async url =>
      new Response(JSON.stringify(String(url).includes("/manifest/")
        ? { schemaVersion: 1, problems: [{ id: 7, version, hash }] }
        : { id: 7, revision: version, prompt: "넓이를 구하세요." })));
    render(<PracticeLearningScreen api={api} locale="ko" onBack={() => {}}
      initialContext={{
        problemId: 7, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
        classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 5,
      }} />);
    expect(await screen.findByText("넓이를 구하세요.")).toBeVisible();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://backend.example.test/api/v1/content/manifest/?id=7",
      `https://backend.example.test/api/v1/content/problems/7/?hash=${hash}`,
    ]);
  });

  it("replaces a failed practice load with an error and retries the same problem", async () => {
    const api = new StudentApiClient("");
    const load = vi.spyOn(api, "getStudentProblem")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: 7, prompt: "넓이를 구하세요." });

    render(<PracticeLearningScreen api={api} locale="ko" onBack={() => {}}
      initialContext={{
        problemId: 7, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
        classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 5,
      }} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("문제를 불러오지 못했어요.");
    expect(screen.getByRole("alert")).toBeVisible();
    expect(document.querySelector(".student-skeleton-problem")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("넓이를 구하세요.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(load.mock.calls).toEqual([[7], [7]]);
  });

  it("remembers the portrait preference between problems", async () => {
    const problem = normalizeProblemContent({
      id: 7,
      presentation: { show_canvas: true },
      renderer_data: {
        view_box: { width: 720, height: 300 },
        elements: [{ type: "circle", attributes: { cx: 100, cy: 100, r: 30 } }],
      },
    }, 7);
    const first = render(<ProblemOrientationHint item={problem} locale="ko" />);
    fireEvent.click(await screen.findByRole("button", { name: "세로로 계속 보기" }));
    expect(screen.queryByRole("button", { name: "세로로 계속 보기" })).toBeNull();
    first.unmount();

    const read = vi.spyOn(Storage.prototype, "getItem");
    render(<ProblemOrientationHint item={problem} locale="ko" />);
    await waitFor(() => expect(read.mock.results).toContainEqual({ type: "return", value: "keep" }));
    expect(screen.queryByRole("button", { name: "세로로 계속 보기" })).toBeNull();
  });

  it("grades a practice choice immediately without regrading the same selection", async () => {
    const api = new StudentApiClient("");
    vi.spyOn(api, "getStudentProblem").mockResolvedValue({
      id: 7,
      revision: "r1",
      input_schema: { fields: [{ type: "choice", choices: [{ label: "○", value: "circle" }, { label: "×", value: "cross" }] }] },
    });
    const submit = vi.spyOn(api, "submitPracticeAttempt").mockResolvedValue({ is_correct: false });
    render(<PracticeLearningScreen api={api} locale="ko" onBack={() => {}}
      initialContext={{
        problemId: 7, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
        classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 5,
      }} />);
    const choice = await screen.findByRole("button", { name: "○" });
    fireEvent.click(choice);
    expect(await screen.findByTestId("practice-grading-feedback")).toHaveTextContent("다시 생각해 볼까요?");
    expect(submit).toHaveBeenCalledWith({ problem: 7, submitted_answer: "circle", content_revision: "r1" });
    fireEvent.click(choice);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("reloads a stale public problem from Django after a grading conflict", async () => {
    vi.stubEnv("VITE_STUDIO_PUBLIC_SNAPSHOT", "true");
    vi.stubEnv("VITE_STATIC_MODE", "false");
    const api = new StudentApiClient("");
    const problem = {
      id: 7, revision: `studio:1:${"a".repeat(64)}`, prompt: "이전 문제",
      input_schema: { fields: [{ type: "choice", choices: [{ label: "○", value: "circle" }, { label: "×", value: "cross" }] }] },
    };
    const load = vi.spyOn(api, "getStudentProblem").mockResolvedValueOnce(problem).mockResolvedValueOnce({
      ...problem, revision: `studio:2:${"b".repeat(64)}`, prompt: "새 승인 문제",
    });
    vi.spyOn(api, "submitPracticeAttempt").mockRejectedValueOnce(new ApiError(409, "new revision"));
    render(<PracticeLearningScreen api={api} locale="ko" onBack={() => {}}
      initialContext={{
        problemId: 7, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
        classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 5,
      }} />);
    fireEvent.click(await screen.findByRole("button", { name: "○" }));
    const notice = await screen.findByRole("alert");
    fireEvent.click(notice.querySelector("button")!);
    expect(await screen.findByText("새 승인 문제")).toBeVisible();
    expect(load).toHaveBeenNthCalledWith(1, 7, { scope: "public", live: false });
    expect(load).toHaveBeenNthCalledWith(2, 7, { scope: "public", live: true });
  });

  it("logs in, persists session across remount, switches language, and logs out", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/login/")) {
        return new Response(
          JSON.stringify({
            token: "tok-123",
            user: { id: 7, username: "student1", email: "", is_staff: false, role: "student" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/student/classes/")) {
        return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/api/v1/problems/catalog/")) {
        return new Response(
          JSON.stringify({ revision: "r1", grades: [], goal: { target: 5, completed_ids: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/auth/logout/")) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const { unmount } = render(<App apiClient={new StudentApiClient("")} />);

    // Login screen shown initially
    expect(await screen.findByText("로그인하고 나의 학습을 시작해요")).toBeInTheDocument();

    // Toggle language to Ukrainian and back
    fireEvent.click(screen.getByTestId("language-toggle"));
    expect(await screen.findByText("Увійдіть, щоб почати навчання")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("language-toggle"));
    expect(await screen.findByText("로그인하고 나의 학습을 시작해요")).toBeInTheDocument();

    // Submit login
    fireEvent.change(screen.getByLabelText("아이디"), { target: { value: "student1" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "공개 문제" })).toBeInTheDocument();
    });

    const menu = screen.getByLabelText("메뉴");
    fireEvent.click(menu);
    expect(menu.closest("details")).toHaveAttribute("open");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(menu.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(menu);
    fireEvent.change(screen.getByRole("combobox", { name: "문항 언어" }), { target: { value: "uk" } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("language=uk"))).toBe(true));
    fireEvent.click(screen.getByTestId("language-toggle"));
    expect(screen.getByRole("combobox", { name: "Мова завдань" })).toHaveValue("uk");
    fireEvent.click(screen.getByTestId("language-toggle"));
    // Unmount and remount to verify session persistence
    unmount();
    render(<App apiClient={new StudentApiClient("")} />);
    expect(await screen.findByRole("tab", { name: "공개 문제" })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("메뉴"));
    expect(screen.getByRole("combobox", { name: "문항 언어" })).toHaveValue("uk");

    // Logout
    fireEvent.click(screen.getByTestId("logout-btn"));
    expect(await screen.findByText("로그인하고 나의 학습을 시작해요")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("transitions main screen from grade list to unit route without opening a modal dialog", async () => {
    const api = new StudentApiClient("");
    vi.spyOn(api, "getStudentClasses").mockResolvedValue([]);
    vi.spyOn(api, "getProblemCatalog").mockResolvedValue({
      revision: "r1",
      goal: { target: 5, completed_ids: [] },
      grades: [
        {
          grade: 3,
          count: 110,
          categories: [
            { key: "unit:1:01:덧셈과 뺄셈", count: 101 },
            { key: "unit:1:02:평면도형", count: 9 },
          ],
        },
      ],
    });
    vi.spyOn(api, "getProblems").mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [{ id: 101, problem_id: "p101", title: "세로셈", grade: 3, category: "unit:1:01:덧셈과 뺄셈" }],
    });

    render(<ProblemLibraryScreen api={api} locale="ko" active onOpenProblem={() => {}} />);

    const gradeBtn = await screen.findByRole("button", { name: /3학년/ });
    fireEvent.click(gradeBtn);

    // Main screen switches directly to unit list without a dialog
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "3학년" })).toBeInTheDocument();
    const unitBtn = screen.getByRole("button", { name: /01단원 · 덧셈과 뺄셈/ });
    expect(unitBtn).toBeInTheDocument();

    // Selecting a unit transitions to practice types; clicking grade breadcrumb returns to unit route
    fireEvent.click(unitBtn);
    expect(await screen.findByRole("heading", { name: /01단원 · 덧셈과 뺄셈/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "3학년" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /02단원 · 평면도형/ })).toBeInTheDocument();

    // Clicking grade-list breadcrumb returns to grade cards
    fireEvent.click(screen.getByRole("button", { name: "학년 고르기" }));
    expect(screen.getByRole("button", { name: /3학년/ })).toBeInTheDocument();
  });

  it("expands a practice type card into detail on click and starts learning from the detail panel", async () => {
    const onStart = vi.fn();
    const groups = [
      {
        id: "models",
        title: "수 모형과 자리값",
        count: 2,
        problems: [
          { id: 1, problem_id: "p1", title: "p1", grade: 3, category: "u1" },
          { id: 2, problem_id: "p2", title: "p2", grade: 3, category: "u1" },
        ],
      },
      {
        id: "vertical",
        title: "세로셈",
        count: 3,
        problems: [
          { id: 3, problem_id: "p3", title: "p3", grade: 3, category: "u1" },
          { id: 4, problem_id: "p4", title: "p4", grade: 3, category: "u1" },
          { id: 5, problem_id: "p5", title: "p5", grade: 3, category: "u1" },
        ],
      },
    ];

    render(
      <PracticeTypeFlow
        groups={groups}
        completed={new Set(["1"])}
        locale="ko"
        onStart={onStart}
      />,
    );

    // No standalone "이 유형 풀기" button before opening a card
    expect(screen.queryByRole("button", { name: "이 유형 풀기" })).toBeNull();

    const verticalCard = screen.getByRole("button", { name: /^세로셈/ });
    expect(verticalCard).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(verticalCard);

    expect(verticalCard).toHaveAttribute("aria-expanded", "true");
    const startBtn = await screen.findByRole("button", { name: "학습 시작하기" });
    expect(startBtn).toBeInTheDocument();

    // Closing returns to collapsed list
    const closeBtn = screen.getByRole("button", { name: "목록으로 돌아가기" });
    fireEvent.click(closeBtn);
    await vi.waitFor(() => {
      expect(verticalCard).toHaveAttribute("aria-expanded", "false");
    });

    // Opening partially solved card shows "이어서 풀기" and calls onStart
    const modelsCard = screen.getByRole("button", { name: /^수 모형과 자리값/ });
    fireEvent.click(modelsCard);
    const continueBtn = await screen.findByRole("button", { name: "이어서 풀기" });
    fireEvent.click(continueBtn);
    expect(onStart).toHaveBeenCalledWith(groups[0], expect.stringMatching(/^tutor-/));
  });
});
