import { useState } from "react";
import { useUi } from "../editorLanguage";

const labels = { PASS: "통과", FAIL: "위반", NOT_CHECKED: "미검사", ERROR: "검사 오류" };
type Status = keyof typeof labels;
type Issue = { path: string; editor_id: string | null; status: Status; rule: string; message: string };
type Report = { counts: Partial<Record<Status, number>>; rules: Record<string, number>; issues: Issue[]; quality?: boolean };

export function ContractAudit({ onOpenProblem }: { onOpenProblem?: (id: string) => void }) {
  const ui = useUi();
  const [report, setReport] = useState<Report | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [rule, setRule] = useState("");
  const [status, setStatus] = useState("");
  const [limit, setLimit] = useState(30);
  const [time, setTime] = useState("");
  const [quality, setQuality] = useState(false);

  async function run() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/editor/mcp-metrics/?view=contracts" + (quality ? "&quality=1" : ""), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.ok || !Array.isArray(data.issues)) throw new Error(data.error || ui("검사 결과를 확인할 수 없습니다."));
      setReport(data);
      setTime(new Date().toLocaleString());
      setRule("");
      setStatus("");
      setLimit(30);
    } catch (err) {
      setError(String(err));
    } finally {
      setPending(false);
    }
  }

  const rows = report?.issues.filter(i => (!rule || rule === i.rule) && (!status || status === i.status)) ?? [];
  return <section className="mcp-metrics-card mcp-contracts" aria-busy={pending}>
    <div className="mcp-metrics-actions">
      <h3>{ui("문항 계약 검사")}</h3>
      <label className="mcp-metrics-auto">
        <input type="checkbox" checked={quality} disabled={pending} onChange={e => setQuality(e.target.checked)} />
        {ui("원본 비교와 품질 검사 포함")}
      </label>
      <button type="button" onClick={run} disabled={pending}>
        {ui(pending ? "검사 중…" : error ? "다시 시도" : report ? "다시 검사" : "저장된 문항 검사")}
      </button>
    </div>
    <p className="mcp-metrics-note">{ui("로컬 문항의 저작 입력과 저장된 JSON을 검사합니다. 원본은 변경하지 않습니다.")}</p>
    {error && <p role="alert" className="mcp-metrics-alert is-bad">{ui("검사에 실패했습니다.")} {error}</p>}
    {report && <>
      <p className="mcp-metrics-note">{ui("마지막 검사")} · {time} · {ui(report.quality ? "원본 비교 포함" : "계약만 검사")}</p>
      <div role="status" className="mcp-metrics-sources">
        {!Object.keys(report.counts).length ? ui("검사할 문항이 없습니다.") :
          (Object.keys(labels) as Status[]).map(key => <span key={key} className={key === "PASS" ? "is-ok" : report.counts[key] ? "is-warn" : ""}>
            {ui(labels[key])} {report.counts[key] ?? 0}{ui("문항")}
          </span>)}
      </div>
      {report.issues.length > 0 && <>
        <div className="mcp-metrics-actions">
          <select aria-label={ui("검사 상태")} value={status} onChange={e => { setStatus(e.target.value); setLimit(30); }}>
            <option value="">{ui("전체 상태")}</option>
            {(["FAIL", "ERROR", "NOT_CHECKED"] as Status[]).map(key => <option key={key} value={key}>{ui(labels[key])}</option>)}
          </select>
          <select aria-label={ui("계약 필터")} value={rule} onChange={e => { setRule(e.target.value); setLimit(30); }}>
            <option value="">{ui("전체 계약")}</option>
            {Object.entries(report.rules).map(([key, count]) => <option key={key} value={key}>{key} ({count})</option>)}
          </select>
          <span>{rows.length}{ui("건")}</span>
        </div>
        {!rows.length ? <p>{ui("조건에 맞는 항목이 없습니다.")}</p> :
          <div className="mcp-metrics-table-wrap" tabIndex={0}>
            <table className="mcp-metrics-table" aria-label={ui("계약 검사 상세")}>
              <thead><tr>{["문항", "상태", "계약", "사유"].map(key => <th scope="col" key={key}>{ui(key)}</th>)}</tr></thead>
              <tbody>{rows.slice(0, limit).map(i => <tr key={i.path + i.rule}>
                <td title={i.path}>{onOpenProblem && i.editor_id ?
                  <button type="button" onClick={() => onOpenProblem(i.editor_id!)}>{i.path.split("/")[2] && i.path.startsWith("drafts/offline/") ? i.path.split("/")[2] : i.path.split("/").at(-1)}</button>
                  : i.path}</td>
                <td className={i.status === "NOT_CHECKED" ? "is-warn" : "is-bad"}>{ui(labels[i.status])}</td>
                <td>{i.rule}</td><td>{i.message}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        {limit < rows.length && <button type="button" onClick={() => setLimit(limit + 30)}>{ui("더 보기")}</button>}
      </>}
    </>}
  </section>;
}
