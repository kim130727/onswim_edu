import { useCallback, useEffect, useMemo, useState } from "react";
import { useUi } from "../editorLanguage";
import "./mcp-metrics.css";
import { ContractAudit } from "./ContractAudit";

type Check = "ok" | "warn" | "bad" | "unknown";
type MetricKey = "tool_calls" | "ai_steps" | "compactions" | "source_reads" | "elapsed_sec";

type Target = {
  key: MetricKey;
  label: string;
  min: number;
  max: number;
  unit: string;
  latest: number | null;
  latest_status: Check;
  median: number | null;
  median_status: Check;
};

type Run = {
  id: string;
  problem_id: string;
  mode?: string;
  status: "completed" | "running" | "stopped";
  started_at: string;
  ended_at: string | null;
  elapsed_sec: number;
  mcp_calls: number;
  mcp_errors: number;
  mcp_tools: [string, number][];
  auto_score: number | null;
  version: string | null;
  editor_id?: string | null;
  editor_url?: string;
  last_error: string | null;
  tool_calls: number | null;
  ai_steps: number | null;
  compactions: number | null;
  source_reads: number | null;
  checks: Record<MetricKey, Check>;
  agent: null | {
    client: string;
    session_file: string;
    window_start: string;
    tool_breakdown: [string, number][];
  };
};

type Summary = {
  ok: boolean;
  generated_at: string;
  sources: {
    mcp_log: string;
    mcp_log_found: boolean;
    mcp_events: number;
    agent_roots: { client: string; path: string; found: boolean }[];
    agent_sessions: number;
  };
  targets: Target[];
  totals: { runs: number; completed: number; running: number; stopped: number; target_met: number };
  runs: Run[];
};

const METRICS: MetricKey[] = ["tool_calls", "ai_steps", "compactions", "source_reads", "elapsed_sec"];
const REFRESH_MS = 10_000;

