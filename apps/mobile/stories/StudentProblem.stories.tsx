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

export default { id: "student-problem", title: "학습/문제 화면" } satisfies Meta;

export const Addition: StoryObj = {
  loaders: [async () => {
    const response = await fetch("./static-data/problems/12.json");
    if (!response.ok) throw new Error("대표 문제를 열 수 없습니다.");
    return { content: await response.json() };
  }],
  render: (_, { loaded }) => <PracticeExample content={loaded.content} />,
};

export const Correct: StoryObj = {
  render: () => <StudentFeedbackPill grading={{ status: "correct", correct: true, message: "정답이에요!" }} />,
};
