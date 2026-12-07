import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { EditorRequestError } from "../api/editorApi";
import {
  loadReviewerEntries, loadReviewerReport, saveReviewerAvatar, verdictLabels,
  type ReviewAdminData, type ReviewCounts, type ReviewerEntry, type ReviewerReport, type ReviewVerdict,
} from "../api/reviewApi";
import { koreaToday, monthNames, ReviewerHeatmap } from "./ReviewerHeatmap";
import "./ReviewerReportDialog.css";

type Reviewer = ReviewAdminData["reviewers"][number];
const verdicts = ["pass", "improve", "fail"] as const;
const emptyCounts = (): ReviewCounts => ({ pass: 0, improve: 0, fail: 0 });
const total = (counts: ReviewCounts) => counts.pass + counts.improve + counts.fail;
const breakdownText = (counts: ReviewCounts) => verdicts.map((key) => `${verdictLabels[key]} ${counts[key]}건`).join(" · ");
const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });
const numberFormat = new Intl.NumberFormat("ko-KR");

export function ReviewerAvatar({ reviewer }: { reviewer: Reviewer }) {
  return <span className="reviewer-avatar" aria-hidden="true">
    {reviewer.avatar_data
      ? <img src={reviewer.avatar_data} alt="" />
      : Array.from(reviewer.display_name.trim()).slice(0, 2).join("") || "검"}
  </span>;
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message.replace(/^HTTP \d+: /, "") : "잠시 후 다시 시도해 주세요.";
}

async function avatarThumbnail(file: File) {
  if (file.size > 12 * 1024 * 1024) throw new Error("12MB 이하의 사진을 선택해 주세요.");
  const image = await createImageBitmap(file).catch(() => { throw new Error("열 수 있는 이미지 파일을 선택해 주세요."); });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("사진을 처리하지 못했습니다.");
    const crop = Math.min(image.width, image.height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    image.close();
  }
}

