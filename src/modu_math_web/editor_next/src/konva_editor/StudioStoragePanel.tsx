import { useEffect, useState } from "react";
import { loadStudioStats, type StudioStats } from "../api/studioApi";

const number = new Intl.NumberFormat("ko-KR");

export function StudioStoragePanel() {
  const [stats, setStats] = useState<StudioStats | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioStats(controller.signal).then(value => {
      if (!controller.signal.aborted) setStats(value);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(String(reason));
    });
    return () => controller.abort();
  }, [retry]);

  return <section className="editor-review-panel" aria-label="Studio 저장 현황">
    <h3>Studio 저장 현황</h3>
    {!stats && !error && <p role="status">저장 현황을 확인하는 중입니다.</p>}
    {error && <>
      <p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(""); setRetry(value => value + 1); }}>다시 확인</button>
    </>}
    {stats && <>
      {stats.storage_warning && (
        <p role="alert" className="studio-storage-warning">
          ⚠ 경고: 저장 용량이 설정된 경고 기준({number.format(stats.db_warning_threshold_mb ?? 500)}MB)을 초과했습니다.
        </p>
      )}
      <dl className="studio-storage-values">
        <div><dt>문항</dt><dd>{number.format(stats.problems)}</dd></div>
        <div><dt>초안</dt><dd>{number.format(stats.drafts)}</dd></div>
        <div><dt>검토 대기</dt><dd>{number.format(stats.submitted)}</dd></div>
        <div><dt>승인 기록</dt><dd>{number.format(stats.approvals)}</dd></div>
        <div><dt>반려 기록</dt><dd>{number.format(stats.rejected)}</dd></div>
        <div><dt>리비전</dt><dd>{number.format(stats.revisions)}개 · 변경분 {number.format(stats.deltas)}개</dd></div>
        <div><dt>리비전 데이터</dt><dd>{number.format(stats.revision_bytes)}바이트</dd></div>
        <div><dt>승인 스냅샷</dt><dd>{number.format(stats.approved_bytes)}바이트</dd></div>
        {stats.db_warning_threshold_mb !== undefined && (
          <div><dt>용량 경고 기준</dt><dd>{number.format(stats.db_warning_threshold_mb)}MB</dd></div>
        )}
      </dl>
    </>}
  </section>;
}
