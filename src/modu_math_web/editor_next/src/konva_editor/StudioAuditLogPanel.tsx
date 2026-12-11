import { useEffect, useState } from "react";
import { loadStudioAuditLogs, type StudioAuditEntry } from "../api/studioApi";

const ACTION_LABELS: Record<string, string> = {
  "revision.commit": "Commit 저장",
  "revision.submit": "승인 요청",
  "revision.approved": "리비전 승인",
  "revision.rejected": "리비전 반려",
  "settings.update": "운영 설정 변경",
  "assignment.grant": "문항 배정",
  "lease.force_release": "편집 잠금 강제 해제",
};

export function StudioAuditLogPanel() {
  const [items, setItems] = useState<StudioAuditEntry[] | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioAuditLogs(offset, actionFilter, controller.signal).then(value => {
      if (!controller.signal.aborted) {
        setItems(value.items);
        setNextOffset(value.next_offset);
      }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(String(reason));
    });
    return () => controller.abort();
  }, [offset, actionFilter, retry]);

  return <section className="editor-review-panel" aria-label="Studio 감사 로그">
    <div className="studio-panel-header">
      <h3>Studio 감사 로그</h3>
      <label>
        <span>작업 필터</span>
        <select
          value={actionFilter}
          onChange={event => { setOffset(0); setActionFilter(event.target.value); }}
        >
          <option value="">전체</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </label>
    </div>
    {!items && !error && <p role="status">감사 로그를 불러오는 중입니다.</p>}
    {error && <>
      <p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(""); setRetry(value => value + 1); }}>다시 확인</button>
    </>}
    {items && items.length === 0 && <p>표시할 감사 로그가 없습니다.</p>}
    {items && items.length > 0 && <div className="studio-table-wrap">
      <table className="studio-admin-table">
        <thead>
          <tr>
            <th>시각</th>
            <th>사용자</th>
            <th>작업</th>
            <th>문항</th>
            <th>리비전</th>
          </tr>
        </thead>
        <tbody>
          {items.map(entry => (
            <tr key={entry.id}>
              <td>{new Date(entry.created_at).toLocaleString("ko-KR")}</td>
              <td>{entry.actor ?? "-"}</td>
              <td>{ACTION_LABELS[entry.action] ?? entry.action}</td>
              <td>{entry.editor_id || "-"}</td>
              <td>{entry.revision ? `#${entry.revision}` : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>}
    {(offset > 0 || nextOffset !== null) && <div className="studio-settings-actions">
      <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>이전</button>
      <button type="button" disabled={nextOffset === null} onClick={() => nextOffset !== null && setOffset(nextOffset)}>다음</button>
    </div>}
  </section>;
}
