// Lucian UX/UI Prompt #201 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#201
import { useState } from "react";
import type { StudentLocale } from "@modu/student-renderer";
import type { PracticeTypeGroup } from "../services/practiceTypes";
import "./PracticeTypeFlow.css";

export function PracticeTypeFlow({ groups, completed, locale, onStart }: {
  groups: PracticeTypeGroup[];
  completed: ReadonlySet<string>;
  locale: StudentLocale;
  onStart: (group: PracticeTypeGroup) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const progress = groups.map((group) => group.problems.filter((problem) => completed.has(String(problem.id))).length);
  const next = groups.findIndex((group, index) => progress[index] < group.count);
  const selected = groups.find((group) => group.id === selectedId) ?? groups[Math.max(0, next)];
  if (!selected) return null;

  const ko = locale === "ko";
  const finished = groups.filter((group, index) => progress[index] === group.count).length;
  return <section className="ux u201" aria-label={ko ? "유형별 학습" : "Навчання за типами"}>
    <header className="u201-hd">
      <div><h3>{ko ? "유형별 학습" : "Навчання за типами"}</h3>
        <small>{ko ? `${finished}/${groups.length} 유형 완료` : `Пройдено ${finished}/${groups.length}`}</small>
      </div>
    </header>
    <ol className="u201-ls" role="list">
      {groups.map((group, index) => {
        const active = group.id === selected.id;
        const done = progress[index] === group.count;
        return <li key={group.id}>
          {index > 0 && <span key={active ? "selected" : "waiting"} className={`u201-connector${active ? " is-on" : ""}`} aria-hidden="true" />}
          <button type="button" className={`u201-nd${active ? " is-run" : ""}${done ? " is-done" : ""}`}
            aria-pressed={active} onClick={() => setSelectedId(group.id)}>
            <span className="u201-ic" aria-hidden="true">{index + 1}</span>
            <span className="u201-tx"><strong>{group.title}</strong>
              <span>{ko ? `${progress[index]}/${group.count}문제${done ? " 완료" : ""}`
                : `${progress[index]}/${group.count} задач${done ? " · завершено" : ""}`}</span></span>
            <span className="u201-s" aria-hidden="true" />
          </button>
          {active && <div className="u201-actions">
            <button type="button" className="u201-run" onClick={() => {
              setSelectedId(null);
              onStart(group);
            }}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 1.5l6 3.5-6 3.5z" fill="currentColor" /></svg>
              {ko ? "이 유형 풀기" : "Розпочати цей тип"}
            </button>
          </div>}
        </li>;
      })}
    </ol>
  </section>;
}
