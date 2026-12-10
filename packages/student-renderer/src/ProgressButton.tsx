// Lucian UX/UI Prompt #438 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#438
import { useEffect, useState, type ComponentProps } from "react";
import "./ProgressButton.css";

export function ProgressButton({
  busy = false, done = false, busyLabel, doneLabel, task, children, className, disabled, ...button
}: ComponentProps<"button"> & {
  busy?: boolean;
  done?: boolean;
  busyLabel: string;
  doneLabel: string;
  task?: () => Promise<boolean> | undefined;
}) {
  const [taskPending, setTaskPending] = useState(false);
  const [taskDone, setTaskDone] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const pending = busy || taskPending;
  const completed = done || taskDone;
  useEffect(() => {
    setShowDone(completed && !pending);
    if (!completed || pending) return;
    const timer = window.setTimeout(() => setShowDone(false), 1100);
    return () => window.clearTimeout(timer);
  }, [completed, pending]);
  const state = pending ? "busy" : completed && showDone ? "ok" : "idle";

  async function runTask() {
    if (!task || pending || disabled) return;
    setTaskPending(true);
    setTaskDone(false);
    try {
      setTaskDone((await task()) === true);
    } finally {
      setTaskPending(false);
    }
  }

  return <button {...button} className={`ux u438-b ${className ?? ""}`} data-s={state}
    onClick={task ? () => { void runTask(); } : button.onClick}
    aria-busy={pending || undefined} aria-description={state === "busy" ? busyLabel : state === "ok" ? doneLabel : undefined}
    disabled={pending || disabled}>
    <span className="u438-l">{children}</span>
    <span className="u438-sp" aria-hidden="true" />
    <svg className="u438-ck" viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 11.5l4 4L17 7.5" /></svg>
    <span className="u438-ring" aria-hidden="true" />
  </button>;
}
