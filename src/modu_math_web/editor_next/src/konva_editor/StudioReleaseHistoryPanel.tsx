import { useState } from "react";
import { loadStudioReleaseHistory, type StudioReleaseRecord } from "../api/studioApi";

const timestamp = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short",
});

function time(value: string | null) {
  return value ? <time dateTime={value}>{timestamp.format(new Date(value))}</time> : "확인 전";
}

export function StudioReleaseHistoryPanel() {
  const [items, setItems] = useState<StudioReleaseRecord[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(offset = 0) {
    setBusy(true);
    setError("");
    try {
      const page = await loadStudioReleaseHistory(offset);
      setItems(previous => offset ? [...(previous ?? []), ...page.items] : page.items);
      setNext(page.next_offset);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <section className="editor-review-panel" aria-label="Studio 릴리스 기록">
    <details onToggle={event => {
      if (event.currentTarget.open && !items && !busy) void load();
    }}>
      <summary>Studio 릴리스 기록</summary>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">릴리스 기록을 확인하는 중입니다.</p>}
      <button type="button" disabled={busy} onClick={() => void load()}>릴리스 새로고침</button>
      {items?.length === 0 && <p>이 환경에 기록된 전체 승인 릴리스가 없습니다.</p>}
      {items?.map(item => <article className="editor-review-record" key={item.build_id}>
        <strong>{item.build_id}</strong>
        <p>승인 문항 {item.problem_count}개 · 검토앱 문항 {item.review_problem_count}개</p>
        {item.restores_build_id && <p>복원 기준 {item.restores_build_id}</p>}
        <dl className="studio-storage-values">
          <div><dt>릴리스 준비</dt><dd>{time(item.prepared_at)}</dd></div>
          <div><dt>웹 빌드 준비</dt><dd>{time(item.web_prepared_at)}</dd></div>
          <div><dt>학생 DB 반영</dt><dd>{time(item.student_applied_at)}</dd></div>
          <div><dt>학생앱 릴리스 확인</dt><dd>{time(item.student_web_verified_at)}</dd></div>
          <div><dt>검토앱 등록</dt><dd>{time(item.review_registered_at)}</dd></div>
        </dl>
        {item.student_web_url && <p style={{ overflowWrap: "anywhere" }}>{item.student_web_url}</p>}
        <details>
          <summary>파일 검증 버전</summary>
          <code style={{ overflowWrap: "anywhere" }}>{item.manifest_version}</code>
        </details>
      </article>)}
      {next !== null && <button type="button" disabled={busy} onClick={() => void load(next)}>이전 릴리스 보기</button>}
    </details>
  </section>;
}
