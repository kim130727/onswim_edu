import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  RendererCanvas,
  normalizeProblemContent,
  prepareCanvasRenderer,
  type StudentProblemContent,
} from "@modu/student-renderer";
import { ChatQuizSession } from "../components/ChatQuizSession";
import { PracticeLearningScreen } from "../screens/PracticeLearningScreen";
import type { ProblemListItem, StudentApiClient } from "../services/api";

function makeWideProblem(id: number, title: string, prompt: string): StudentProblemContent {
  return {
    id,
    title,
    prompt,
    revision: "v1",
    presentation: { mode: "panel_input", show_canvas: true },
    input_schema: {
      fields: [{ id: "answer", type: "text", label: "정답" }],
    },
    renderer_data: {
      view_box: { width: 640, height: 640, background: "#ffffff" },
      presentation_viewport: { x: 20, y: 200, width: 600, height: 200 },
      elements: [
        {
          id: "line1",
          type: "rect",
          attributes: { x: 40, y: 240, width: 560, height: 120, fill: "#e7f3ec", stroke: "#1f6b47" },
        },
      ],
    },
  };
}

describe("RendererCanvas fitMode", () => {
  it("uses natural aspect height for wide diagrams in natural mode and keeps square by default", () => {
    const content = makeWideProblem(1, "수직선", "빈칸에 알맞은 수를 쓰세요.");
    const item = normalizeProblemContent(content, 1);
    const prepared = prepareCanvasRenderer(item);

    const { container: squareContainer } = render(
      <RendererCanvas renderer={prepared} fieldValues={null} inputsEnabled={false} />,
    );
    const squareStage = squareContainer.querySelector<HTMLElement>(".modu-student-canvas-square")!;
    expect(squareStage.dataset.fitMode).toBe("square");
    expect(parseFloat(squareStage.style.height)).toBeCloseTo(parseFloat(squareStage.style.width), 0);

    const { container: naturalContainer } = render(
      <RendererCanvas
        renderer={prepared}
        fieldValues={null}
        inputsEnabled={false}
        fitMode="natural"
        maxCanvasHeight={300}
      />,
    );
    const naturalStage = naturalContainer.querySelector<HTMLElement>(".modu-student-canvas-square")!;
    expect(naturalStage.dataset.fitMode).toBe("natural");
    expect(parseFloat(naturalStage.style.height)).toBeLessThan(parseFloat(naturalStage.style.width));
  });

  it("falls back to square mode when interactive widgets are present", () => {
    const item = normalizeProblemContent(
      {
        id: 2,
        title: "각도기",
        prompt: "각도를 재어 보세요.",
        presentation: { mode: "panel_input", show_canvas: true },
        input_schema: { fields: [{ id: "answer", type: "number" }] },
        renderer_data: {
          view_box: { width: 640, height: 640 },
          presentation_viewport: { x: 0, y: 120, width: 640, height: 240 },
          elements: [
            {
              id: "w1",
              type: "interactive_widget",
              attributes: { x: 20, y: 140, width: 200, height: 200 },
              widget: { kind: "protractor_2d", mode: "explore" },
            },
          ],
        },
      },
      2,
    );
    const prepared = prepareCanvasRenderer(item);
    const { container } = render(
      <RendererCanvas renderer={prepared} fieldValues={null} inputsEnabled fitMode="natural" />,
    );
    const stage = container.querySelector<HTMLElement>(".modu-student-canvas-square")!;
    expect(stage.dataset.fitMode).toBe("square");
  });
});

