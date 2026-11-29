import React from "react";
import type { GradingResultModel } from "./types";

export interface StudentFeedbackPillProps {
  grading: GradingResultModel;
  className?: string;
  testId?: string;
}

export const StudentFeedbackPill: React.FC<StudentFeedbackPillProps> = ({
  grading,
  className = "",
  testId,
}) => {
  const isCorrect = grading.status === "correct";
  const isSaved = grading.status === "saved";

  return (
    <div
      className={`modu-feedback-pill ${grading.status}${className ? ` ${className}` : ""}`}
      data-testid={testId}
      role="status"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        {isCorrect ? (
          <>
            <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M6.5 10.2L8.9 12.6L13.7 7.6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : isSaved ? (
          <>
            <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M10 6.5V10.5M10 13.5H10.01"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M7.2 7.2L12.8 12.8M12.8 7.2L7.2 12.8"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <span>{grading.message}</span>
    </div>
  );
};