function formatDuration(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes}분 ${rest}초` : `${minutes}분`;
}

function formatValue(key: MetricKey, value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return key === "elapsed_sec" ? formatDuration(value) : `${value}회`;
}

function formatTarget(target: Target) {
  if (target.key === "elapsed_sec") return `${target.min / 60}~${target.max / 60}분`;
  return target.min === target.max ? `${target.max}회` : `${target.min}~${target.max}회`;
}

function formatTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const CHECK_LABEL: Record<Check, string> = { ok: "목표 달성", warn: "주의", bad: "초과", unknown: "수집 안 됨" };
const STATUS_LABEL: Record<Run["status"], string> = { completed: "완료", running: "진행 중", stopped: "중단" };

function CheckBadge({ check }: { check: Check }) {
  const ui = useUi();
  return <span className={`mcp-metrics-badge is-${check}`}>{ui(CHECK_LABEL[check])}</span>;
}

export function McpMetricsWorkspace({ onClose, onOpenProblem }: {
  onClose: () => void;
  onOpenProblem?: (editorId: string) => void;
}) {
  const ui = useUi();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/editor/mcp-metrics/", { credentials: "same-origin", cache: "no-store" });
      const body = await response.json() as Summary & { error?: string };
      if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`);
      setData(body);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, load]);

  const selected = useMemo(
    () => data?.runs.find(run => run.id === selectedId) ?? data?.runs[0] ?? null,
    [data, selectedId],
  );

  const agentConnected = Boolean(data?.sources.agent_sessions);

  return (
    <section className="review-admin-workspace mcp-metrics-workspace" aria-label={ui("MCP 현황판")}>
      <header className="review-admin-header">
        <div>
          <h2>{ui("MCP 현황판")}</h2>
          <p>{ui("오프라인 문항 작성의 도구 호출, AI 응답 단계, 압축, 원본 읽기, 소요 시간을 목표와 비교합니다.")}</p>
        </div>
        <div className="mcp-metrics-actions">
          <label className="mcp-metrics-auto">
            <input type="checkbox" checked={autoRefresh} onChange={event => setAutoRefresh(event.target.checked)} />
            {ui("10초마다 새로고침")}
          </label>
          <button type="button" onClick={() => void load()} disabled={loading}>
            {loading ? ui("불러오는 중…") : ui("새로고침")}
          </button>
          <button type="button" className="review-admin-back-btn" onClick={onClose}>{ui("편집으로 돌아가기")}</button>
        </div>
      </header>

      <div className="mcp-metrics-body">
        <ContractAudit onOpenProblem={onOpenProblem} />
        {error && <p className="mcp-metrics-alert is-bad" role="alert">{ui("현황을 불러오지 못했습니다.")} {error}</p>}

        {data && (
          <>
            <div className="mcp-metrics-sources" role="status">
              <span className={data.sources.mcp_log_found ? "is-ok" : "is-warn"}>
                {ui("MCP 기록")} · {data.sources.mcp_log_found ? `${data.sources.mcp_events}${ui("건")}` : ui("아직 없음")}
              </span>
              <span className={agentConnected ? "is-ok" : "is-warn"}>
                {ui("에이전트 세션")} · {agentConnected ? `${data.sources.agent_sessions}${ui("개 연결")}` : ui("연결된 세션 없음")}
              </span>
              <span>{ui("갱신")} {formatTime(data.generated_at)}</span>
            </div>

            {!data.sources.mcp_log_found && (
              <p className="mcp-metrics-alert is-warn">
                {ui("MCP 서버를 다시 시작한 뒤 문항을 작성하면 기록이 쌓입니다.")} <code>{data.sources.mcp_log}</code>
              </p>
            )}

            <div className="mcp-metrics-kpis">
              <div><strong>{data.totals.runs}</strong><span>{ui("작성 시도")}</span></div>
              <div><strong>{data.totals.completed}</strong><span>{ui("완료")}</span></div>
              <div><strong>{data.totals.running}</strong><span>{ui("진행 중")}</span></div>
              <div><strong>{data.totals.stopped}</strong><span>{ui("중단")}</span></div>
              <div><strong>{data.totals.target_met}/{data.totals.completed}</strong><span>{ui("목표 달성 문항")}</span></div>
            </div>

            <section className="mcp-metrics-card" aria-labelledby="mcp-metrics-targets">
              <h3 id="mcp-metrics-targets">{ui("개선 목표")}</h3>
              <div className="mcp-metrics-table-wrap">
                <table className="mcp-metrics-table">
                  <thead>
                    <tr>
                      <th scope="col">{ui("항목")}</th>
                      <th scope="col" className="num">{ui("최근 문항")}</th>
                      <th scope="col" className="num">{ui("완료 중앙값")}</th>
                      <th scope="col" className="num">{ui("개선 목표")}</th>
                      <th scope="col">{ui("상태")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.targets.map(target => (
                      <tr key={target.key}>
                        <th scope="row">{ui(target.label)}</th>
                        <td className="num">
                          {formatValue(target.key, target.latest)}
                          {target.key === "elapsed_sec" && data.runs[0]?.status === "running" && (
                            <small> {ui("진행 중")}</small>
                          )}
                        </td>
                        <td className="num">{formatValue(target.key, target.median)}</td>
                        <td className="num">{formatTarget(target)}</td>
                        <td><CheckBadge check={target.latest_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!agentConnected && (
                <p className="mcp-metrics-note">
                  {ui("도구 호출·AI 응답 단계·압축은 에이전트 세션 기록(OpenCode, Codex, Antigravity)과 연결될 때 표시됩니다.")}
                </p>
              )}
            </section>

            <div className="mcp-metrics-grid">
              <section className="mcp-metrics-card" aria-labelledby="mcp-metrics-runs">
                <h3 id="mcp-metrics-runs">{ui("문항별 실측")}</h3>
                {data.runs.length === 0 ? (
                  <p className="mcp-metrics-note">{ui("기록된 작성 시도가 없습니다.")}</p>
                ) : (
                  <div className="mcp-metrics-table-wrap">
                    <table className="mcp-metrics-table is-runs">
                      <thead>
                        <tr>
                          <th scope="col">{ui("문항")}</th>
                          <th scope="col">{ui("상태")}</th>
                          {METRICS.map(key => (
                            <th scope="col" className="num" key={key}>
                              {ui(data.targets.find(t => t.key === key)?.label ?? key)}
                            </th>
                          ))}
                          <th scope="col" className="num">{ui("점수")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.runs.map(run => (
                          <tr
                            key={run.id}
                            className={run.id === selected?.id ? "is-selected" : undefined}
                            aria-selected={run.id === selected?.id}
                            tabIndex={0}
                            onClick={() => setSelectedId(run.id)}
                            onKeyDown={event => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setSelectedId(run.id);
                              }
                            }}
                          >
                            <th scope="row">
                              <span className="mcp-metrics-pid">{run.problem_id}</span>
                              <small>{formatTime(run.started_at)}</small>
                            </th>
                            <td><span className={`mcp-metrics-status is-${run.status}`}>{ui(STATUS_LABEL[run.status])}</span></td>
                            {METRICS.map(key => (
                              <td className={`num is-${run.checks[key]}`} key={key}>{formatValue(key, run[key])}</td>
                            ))}
                            <td className="num">{run.auto_score ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {selected && (
                <aside className="mcp-metrics-card mcp-metrics-detail" aria-labelledby="mcp-metrics-detail">
                  <h3 id="mcp-metrics-detail">{selected.problem_id}</h3>
                  <dl>
                    <dt>{ui("상태")}</dt><dd>{ui(STATUS_LABEL[selected.status])}</dd>
                    <dt>{ui("시작")}</dt><dd>{formatTime(selected.started_at)}</dd>
                    <dt>{ui("소요")}</dt><dd>{formatDuration(selected.elapsed_sec)}</dd>
                    <dt>{ui("MCP 호출")}</dt><dd>{selected.mcp_calls}{ui("회")} · {ui("오류")} {selected.mcp_errors}{ui("회")}</dd>
                    <dt>{ui("에이전트")}</dt><dd>{selected.agent ? `${selected.agent.client} · ${selected.agent.session_file}` : ui("연결 안 됨")}</dd>
                  </dl>
                  {selected.last_error && (
                    <p className="mcp-metrics-alert is-warn"><strong>{ui("마지막 오류")}</strong> {selected.last_error}</p>
                  )}
                  <h4>{ui("MCP 도구")}</h4>
                  <ul className="mcp-metrics-bars">
                    {selected.mcp_tools.map(([name, count]) => (
                      <li key={name}><span>{name}</span><b>{count}</b></li>
                    ))}
                  </ul>
                  {selected.agent && (
                    <>
                      <h4>{ui("에이전트 도구 호출 상위")}</h4>
                      <ul className="mcp-metrics-bars">
                        {selected.agent.tool_breakdown.map(([name, count]) => {
                          const max = selected.agent?.tool_breakdown[0]?.[1] || 1;
                          return (
                            <li key={name} style={{ ["--mcp-bar" as string]: `${Math.round((count / max) * 100)}%` }}>
                              <span>{name}</span><b>{count}</b>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                  {selected.editor_url && (
                    onOpenProblem ? (
                      <button
                        type="button"
                        className="mcp-metrics-open"
                        onClick={() => onOpenProblem(
                          selected.editor_id
                            ?? (selected.version
                              ? `drafts/offline/${selected.problem_id}/${selected.version}`
                              : `drafts/offline/${selected.problem_id}`),
                        )}
                      >
                        {ui("에디터에서 열기")}
                      </button>
                    ) : (
                      <a className="mcp-metrics-open" href={selected.editor_url}>{ui("에디터에서 열기")}</a>
                    )
                  )}
                </aside>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
