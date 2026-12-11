import { useEffect, useState } from "react";
import { loadStudioEditors, type StudioEditorActivity } from "../api/studioApi";

const number = new Intl.NumberFormat("ko-KR");

export function StudioEditorActivityPanel() {
  const [data, setData] = useState<{ total_editors: number; items: StudioEditorActivity[] } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioEditors(controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(String(reason));
    });
    return () => controller.abort();
  }, [retry]);

  return <section className="editor-review-panel" aria-label="Studio 편집자 현황">
    <h3>Studio 편집자 현황 {data ? `(${number.format(data.total_editors)}명)` : ""}</h3>
    {!data && !error && <p role="status">편집자 활동 현황을 확인하는 중입니다.</p>}
    {error && <>
      <p role="alert">{error}</p>
      <button type="button" onClick={() => { setError(""); setRetry(value => value + 1); }}>다시 확인</button>
    </>}
    {data && data.items.length === 0 && <p>아직 배정되거나 활동한 편집자가 없습니다.</p>}
    {data && data.items.length > 0 && <div className="studio-table-wrap">
      <table className="studio-admin-table">
        <thead>
          <tr>
            <th>편집자</th>
            <th>배정 문항</th>
            <th>범위 배정</th>
            <th>초안</th>
            <th>Commit</th>
            <th>검토 대기</th>
            <th>승인</th>
            <th>반려</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map(item => (
            <tr key={item.author}>
              <td>{item.username}</td>
              <td>{number.format(item.assigned_problems)}</td>
              <td>{number.format(item.assigned_scopes)}</td>
              <td>{number.format(item.drafts)}</td>
              <td>{number.format(item.commits)}</td>
              <td>{number.format(item.submitted)}</td>
              <td>{number.format(item.approved)}</td>
              <td>{number.format(item.rejected)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>}
  </section>;
}