export function ReviewerReportDialog({ reviewer, onClose, onAvatar, onUnauthorized }: {
  reviewer: Reviewer;
  onClose: () => void;
  onAvatar: (avatarData: string | null) => void;
  onUnauthorized: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [year, setYear] = useState(() => Number(koreaToday().slice(0, 4)));
  const [years, setYears] = useState<number[]>([]);
  const [report, setReport] = useState<ReviewerReport>();
  const [entries, setEntries] = useState<ReviewerEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [reportError, setReportError] = useState("");
  const [entriesError, setEntriesError] = useState("");
  const [avatarStatus, setAvatarStatus] = useState("");
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [reportRetry, setReportRetry] = useState(0);
  const [entriesRetry, setEntriesRetry] = useState(0);
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [verdict, setVerdict] = useState("");
  const [offset, setOffset] = useState(0);
  const [breakdown, setBreakdown] = useState<"problem_types" | "categories">("problem_types");

  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      closeButton.current?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setReport(undefined);
    setReportError("");
    void loadReviewerReport(reviewer.id, year, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setReport(data);
      setYears([...new Set([data.current_year, ...data.years])].sort((a, b) => b - a));
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setReportError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [reviewer.id, year, reportRetry, onUnauthorized]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ view: "entries", year: String(year), offset: String(offset) });
    if (day) query.set("day", day);
    else if (month) query.set("month", month);
    if (verdict) query.set("verdict", verdict);
    setLoadingEntries(true);
    setEntriesError("");
    void loadReviewerEntries(reviewer.id, query, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setEntries((previous) => offset === 0 ? data.entries : [...previous, ...data.entries]);
      setHasMore(data.has_more);
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setEntriesError(errorMessage(reason));
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingEntries(false);
    });
    return () => controller.abort();
  }, [reviewer.id, year, day, month, verdict, offset, entriesRetry, onUnauthorized]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  function resetEntries() {
    setEntries([]);
    setHasMore(false);
    setOffset(0);
  }

  function selectMonth(value: string) {
    if (!day && month === value) return;
    resetEntries();
    setDay("");
    setMonth(value);
  }

  async function changeAvatar(file: File | null) {
    setSavingAvatar(true);
    setAvatarStatus("");
    try {
      const result = await saveReviewerAvatar(reviewer.id, file ? await avatarThumbnail(file) : null);
      onAvatar(result.avatar_data);
      setAvatarStatus(file ? "프로필 사진을 저장했습니다." : "기본 아바타로 변경했습니다.");
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setAvatarStatus(errorMessage(reason));
    } finally {
      setSavingAvatar(false);
    }
  }

  const counts = emptyCounts();
  const months = monthNames.map(emptyCounts);
  const days = new Map<string, number>();
  let retests = 0;
  let passedRetests = 0;
  for (const entry of report?.days ?? []) {
    if (!verdicts.includes(entry.verdict)) continue;
    counts[entry.verdict] += entry.count;
    months[Number(entry.day.slice(5, 7)) - 1][entry.verdict] += entry.count;
    days.set(entry.day, (days.get(entry.day) ?? 0) + entry.count);
    retests += entry.retests;
    if (entry.verdict === "pass") passedRetests += entry.retests;
  }
  const maxMonth = Math.max(1, ...months.map(total));
  const groups = Object.entries(report?.[breakdown] ?? {})
    .filter(([, values]) => total(values) > 0)
    .sort(([left, a], [right, b]) => total(b) - total(a) || left.localeCompare(right, "ko"));
  const periodLabel = day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일` : month ? `${month}월` : `${year}년 전체`;
  const currentMonth = Number(koreaToday().slice(5, 7));

  return <dialog ref={dialog} className="reviewer-report-dialog" aria-labelledby="reviewer-report-title"
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="reviewer-report">
      <header className="reviewer-report-header">
        <div className="reviewer-report-person">
          <ReviewerAvatar reviewer={reviewer} />
          <div>
            <h2 id="reviewer-report-title">{reviewer.display_name} <span>활동 리포트</span></h2>
            <p>{reviewer.active ? "활성 검토자" : "비활성 검토자"}{reviewer.can_review_all ? " · 전체 문항 권한" : ""}</p>
          </div>
        </div>
        <div className="reviewer-report-actions">
          <details className="reviewer-photo">
            <summary>프로필 사진</summary>
            <div>
              <label>사진 선택<input type="file" accept="image/png,image/jpeg,image/webp" disabled={savingAvatar}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void changeAvatar(file);
                }} /></label>
              {reviewer.avatar_data && <button type="button" disabled={savingAvatar} onClick={() => void changeAvatar(null)}>사진 삭제</button>}
              <p role="status">{savingAvatar ? "사진 저장 중…" : avatarStatus}</p>
            </div>
          </details>
          <button ref={closeButton} className="reviewer-close" type="button" aria-label="활동 리포트 닫기" onClick={close}>×</button>
        </div>
      </header>

      <div className="reviewer-report-body">
        <div className="reviewer-report-heading">
          <h3>연간 기여</h3>
          <label><span className="reviewer-visually-hidden">조회 연도</span><select value={year} onChange={(event) => {
            resetEntries();
            setDay("");
            setMonth("");
            setYear(Number(event.target.value));
          }}>
            {(years.length ? years : [year]).map((value) => <option key={value} value={value}>{value}년</option>)}
          </select></label>
        </div>
        {reportError && <p role="alert">{reportError} <button type="button" onClick={() => setReportRetry((value) => value + 1)}>다시 시도</button></p>}
        {!report && !reportError && <p role="status">연간 활동을 불러오는 중…</p>}
        {report && <>
          <dl className="reviewer-stats">
            {[
              ["제출한 검토", total(counts)], ["활동한 날", days.size], ["개선 필요 · 불량", counts.improve + counts.fail],
              ["재검토 합격", passedRetests],
            ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{numberFormat.format(Number(value))}</dd></div>)}
          </dl>
          <section className="reviewer-report-card" aria-labelledby="reviewer-calendar-title">
            <div className="reviewer-report-heading">
              <h3 id="reviewer-calendar-title">활동 달력</h3><small>한국 시간 · 제출 기준</small>
            </div>
            <ReviewerHeatmap year={year} days={days} selected={day} onSelect={(value) => {
              if (day === value) return;
              resetEntries();
              setDay(value);
              setMonth("");
            }} />
          </section>
          <div className="reviewer-report-columns">
            <section className="reviewer-report-card" aria-labelledby="reviewer-month-title">
              <div className="reviewer-report-heading"><h3 id="reviewer-month-title">월별 판정</h3></div>
              <div className="reviewer-verdict-legend">
                {verdicts.map((key) => <span key={key} data-verdict={key}><i />{verdictLabels[key]} {counts[key]}</span>)}
              </div>
              <div className="reviewer-months">
                {months.map((values, index) => <button key={index} type="button"
                  disabled={year === report.current_year && index >= currentMonth}
                  aria-pressed={!day && month === String(index + 1)}
                  aria-label={`${monthNames[index]} 총 ${total(values)}건, ${breakdownText(values)}`}
                  title={breakdownText(values)} onClick={() => selectMonth(String(index + 1))}>
                  <span className="reviewer-month-n" aria-hidden="true">{total(values) || "–"}</span>
                  <span className="reviewer-month-track" aria-hidden="true">
                    {verdicts.map((key) => <i key={key} data-verdict={key} style={{ height: `${values[key] / maxMonth * 100}%` }} />)}
                  </span>
                  <span className="reviewer-month-name" aria-hidden="true">{monthNames[index]}</span>
                </button>)}
              </div>
            </section>
            <section className="reviewer-report-card" aria-labelledby="reviewer-types-title">
              <div className="reviewer-report-heading"><h3 id="reviewer-types-title">문항 분포</h3>
                <label><span className="reviewer-visually-hidden">문항 분포 기준</span><select value={breakdown}
                  onChange={(event) => setBreakdown(event.target.value as typeof breakdown)}>
                  <option value="problem_types">문제 유형</option><option value="categories">단원</option>
                </select></label>
              </div>
              {groups.length ? <div className="reviewer-breakdown">
                {groups.map(([label, values]) => <div key={label}>
                  <div><strong>{label || "미분류"}</strong><b>{total(values)}건</b></div>
                  <div className="reviewer-breakdown-track" aria-hidden="true">
                    {verdicts.map((key) => <i key={key} data-verdict={key}
                      style={{ "--share": values[key] / total(groups[0][1]) } as CSSProperties} />)}
                  </div>
                  <small>{breakdownText(values)}</small>
                </div>)}
              </div> : <p className="reviewer-muted">집계할 문항이 없습니다.</p>}
            </section>
          </div>
        </>}

        <section className="reviewer-report-card" aria-labelledby="reviewer-entries-title">
          <div className="reviewer-report-heading">
            <div><h3 id="reviewer-entries-title">상세 검토 기록 <span>{periodLabel}</span></h3>
              {report && <small>{year}년 재검토 {retests}건</small>}</div>
            <div className="reviewer-report-filters">
              <label><span className="reviewer-visually-hidden">월별 조회</span><select value={day ? "" : month} onChange={(event) => selectMonth(event.target.value)}>
                <option value="">전체 월</option>
                {monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
              </select></label>
              {day && <button type="button" onClick={() => selectMonth("")}>날짜 필터 해제</button>}
              <label><span className="reviewer-visually-hidden">판정 조회</span><select value={verdict} onChange={(event) => {
                resetEntries();
                setVerdict(event.target.value);
              }}>
                <option value="">전체 판정</option>
                {verdicts.map((key) => <option key={key} value={key}>{verdictLabels[key]}</option>)}
              </select></label>
            </div>
          </div>
          {entriesError && <p role="alert">{entriesError} <button type="button" onClick={() => setEntriesRetry((value) => value + 1)}>다시 시도</button></p>}
          {!entries.length && !loadingEntries && !entriesError && <p className="reviewer-muted">이 조건에 해당하는 제출 기록이 없습니다.</p>}
          {entries.length > 0 && <ol className="reviewer-timeline">{entries.map((entry) => <ReviewTimelineEntry key={entry.id} entry={entry} />)}</ol>}
          {loadingEntries && <p role="status">검토 기록을 불러오는 중…</p>}
          {hasMore && !entriesError && <button type="button" disabled={loadingEntries} onClick={() => setOffset(entries.length)}>이전 기록 더 보기</button>}
        </section>
      </div>
    </div>
  </dialog>;
}

function ReviewTimelineEntry({ entry }: { entry: ReviewerEntry }) {
  const stamp = dateFormat.format(new Date(entry.submitted_at));
  const metadata = [entry.language.toUpperCase(), entry.grade && `${entry.grade}학년`, entry.category, entry.problem_type].filter(Boolean);
  return <li>
    <article>
      <header>
        <div><time dateTime={entry.submitted_at}>{stamp}</time><h4>{entry.title || entry.problem_key}</h4></div>
        <div className="reviewer-entry-badges">
          {entry.original_review_id && <span>재검토</span>}
          <span data-verdict={entry.verdict}>{verdictLabels[entry.verdict] ?? "미분류"}</span>
        </div>
      </header>
      <p className="reviewer-entry-meta">{metadata.join(" · ")} · {entry.problem_key}</p>
      {entry.original_verdict && <p className="reviewer-entry-meta">이전 판정 {verdictLabels[entry.original_verdict]} → {verdictLabels[entry.verdict]}</p>}
      {entry.note && <div className="reviewer-note"><strong>검토 메모</strong><p>{entry.note}</p></div>}
      {entry.editor_notes.map((note) => <div className="reviewer-note reviewer-note-editor" key={note.id}>
        <strong>{note.previous ? "재검토 전 수정 메모" : "에디터 수정 메모"}</strong>
        <small>{note.editor_name} · {dateFormat.format(new Date(note.created_at))}</small><p>{note.note}</p>
      </div>)}
      <p className="reviewer-entry-meta">{[entry.batch, entry.tested_build_id].filter(Boolean).join(" · ")}</p>
    </article>
  </li>;
}
