import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { ProblemLibraryScreen } from "../src/screens/ProblemLibraryScreen";
import { PracticeLearningScreen, type PracticeSessionContext } from "../src/screens/PracticeLearningScreen";
import { StaticStudentApiClient } from "../src/services/staticApi";
import "../src/styles.css";

const api = new StaticStudentApiClient();

function LibraryExample({ theme }: { theme: "light" | "dark" }) {
  const [practice, setPractice] = useState<PracticeSessionContext | null>(null);
  return <main data-theme={theme} className="student-main">
    <div hidden={Boolean(practice)}>
      <ProblemLibraryScreen api={api} locale="ko" active={!practice} onOpenProblem={setPractice} />
    </div>
    {practice && <PracticeLearningScreen api={api} locale="ko" initialContext={practice} onBack={() => setPractice(null)} />}
  </main>;
}

export default { id: "problem-library", title: "학습/문제 라이브러리" } satisfies Meta;
export const Library: StoryObj = { render: () => <LibraryExample theme="light" /> };
export const DarkLibrary: StoryObj = { render: () => <LibraryExample theme="dark" /> };
