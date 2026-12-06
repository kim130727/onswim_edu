// Lucian UX/UI Prompt #083 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#083
import React from "react";
import { translateStudent, type StudentLocale } from "@modu/student-renderer";

export interface PracticeGoalCardProps {
  done: number;
  target: number;
  locale: StudentLocale;
}

export const PracticeGoalCard: React.FC<PracticeGoalCardProps> = ({ done, target, locale }) => {
  const safeTarget = Math.max(1, target);
  const progress = Math.max(0, Math.min(done, safeTarget));
  const achieved = done >= safeTarget;
  const label = translateStudent(locale, "dailyGoal");

  return (
    <section className={`ux u083 student-goal-card${achieved ? " achieved" : ""}`} aria-label={label}>
      <div className="student-goal-header">
        <h2>{achieved ? translateStudent(locale, "goalAchieved") : label}</h2>
        <span className="student-goal-count">
          {done} / {safeTarget}
        </span>
      </div>
      <p className="student-goal-help">
        {achieved
          ? translateStudent(locale, "goalCongratulations", { count: done })
          : translateStudent(locale, "goalHelp", { count: safeTarget })}
      </p>
      <div
        className="u083-trk"
        role="progressbar"
        aria-label={label}
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={safeTarget}
      >
        <span
          className="u083-fill"
          aria-hidden="true"
          style={{ "--p": progress / safeTarget } as React.CSSProperties}
        />
      </div>
    </section>
  );
};
