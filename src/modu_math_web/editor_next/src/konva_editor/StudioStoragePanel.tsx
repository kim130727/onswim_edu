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
      {stats.storage_unavailable && <p role="alert">객체 저장소의 사용량을 확인할 수 없습니다.</p>}
      {stats.objects && <>
        <h4>비공개 콘텐츠 저장소</h4>
        {stats.objects.warning && <p role="alert">용량 경고 기준에 도달했습니다. 업로드 한도는 {number.format(stats.objects.limit)}바이트입니다.</p>}
        <dl className="studio-storage-values">
          <div><dt>전체 사용량</dt><dd>{number.format(stats.objects.total)}바이트 · 무료 10GB의 {(stats.objects.total / 1e8).toFixed(2)}%</dd></div>
          <div><dt>원본 / 배포 (바이트)</dt><dd>{number.format(stats.objects.CONTENT)} / {number.format(stats.objects.PUBLISHED)}</dd></div>
          <div><dt>리비전 파일 / 이미지</dt><dd>{stats.objects.revisions}개 / {number.format(stats.objects.images)}바이트</dd></div>
          <div><dt>배포 완료 / 대기</dt><dd>{stats.objects.published}개 / {stats.objects.pending}개</dd></div>
          <div><dt>전체 1회 다운로드 예상</dt><dd>{number.format(stats.objects.download)}바이트</dd></div>
          <div><dt>버전 집계</dt><dd>{new Date(stats.objects.sync * 1000).toLocaleString()}</dd></div>
          <div><dt>무결성 검사</dt><dd>{stats.objects.audit ? <>
            {new Date(stats.objects.audit.ts * 1000).toLocaleString()} · 누락 {stats.objects.audit.CONTENT_missing + stats.objects.audit.PUBLISHED_missing}개 ·
            미참조 후보 {stats.objects.audit.CONTENT_unreferenced_candidates + stats.objects.audit.PUBLISHED_unreferenced_candidates}개 ·
            {stats.objects.audit.CONTENT_corrupt === undefined ? "해시 미검사" :
              `손상 ${stats.objects.audit.CONTENT_corrupt + (stats.objects.audit.PUBLISHED_corrupt ?? 0)}개`}
          </> : "검사 기록 없음"}</dd></div>
          <div><dt>최근 업로드</dt><dd><code style={{overflowWrap:"anywhere"}}>{stats.objects.last || "없음"}</code></dd></div>
          <div><dt>최근 업로드·검증 실패</dt><dd style={{overflowWrap:"anywhere"}}>{stats.objects.failures.join(", ") || "기록 없음"}</dd></div>
        </dl>
      </>}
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
