// Lucian UX/UI Prompt #328 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#328
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StudentLocale } from "@modu/student-renderer";
import {
  OPEN_PEEP_STUDENTS,
  OPEN_PEEP_TUTORS,
  getSavedStudentPeep,
  peepSvgToDataUri,
  saveStudentPeep,
  type OpenPeepCharacter,
} from "../assets/openPeepsPresets";
import type { PracticeTypeGroup } from "../services/practiceTypes";
import "./PracticeTypeFlow.css";

const TONE_COUNT = 6;
const ANIM_OPTIONS = {
  duration: 560,
  easing: "cubic-bezier(.3,1.05,.35,1)",
  fill: "both" as const,
};

interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function cancelAnimations(el: HTMLElement | null) {
  if (!el || typeof el.getAnimations !== "function") return;
  for (const anim of el.getAnimations()) anim.cancel();
}

export function PracticeTypeFlow({ groups, completed, locale, onStart }: {
  groups: PracticeTypeGroup[];
  completed: ReadonlySet<string>;
  locale: StudentLocale;
  onStart: (group: PracticeTypeGroup, tutorId?: string) => void;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [detailIn, setDetailIn] = useState(false);
  const [myStudent, setMyStudent] = useState<OpenPeepCharacter>(() => getSavedStudentPeep());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tutorOffset] = useState<number>(() => Math.floor(Math.random() * OPEN_PEEP_TUTORS.length));

  const groupTutors = useMemo(
    () =>
      groups.map((_, idx) => OPEN_PEEP_TUTORS[(idx + tutorOffset) % OPEN_PEEP_TUTORS.length]),
    [groups, tutorOffset],
  );

  const rootRef = useRef<HTMLElement | null>(null);
  const dtRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const ttlRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const busyRef = useRef(false);
  const openRafRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (openRafRef.current !== null) window.cancelAnimationFrame(openRafRef.current);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      cancelAnimations(dtRef.current);
      cancelAnimations(heroRef.current);
      cancelAnimations(ttlRef.current);
    };
  }, []);

  const progress = groups.map((group) =>
    group.problems.filter((problem) => completed.has(String(problem.id))).length
  );

  const measureCard = useCallback((el: HTMLElement | null): CardRect => {
    const root = rootRef.current;
    if (!root || !el) return { x: 16, y: 72, w: 280, h: 104 };
    const r = el.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const k = rr.width > 0 ? root.offsetWidth / rr.width : 1;
    return {
      x: (r.left - rr.left) * k,
      y: (r.top - rr.top) * k,
      w: r.width * k,
      h: r.height * k,
    };
  }, []);

  const buildFrames = useCallback((c: CardRect) => {
    const root = rootRef.current;
    const hero = heroRef.current;
    const ttl = ttlRef.current;
    const rw = Math.max(root?.offsetWidth || 320, 1);
    const rh = Math.max(root?.offsetHeight || 440, 1);
    const hw = Math.max(hero?.offsetWidth || rw, 1);
    const hh = Math.max(hero?.offsetHeight || 200, 1);
    const ttlBottom = (ttl?.offsetTop ?? 132) + (ttl?.offsetHeight ?? 52);

    const right = Math.max(0, rw - c.x - c.w);
    const bottom = Math.max(0, rh - c.y - c.h);
    const clip0 = `inset(${c.y}px ${right}px ${bottom}px ${c.x}px round 18px)`;
    const clip1 = "inset(0px 0px 0px 0px round 22px)";

    return {
      dt: [{ clipPath: clip0 }, { clipPath: clip1 }],
      hero: [
        { transform: `translate(${c.x}px,${c.y}px) scale(${c.w / hw},${c.h / hh})` },
        { transform: "none" },
      ],
      ttl: [
        { transform: `translate(${c.x + 18 - 22}px,${c.y + c.h - 16 - ttlBottom}px) scale(.76)` },
        { transform: "none" },
      ],
    };
  }, []);

  const runFlip = useCallback((c: CardRect, reverse: boolean, done: () => void) => {
    const dt = dtRef.current;
    const hero = heroRef.current;
    const ttl = ttlRef.current;
    const rm = prefersReducedMotion();
    if (rm || !dt || !hero || !ttl || typeof dt.animate !== "function") {
      done();
      return;
    }
    const f = buildFrames(c);
    const opts: KeyframeAnimationOptions = {
      ...ANIM_OPTIONS,
      direction: reverse ? "reverse" : "normal",
    };
    dt.animate(f.dt, opts);
    hero.animate(f.hero, opts);
    const anim = ttl.animate(f.ttl, opts);
    anim.onfinish = () => {
      if (mountedRef.current) done();
    };
  }, [buildFrames]);

  const handleOpen = useCallback((index: number) => {
    if (busyRef.current || openIndex !== null) return;
    const cardEl = cardRefs.current[index] ?? null;
    const rect = measureCard(cardEl);
    const canAnimate = !prefersReducedMotion() && typeof dtRef.current?.animate === "function";

    setOpenIndex(index);

    const root = rootRef.current;
    if (root && typeof root.scrollIntoView === "function") {
      const top = root.getBoundingClientRect().top;
      if (top < 56 || top > window.innerHeight * 0.55) {
        root.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
      }
    }

    if (!canAnimate) {
      busyRef.current = false;
      setDetailIn(true);
      closeBtnRef.current?.focus({ preventScroll: true });
      return;
    }

    busyRef.current = true;
    setDetailIn(false);
    openRafRef.current = window.requestAnimationFrame(() => {
      openRafRef.current = null;
      if (!mountedRef.current) return;
      runFlip(rect, false, () => {
        busyRef.current = false;
        setDetailIn(true);
        closeBtnRef.current?.focus({ preventScroll: true });
      });
    });
  }, [measureCard, openIndex, runFlip]);

  const handleClose = useCallback(() => {
    if (busyRef.current || openIndex === null) return;
    const idx = openIndex;
    const cardEl = cardRefs.current[idx] ?? null;
    const rect = measureCard(cardEl);
    const canAnimate = !prefersReducedMotion() && typeof dtRef.current?.animate === "function";
    setDetailIn(false);

    if (!canAnimate) {
      cancelAnimations(dtRef.current);
      cancelAnimations(heroRef.current);
      cancelAnimations(ttlRef.current);
      setOpenIndex(null);
      busyRef.current = false;
      cardRefs.current[idx]?.focus({ preventScroll: true });
      return;
    }

    busyRef.current = true;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (!mountedRef.current) return;
      runFlip(rect, true, () => {
        cancelAnimations(dtRef.current);
        cancelAnimations(heroRef.current);
        cancelAnimations(ttlRef.current);
        setOpenIndex(null);
        busyRef.current = false;
        cardRefs.current[idx]?.focus({ preventScroll: true });
      });
    }, 160);
  }, [measureCard, openIndex, runFlip]);

  useEffect(() => {
    if (openIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose, openIndex]);

  if (!groups.length) return null;

  const ko = locale === "ko";
  const finished = groups.filter((group, index) => progress[index] === group.count).length;
  const activeGroup = openIndex !== null ? groups[openIndex] ?? null : null;
  const activeSolved = openIndex !== null ? progress[openIndex] ?? 0 : 0;
  const activeTotal = activeGroup?.count ?? 0;
  const activeDone = activeGroup !== null && activeSolved >= activeTotal;
  const activeRemaining = Math.max(0, activeTotal - activeSolved);
  const activePercent = activeTotal > 0 ? Math.round((activeSolved / activeTotal) * 100) : 0;
  const activeTone = openIndex !== null ? openIndex % TONE_COUNT : 0;

  const startLabel = ko
    ? (activeDone ? "다시 풀기" : activeSolved > 0 ? "이어서 풀기" : "학습 시작하기")
    : (activeDone ? "Розв’язати знову" : activeSolved > 0 ? "Продовжити" : "Почати навчання");

  const detailDesc = activeGroup
    ? ko
      ? activeDone
        ? `총 ${activeTotal}문제를 모두 완료했어요. 원할 때 다시 풀며 개념을 복습할 수 있어요.`
        : activeSolved > 0
          ? `총 ${activeTotal}문제 중 ${activeSolved}문제를 풀었어요. 남은 ${activeRemaining}문제를 이어서 풀어 보세요.`
          : `총 ${activeTotal}문제로 구성된 유형이에요. 차례대로 풀며 풀이 감각을 익혀 보세요.`
      : activeDone
        ? `Усі ${activeTotal} задач виконано. Ви можете повторити цей тип у будь-який час.`
        : activeSolved > 0
          ? `Виконано ${activeSolved} із ${activeTotal} задач. Залишилося ${activeRemaining}.`
          : `Цей тип містить ${activeTotal} задач. Розв’язуйте їх по черзі.`
    : "";

  return (
    <section
      ref={rootRef}
      className={`ux u328${openIndex !== null ? " is-open" : ""}${detailIn ? " is-in" : ""}`}
      aria-label={ko ? "유형별 학습" : "Навчання за типами"}
    >
      <header className="u328-hd">
        <div className="u328-hd-tx">
          <h3 className="u328-k">{ko ? "유형별 학습" : "Навчання за типами"}</h3>
          <small className="u328-sub">
            {ko ? `${finished}/${groups.length} 유형 완료` : `Пройдено ${finished}/${groups.length}`}
          </small>
        </div>

        <button
          type="button"
          className="u328-my-peep-btn"
          data-testid="my-student-peep-btn"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((v) => !v)}
        >
          <span className="u328-my-peep-avatar" style={{ borderColor: myStudent.accent }}>
            <img
              src={peepSvgToDataUri(myStudent.faces.neutral)}
              alt={ko ? myStudent.nameKo : myStudent.nameUk}
            />
          </span>
          <span className="u328-my-peep-text">
            <b>{ko ? myStudent.nameKo : myStudent.nameUk}</b>
            <small>{ko ? "내 캐릭터 바꾸기" : "Змінити героя"}</small>
          </span>
        </button>
      </header>

      {pickerOpen && (
        <div className="u328-peep-picker" role="region" aria-label={ko ? "내 캐릭터 선택" : "Вибір героя"}>
          <div className="u328-peep-picker-title">
            {ko ? "함께 문제를 풀 내 캐릭터를 골라보세요" : "Обери свого героя для діалогу"}
          </div>
          <div className="u328-peep-picker-grid">
            {OPEN_PEEP_STUDENTS.map((candidate) => {
              const selected = candidate.id === myStudent.id;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  className={`u328-peep-option${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setMyStudent(saveStudentPeep(candidate.id));
                    setPickerOpen(false);
                  }}
                >
                  <img
                    src={peepSvgToDataUri(candidate.faces.neutral)}
                    alt={ko ? candidate.nameKo : candidate.nameUk}
                  />
                  <span>{ko ? candidate.nameKo : candidate.nameUk}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="u328-ls">
        {groups.map((group, index) => {
          const solved = progress[index];
          const done = solved >= group.count;
          const hidden = openIndex === index;
          const tone = index % TONE_COUNT;
          const tutor = groupTutors[index] ?? OPEN_PEEP_TUTORS[index % OPEN_PEEP_TUTORS.length];
          return (
            <button
              key={group.id}
              ref={(el) => { cardRefs.current[index] = el; }}
              type="button"
              data-tone={tone}
              className={`u328-card${hidden ? " hide" : ""}${done ? " is-done" : ""}`}
              aria-expanded={hidden}
              onClick={() => handleOpen(index)}
            >
              <span className="im" aria-hidden="true" />
              <img
                className="u328-peep"
                src={peepSvgToDataUri(tutor.faces[done ? "happy" : "neutral"])}
                alt=""
                aria-hidden="true"
                data-facing="right"
              />
              <span className="u328-card-top" aria-hidden="true">
                <span className="u328-step">{String(index + 1).padStart(2, "0")}</span>
                <span className={`u328-status${done ? " is-done" : ""}`}>
                  {done ? (
                    <svg viewBox="0 0 14 14" aria-hidden="true">
                      <path d="M3 7.2l2.6 2.6L11 4.4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 14 14" aria-hidden="true">
                      <path d="M5.2 3.5L8.8 7 5.2 10.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
              </span>
              <span className="tx">
                <b>{group.title}</b>
                <span>
                  {ko
                    ? `${solved}/${group.count}문제${done ? " 완료" : ""}`
                    : `${solved}/${group.count} задач${done ? " · завершено" : ""}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        ref={dtRef}
        className="u328-dt"
        role="region"
        aria-label={activeGroup?.title ?? (ko ? "유형 상세" : "Деталі типу")}
        aria-hidden={openIndex === null}
        data-tone={activeTone}
      >
        <div ref={heroRef} className="u328-hero" data-tone={activeTone}>
          {openIndex !== null && (
            <div className="u328-hero-stage" aria-hidden="true">
              <img
                className="u328-hero-tutor"
                src={peepSvgToDataUri(
                  (groupTutors[openIndex] ?? OPEN_PEEP_TUTORS[openIndex % OPEN_PEEP_TUTORS.length])
                    .faces[activeDone ? "happy" : "ask"],
                )}
                alt=""
              />
              <div className="u328-hero-bubble">
                {ko
                  ? activeDone
                    ? "모두 끝냈어! 한 번 더 복습해 볼까?"
                    : activeSolved > 0
                      ? "잘하고 있어! 남은 문제도 같이 풀어보자!"
                      : "준비됐지? 같이 풀어보자!"
                  : activeDone
                    ? "Молодець! Повторимо ще раз?"
                    : "Готовий? Розв’яжемо разом!"}
              </div>
              <img
                className="u328-hero-student"
                src={peepSvgToDataUri(myStudent.faces[activeDone ? "happy" : "neutral"])}
                alt=""
              />
            </div>
          )}
        </div>
        <div ref={ttlRef} className="u328-ttl">
          <b>{activeGroup?.title ?? ""}</b>
          <span>
            {activeGroup
              ? ko
                ? `${activeSolved}/${activeTotal}문제${activeDone ? " 완료" : ""}`
                : `${activeSolved}/${activeTotal} задач${activeDone ? " · завершено" : ""}`
              : ""}
          </span>
        </div>
        <div className="u328-body">
          <p>{detailDesc}</p>
          <div className="u328-progress-block">
            <div className="u328-meta">
              <span className="u328-chip">
                {ko
                  ? `유형 ${(openIndex ?? 0) + 1}/${groups.length}`
                  : `Тип ${(openIndex ?? 0) + 1}/${groups.length}`}
              </span>
              <span className="u328-meta-text">
                {ko
                  ? (activeDone ? "완료됨" : `${activeRemaining}문제 남음 · ${activePercent}%`)
                  : (activeDone ? "Завершено" : `Залишилось ${activeRemaining} · ${activePercent}%`)}
              </span>
            </div>
            <div className="u328-track" aria-hidden="true">
              <span className="u328-fill" style={{ width: `${activePercent}%` }} />
            </div>
          </div>
          <button
            className="u328-go"
            type="button"
            disabled={!activeGroup}
            onClick={() => {
              if (!activeGroup) return;
              cancelAnimations(dtRef.current);
              cancelAnimations(heroRef.current);
              cancelAnimations(ttlRef.current);
              setDetailIn(false);
              setOpenIndex(null);
              busyRef.current = false;
              const chosenTutor =
                openIndex !== null ? groupTutors[openIndex]?.id : undefined;
              onStart(activeGroup, chosenTutor);
            }}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 2l7 4-7 4z" fill="currentColor" />
            </svg>
            {startLabel}
          </button>
        </div>
      </div>

      <button
        ref={closeBtnRef}
        className="u328-x"
        type="button"
        aria-label={ko ? "목록으로 돌아가기" : "Повернутися до списку"}
        tabIndex={openIndex !== null ? 0 : -1}
        onClick={handleClose}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </section>
  );
}
