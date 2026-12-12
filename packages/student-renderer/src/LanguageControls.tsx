import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { normalizeProblemContent } from "./presentation";
import { StudentProblemView } from "./StudentProblemView";
import type { StudentLocale, StudentProblemContent } from "./types";
import "./LanguageControls.css";

export function LanguageSelect(props: {
  locale: StudentLocale; value: string; onChange: (language: StudentLocale) => void;
  screen?: boolean; all?: false;
} | {
  locale: StudentLocale; value: string; onChange: (language: StudentLocale | "all") => void;
  screen?: false; all: true;
}) {
  const { locale, value, onChange, screen, all } = props;
  const label = screen ? (locale === "ko" ? "화면 언어" : "Мова інтерфейсу")
    : (locale === "ko" ? "문항 언어" : "Мова завдань");
  return <label className="mm-language-select">
    {label}
    <select aria-label={label} value={value} onChange={event => {
      const language = event.target.value;
      if (language === "ko" || language === "uk") onChange(language);
      else if (props.all) props.onChange("all");
    }}>
      {all && <option value="all">{locale === "ko" ? "전체" : "Усі"}</option>}
      <option value="ko" lang="ko">한국어</option>
      <option value="uk" lang="uk">Українська</option>
    </select>
  </label>;
}

export function workspaceLanguage(key: string) {
  let current: StudentLocale = "ko";
  try { if (localStorage.getItem(key) === "uk") current = "uk"; } catch { /* private mode */ }
  const listeners = new Set<() => void>();
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  };
  function change(locale: StudentLocale) {
    current = locale;
    try { localStorage.setItem(key, locale); } catch { /* session only */ }
    listeners.forEach(notify => notify());
  }
  function useLocale() {
    return useSyncExternalStore(subscribe, () => current);
  }
  function Switch() {
    const locale = useLocale();
    useEffect(() => { document.documentElement.lang = locale; }, [locale]);
    return <LanguageSelect screen locale={locale} value={locale} onChange={change} />;
  }
  return { useLocale, Switch };
}

const topics: Record<string, string> = {
  "곱셈": "Множення", "나눗셈": "Ділення", "원": "Коло", "분수": "Дроби",
  "분수와 소수": "Звичайні та десяткові дроби", "들이와 무게": "Місткість і маса",
  "덧셈과 뺄셈": "Додавання і віднімання", "평면도형": "Плоскі фігури",
  "길이와 시간": "Довжина і час", "자료의 정리": "Упорядкування даних",
};
export function unitTitle(topic: string, locale: StudentLocale) {
  return locale === "uk" ? topics[topic] ?? topic : topic;
}

export function LanguageComparison({ locale, load, comparisonKey }: {
  locale: StudentLocale;
  comparisonKey?: string;
  load: () => Promise<[StudentProblemContent, StudentProblemContent]>;
}) {
  const [open, setOpen] = useState(false);
  const [pair, setPair] = useState<StudentProblemContent[]>();
  const [failed, setFailed] = useState(false);
  const [changed, setChanged] = useState(false);
  const pending = useRef(false);
  const ko = locale === "ko";
  const title = ko ? "원문과 번역 비교" : "Порівняти з оригіналом";
  async function show() {
    setOpen(true);
    if (pending.current) return;
    pending.current = true;
    setPair(undefined);
    setFailed(false);
    setChanged(false);
    try {
      const documents = await load();
      setPair(documents);
      const revision = documents[0].revision;
      if (comparisonKey && revision) {
        try {
          const key = "onswim.comparison." + comparisonKey;
          const previous = localStorage.getItem(key);
          setChanged(previous !== null && previous !== String(revision));
          localStorage.setItem(key, String(revision));
        } catch { /* comparison remains available without browser storage */ }
      }
    } catch { setFailed(true); }
    finally { pending.current = false; }
  }
  return <>
    <button type="button" className="mm-compare-button" onClick={() => void show()}>{title}</button>
    {open && <dialog className="mm-compare" aria-label={title}
      ref={node => { if (node && !node.open) node.showModal(); }} onClose={() => setOpen(false)}>
      <header><strong>{title}</strong>
        <button className="mm-compare-button" type="button" onClick={() => setOpen(false)}>{ko ? "닫기" : "Закрити"}</button>
      </header>
      {changed && <p role="status">{ko ? "이 브라우저에서 마지막으로 비교한 뒤 한국어 원본이 변경됐습니다." : "Корейський оригінал змінився з часу останнього порівняння в цьому браузері."}</p>}
      {failed ? <p role="alert">{ko ? "두 문항의 접근 권한과 버전을 확인하세요." : "Перевірте доступ і версії обох завдань."}</p>
        : !pair ? <p role="status">{ko ? "불러오는 중…" : "Завантаження…"}</p>
        : <div className="mm-comparison-columns">{pair.map((content, i) => {
          const lang = i === 0 ? "ko" : "uk";
          const item = normalizeProblemContent(content, content.problem_id ?? lang);
          return <section key={lang} lang={lang} data-mm-surface="student">
            <h2>{i ? "Українська" : "한국어"}</h2>
            {i === 1 && /[가-힣]/.test(item.prompt + item.title) &&
              <p role="status">{ko ? "한국어가 남아 있어 번역 확인이 필요합니다." : "Залишився корейський текст. Перевірте переклад."}</p>}
            <StudentProblemView item={item} enabled={false} value={null} onChange={() => {}} locale={lang} />
          </section>;
        })}</div>}
    </dialog>}
  </>;
}