describe("ChatQuizSession", () => {
  it("runs a face-to-face Open Peeps chat quiz, collapses past canvases, and shows final score & feedback", async () => {
    const list: ProblemListItem[] = [
      { id: 101, title: "덧셈 1", problem_type: "덧셈" },
      { id: 102, title: "도형 둘레", problem_type: "도형 둘레" },
    ];
    const problemsById: Record<number, StudentProblemContent> = {
      101: makeWideProblem(101, "덧셈 1", "2 + 3은 얼마인가요?"),
      102: makeWideProblem(102, "도형 둘레", "정사각형의 둘레를 구하세요."),
    };

    const api = {
      apiBaseUrl: "",
      usesPublicProblemSnapshot: false,
      usesContentGateway: false,
      getStudentProblem: vi.fn(async (id: number) => problemsById[id]),
      submitPracticeAttempt: vi.fn(async (payload: { problem: number; submitted_answer: unknown }) => ({
        is_correct: payload.problem === 101 && payload.submitted_answer === "5",
      })),
    } as unknown as StudentApiClient;

    const onCorrectSolved = vi.fn();

    render(
      <ChatQuizSession
        api={api}
        locale="ko"
        list={list}
        startIndex={0}
        scope="public"
        classroomId={null}
        sessionSize={2}
        characterSeed={0}
        onBack={vi.fn()}
        onCorrectSolved={onCorrectSolved}
      />,
    );

    // Tutor faces right and student faces left (facing each other)
    const tutorImg = screen.getByTestId("chat-tutor-actor").querySelector("img")!;
    const studentImg = screen.getByTestId("chat-student-actor").querySelector("img")!;
    expect(tutorImg.dataset.facing).toBe("right");
    expect(studentImg.dataset.facing).toBe("left");

    // First problem loads
    expect(await screen.findByText("2 + 3은 얼마인가요?")).toBeInTheDocument();

    // Answer problem 1 correctly
    const input1 = screen.getByRole("textbox");
    fireEvent.change(input1, { target: { value: "5" } });
    fireEvent.click(screen.getByTestId("chat-send-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("chat-answer-bubble-0-0")).toHaveTextContent("5");
    });
    expect(onCorrectSolved).toHaveBeenCalledTimes(1);

    // Move to problem 2 -> problem 1 canvas collapses to toggle button
    fireEvent.click(screen.getByTestId("chat-next-btn"));
    expect(await screen.findByText("정사각형의 둘레를 구하세요.")).toBeInTheDocument();
    expect(screen.getByTestId("chat-expand-canvas-0")).toBeInTheDocument();

    // Answer problem 2 incorrectly and finish
    const input2 = screen.getByRole("textbox");
    fireEvent.change(input2, { target: { value: "99" } });
    fireEvent.click(screen.getByTestId("chat-send-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("chat-skip-btn")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("chat-skip-btn"));

    // Final report bubble shows score, strengths, and weaknesses
    expect(await screen.findByTestId("chat-final-report")).toBeInTheDocument();
    expect(screen.getByTestId("chat-report-score")).toHaveTextContent("50점");
    expect(screen.getByTestId("chat-report-strengths")).toHaveTextContent("덧셈");
    expect(screen.getByTestId("chat-report-weaknesses")).toHaveTextContent("도형 둘레");
  });

  it("opens PracticeLearningScreen in Open Peeps chat mode by default when a problem list is present", async () => {
    const list: ProblemListItem[] = [
      { id: 101, title: "덧셈 1", problem_type: "덧셈" },
    ];
    const api = {
      apiBaseUrl: "",
      usesPublicProblemSnapshot: false,
      usesContentGateway: false,
      getStudentProblem: vi.fn(async () => makeWideProblem(101, "덧셈 1", "2 + 3은 얼마인가요?")),
      submitPracticeAttempt: vi.fn(async () => ({ is_correct: true })),
    } as unknown as StudentApiClient;

    render(
      <PracticeLearningScreen
        api={api}
        locale="ko"
        onBack={vi.fn()}
        initialContext={{
          problemId: 101,
          list,
          index: 0,
          page: 1,
          totalCount: 1,
          scope: "public",
          classroomId: null,
          grade: 3,
          category: "덧셈",
          goalDone: 0,
          goalTarget: 5,
        }}
      />,
    );

    expect(await screen.findByTestId("chat-quiz-session")).toBeInTheDocument();
    expect(await screen.findByText("2 + 3은 얼마인가요?")).toBeInTheDocument();
  });

  it("recovers canvas direct inputs when presentation/input_schema are null, hands canvas to student bubble, and shows tutor advice", async () => {
    const legacyDirectInputProblem: StudentProblemContent = {
      id: 12,
      title: "자리값별 부분합으로 덧셈하기",
      prompt: "자리값별 부분합으로 덧셈하기",
      problem_type: "multi_numeric_answer_expanded_vertical_addition_problem",
      revision: "r1",
      renderer_data: {
        view_box: { width: 640, height: 420, background: "#ffffff" },
        elements: [
          {
            id: "slot.ones",
            type: "rect",
            attributes: { x: 280, y: 120, width: 60, height: 44, stroke: "#111" },
            interaction: { role: "answer", type: "input", order: 0, keyboard: "number", max_length: 1, value_type: "digit", include_in_submission: true },
          },
          {
            id: "slot.tens",
            type: "rect",
            attributes: { x: 250, y: 180, width: 90, height: 44, stroke: "#111" },
            interaction: { role: "answer", type: "input", order: 1, keyboard: "number", max_length: 2, value_type: "integer", include_in_submission: true },
          },
        ],
      },
    };

    const normalized = normalizeProblemContent(legacyDirectInputProblem, 12);
    expect(normalized.canvasInputs).toBe(true);
    expect(normalized.fields).toHaveLength(2);

    const api = {
      apiBaseUrl: "",
      usesPublicProblemSnapshot: false,
      usesContentGateway: false,
      getStudentProblem: vi.fn(async () => legacyDirectInputProblem),
      submitPracticeAttempt: vi.fn(async () => ({ is_correct: true })),
    } as unknown as StudentApiClient;

    render(
      <ChatQuizSession
        api={api}
        locale="ko"
        list={[{ id: 12, title: "자리값별 부분합으로 덧셈하기", problem_type: "multi_numeric_answer_expanded_vertical_addition_problem" }]}
        startIndex={0}
        scope="public"
        classroomId={null}
        sessionSize={1}
        characterSeed={0}
        onBack={vi.fn()}
      />,
    );

    // Interactive canvas is handed to the student side bubble
    expect(await screen.findByTestId("chat-student-canvas-0")).toBeInTheDocument();
    expect(screen.getByTestId("renderer-input-slot-0")).toBeInTheDocument();
    expect(screen.getByTestId("renderer-input-slot-1")).toBeInTheDocument();

    // Request tutor step-by-step advice
    fireEvent.click(screen.getByTestId("chat-hint-btn"));
    expect(await screen.findByTestId("chat-advice-bubble-0-0")).toBeInTheDocument();
  });
});
