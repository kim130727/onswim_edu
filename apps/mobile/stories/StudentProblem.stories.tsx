import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { normalizeProblemContent, StudentProblemView, StudentFeedbackPill } from "@modu/student-renderer";
import type { StudentProblemContent } from "@modu/student-renderer";
import "../src/styles.css";

function PracticeExample({ content }: { content: StudentProblemContent }) {
  const [answer, setAnswer] = useState<unknown>(null);
  const item = normalizeProblemContent(content, content.problem_id ?? 0);
  return <StudentProblemView item={item} value={answer} onChange={setAnswer} enabled locale="ko" />;
}

async function loadStaticProblem(filename: string): Promise<{ content: StudentProblemContent }> {
  const response = await fetch(`./static-data/problems/${filename}`);
  if (!response.ok) throw new Error(`대표 문제(${filename})를 열 수 없습니다.`);
  return { content: await response.json() };
}

function problemStory(filename: string): StoryObj {
  return {
    loaders: [() => loadStaticProblem(filename)],
    render: (_, { loaded }) => <PracticeExample content={loaded.content} />,
  };
}

export default { id: "student-problem", title: "학습/문제 화면" } satisfies Meta;

export const Addition: StoryObj = problemStory("12.json");

export const VerticalAdditionBlanks: StoryObj = problemStory("3.json");

export const MultiplicationChoice: StoryObj = problemStory("48.json");

export const MapEstimateChoice: StoryObj = problemStory("62.json");

export const FractionBars: StoryObj = problemStory("69.json");

export const NumberLine: StoryObj = problemStory("70.json");

export const GeometryCanvasSelect: StoryObj = problemStory("31.json");

export const ComparisonOperator: StoryObj = problemStory("1.json");

export const Correct: StoryObj = {
  render: () => <StudentFeedbackPill grading={{ status: "correct", correct: true, message: "정답이에요!" }} />,
};

export const RetryAndSaved: StoryObj = {
  render: () => (
    <div style={{ display: "grid", gap: "12px", justifyItems: "start" }}>
      <StudentFeedbackPill grading={{ status: "incorrect", correct: false, message: "다시 생각해 보아요!" }} />
      <StudentFeedbackPill grading={{ status: "saved", correct: null, message: "저장했어요!" }} />
    </div>
  ),
};

export const DarkThemeChoice: StoryObj = {
  loaders: [() => loadStaticProblem("48.json")],
  render: (_, { loaded }) => (
    <div data-mm-surface="student" data-theme="dark" style={{ background: "var(--mm-color-bg-app)", padding: 16 }}>
      <PracticeExample content={loaded.content} />
    </div>
  ),
};
