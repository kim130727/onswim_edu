import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { normalizeProblemContent } from "@modu/student-renderer";
import { App } from "../App";
import { ProblemOrientationHint } from "../components/ProblemOrientationHint";
import { PracticeLearningScreen } from "../screens/PracticeLearningScreen";
import { ProblemLibraryScreen } from "../screens/ProblemLibraryScreen";
import { StudentApiClient } from "../services/api";

describe("Student React App (auth, session persistence, locale, practice)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

    // Unmount and remount to verify session persistence
    unmount();
    render(<App apiClient={new StudentApiClient("")} />);
    expect(await screen.findByRole("tab", { name: "공개 문제" })).toBeInTheDocument();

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
});
