import React, { useMemo, useState } from "react";
import type { StudentLocale } from "@modu/student-renderer";
import { canPerformAction, type AppRole } from "../../authorization/roles";
import { isSupabaseStudentMode } from "../../services/config";
import {
  fetchStudioReviewQueue,
  fetchSupabaseQualityRecords,
  submitStudioDecision,
  type StudioReviewQueueItem,
} from "../../services/adminQualityApi";

export interface QualityCaptureRecord {
  problem_id: string;
  viewport: string;
  status: "captured" | "skipped" | "error" | string;
  elapsed_ms?: number;
  input_sha256?: string;
  snapshot_hash?: string;
  node_count?: number;
  figure_svg_count?: number;
  overlap_count?: number;
  clipped_count?: number;
  overflow_count?: number;
  failed_contracts?: string[];
  repair_strategy?: "none" | "rule" | "hybrid" | "manual_review" | string;
  verified_revision?: string;
  current_revision?: string;
  editor_id?: string;
  studio_revision?: number;
  expected_approved?: number;
}

export interface QualityBatchSummary {
  problem_count: number;
  captured_count: number;
  skipped_count?: number;
  error_count?: number;
  effective_ms_per_capture?: number;
  records: QualityCaptureRecord[];
}

export interface AdminQualityDashboardProps {
  role: AppRole;
  locale: StudentLocale;
  initialSummary?: QualityBatchSummary | null;
  onApprove?: (record: QualityCaptureRecord) => void;
  onExit: () => void;
}

function isFailedRecord(rec: QualityCaptureRecord): boolean {
  if (rec.status === "error") return true;
  if ((rec.overlap_count ?? 0) > 0 || (rec.clipped_count ?? 0) > 0 || (rec.overflow_count ?? 0) > 0) {
    return true;
  }
  return Array.isArray(rec.failed_contracts) && rec.failed_contracts.length > 0;
}

function deriveContracts(rec: QualityCaptureRecord): string[] {
  if (Array.isArray(rec.failed_contracts) && rec.failed_contracts.length > 0) {
    return rec.failed_contracts;
  }
  const list: string[] = [];
  if ((rec.clipped_count ?? 0) > 0) list.push("render.clipped.v1");
  if ((rec.overflow_count ?? 0) > 0) list.push("render.overflow.v1");
  if ((rec.overlap_count ?? 0) > 0) list.push("render.overlap.v1");
  return list;
}

export const AdminQualityDashboard: React.FC<AdminQualityDashboardProps> = ({
  role,
  locale,
  initialSummary = null,
  onApprove,
  onExit,
}) => {
  const [summary, setSummary] = useState<QualityBatchSummary | null>(initialSummary);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [decisionReason, setDecisionReason] = useState("품질 검증 통과 확인");
  const [statusFilter, setStatusFilter] = useState<"all" | "pass" | "fail">("all");
  const [viewportFilter, setViewportFilter] = useState<string>("all");
  const [contractFilter, setContractFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const canApprove = canPerformAction(role, "approve_publish");

  const records = useMemo(() => summary?.records ?? [], [summary]);

  const stats = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let autoRepair = 0;
    let manualReview = 0;
    for (const r of records) {
      if (isFailedRecord(r)) {
        fail += 1;
        if (r.repair_strategy === "rule" || r.repair_strategy === "hybrid") autoRepair += 1;
        if (r.repair_strategy === "manual_review") manualReview += 1;
      } else {
        pass += 1;
      }
    }
    return { total: records.length, pass, fail, autoRepair, manualReview };
  }, [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      const failed = isFailedRecord(rec);
      if (statusFilter === "pass" && failed) return false;
      if (statusFilter === "fail" && !failed) return false;
      if (viewportFilter !== "all" && rec.viewport !== viewportFilter) return false;
      if (contractFilter !== "all" && !deriveContracts(rec).includes(contractFilter)) return false;
      if (q && !rec.problem_id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [records, statusFilter, viewportFilter, contractFilter, query]);

  const selected = useMemo(
    () => filtered.find((r) => `${r.problem_id}::${r.viewport}` === selectedKey) ?? filtered[0] ?? null,
    [filtered, selectedKey],
  );

  const handleSummaryFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as QualityBatchSummary;
      if (!parsed || !Array.isArray(parsed.records)) {
        throw new Error("summary.json 형식이 올바르지 않습니다.");
      }
      setSummary(parsed);
      setLoadError(null);
      setSelectedKey(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "파일을 읽지 못했습니다.");
    }
  };

  const handleLoadServerQueue = async () => {
    setBusy(true);
    setLoadError(null);
    setActionStatus(null);
    try {
      if (isSupabaseStudentMode()) {
        const res = await fetchSupabaseQualityRecords({ limit: 100 });
        setSummary({
          problem_count: res.records.length,
          captured_count: res.records.length,
          records: res.records,
        });
        setSelectedKey(null);
        const sourceLabel =
          res.source === "snapshots"
            ? "렌더 스냅샷"
            : res.source === "assignments"
              ? "검토 배정"
              : "공개 문항";
        setActionStatus(`Supabase ${sourceLabel} ${res.records.length}건을 불러왔습니다.`);
        return;
      }
      const items: StudioReviewQueueItem[] = await fetchStudioReviewQueue({ limit: 50 });
      const mapped: QualityCaptureRecord[] = items.map((item) => ({
        problem_id: item.editor_id,
        viewport: "studio",
        status: "captured",
        editor_id: item.editor_id,
        studio_revision: item.revision,
        expected_approved: typeof item.approved_revision === "number" ? item.approved_revision : 1,
        verified_revision: String(item.revision),
        current_revision: String(item.revision),
        overlap_count: 0,
        clipped_count: 0,
        overflow_count: 0,
      }));
      setSummary({
        problem_count: mapped.length,
        captured_count: mapped.length,
        records: mapped,
      });
      setSelectedKey(null);
      setActionStatus(`서버 검토 대기열 ${mapped.length}건을 불러왔습니다.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "검토 현황을 불러오지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (rec: QualityCaptureRecord, decision: "approve" | "reject") => {
    if (onApprove && decision === "approve") {
      onApprove(rec);
      return;
    }
    if (!rec.editor_id || !rec.studio_revision) {
      setLoadError("서버 리비전 정보(editor_id, studio_revision)가 없는 로컬 항목입니다.");
      return;
    }
    setBusy(true);
    setLoadError(null);
    setActionStatus(null);
    try {
      const res = await submitStudioDecision({
        editorId: rec.editor_id,
        revision: rec.studio_revision,
        decision,
        expectedApproved: rec.expected_approved,
        reason: decisionReason,
      });
      setActionStatus(`${rec.problem_id} (rev ${res.revision}) → ${res.status}`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "승인/반려 처리에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const versionMismatch = Boolean(
    selected &&
      selected.verified_revision &&
      selected.current_revision &&
      selected.verified_revision !== selected.current_revision,
  );

  return (
    <section
      className="admin-quality-dashboard"
      aria-label={locale === "ko" ? "관리자 품질 대시보드" : "Admin Quality Dashboard"}
      style={{ padding: "16px", display: "grid", gap: "16px", maxWidth: "1200px", margin: "0 auto" }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.25rem" }}>
            {locale === "ko" ? "품질 검증 · 보정 현황" : "Quality Verification Dashboard"}
          </h1>
          <p style={{ margin: "4px 0 0", color: "var(--mm-color-text-secondary, #475569)", fontSize: "0.95rem" }}>
            {locale === "ko"
              ? "배치 캡처 summary.json을 불러와 계약 위반과 보정 상태를 검토합니다."
              : "Load a batch capture summary.json to inspect contract results."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="student-btn small"
            style={{ minHeight: "48px" }}
            disabled={busy}
            onClick={() => void handleLoadServerQueue()}
          >
            {locale === "ko" ? "서버 검토 대기열 불러오기" : "Load Studio Queue"}
          </button>
          <label
            className="student-btn small"
            style={{ minHeight: "48px", display: "inline-flex", alignItems: "center", cursor: "pointer", padding: "0 14px" }}
          >
            {locale === "ko" ? "summary.json 불러오기" : "Load summary.json"}
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleSummaryFile(e)}
              style={{ display: "none" }}
            />
          </label>
          <button type="button" className="student-btn small" style={{ minHeight: "48px" }} onClick={onExit}>
            {locale === "ko" ? "학생 모드로 돌아가기" : "Back to Student"}
          </button>
        </div>
      </div>

      {loadError && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{loadError}</p>}
      {actionStatus && <p role="status" style={{ color: "#15803d", margin: 0 }}>{actionStatus}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
        {[
          { label: "전체 캡처", value: stats.total },
          { label: "정상 (PASS)", value: stats.pass },
          { label: "오류 (FAIL)", value: stats.fail },
          { label: "규칙 보정 후보", value: stats.autoRepair },
          { label: "수동 검토", value: stats.manualReview },
          { label: "평균 속도(ms)", value: summary?.effective_ms_per_capture ?? "-" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              border: "1px solid var(--mm-color-border, #cbd5e1)",
              borderRadius: "10px",
              padding: "12px",
              background: "var(--mm-color-surface, #ffffff)",
            }}
          >
            <div style={{ fontSize: "0.85rem", color: "var(--mm-color-text-secondary, #475569)" }}>{kpi.label}</div>
            <div style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
        <input
          type="search"
          aria-label="문항 ID 검색"
          placeholder="문항 ID 검색..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ minHeight: "48px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1", flex: "1 1 200px" }}
        />
        <select
          aria-label="상태 필터"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "all" | "pass" | "fail")}
          style={{ minHeight: "48px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
        >
          <option value="all">전체 상태</option>
          <option value="fail">오류 (FAIL)</option>
          <option value="pass">정상 (PASS)</option>
        </select>
        <select
          aria-label="화면 크기 필터"
          value={viewportFilter}
          onChange={(e) => setViewportFilter(e.target.value)}
          style={{ minHeight: "48px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
        >
          <option value="all">전체 Viewport</option>
          <option value="mobile">mobile</option>
          <option value="desktop">desktop</option>
          <option value="tablet">tablet</option>
        </select>
        <select
          aria-label="계약 필터"
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value)}
          style={{ minHeight: "48px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
        >
          <option value="all">전체 계약</option>
          <option value="render.clipped.v1">render.clipped.v1</option>
          <option value="render.overlap.v1">render.overlap.v1</option>
          <option value="render.overflow.v1">render.overflow.v1</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="student-empty">표시할 검증 기록이 없습니다.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 1fr) minmax(280px, 1fr)", gap: "16px" }}>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "8px", maxHeight: "480px", overflowY: "auto" }}>
            {filtered.map((rec) => {
              const key = `${rec.problem_id}::${rec.viewport}`;
              const failed = isFailedRecord(rec);
              const isSelected = selected && `${selected.problem_id}::${selected.viewport}` === key;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => setSelectedKey(key)}
                    style={{
                      width: "100%",
                      minHeight: "48px",
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: isSelected ? "2px solid var(--mm-color-primary, #0f172a)" : "1px solid #cbd5e1",
                      background: failed ? "#fef2f2" : "#f8fafc",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span>
                      <strong>{rec.problem_id}</strong>{" "}
                      <span style={{ color: "var(--mm-color-text-secondary, #475569)" }}>({rec.viewport})</span>
                    </span>
                    <span style={{ fontWeight: 700, color: failed ? "#b91c1c" : "#15803d" }}>
                      {failed ? "FAIL" : "PASS"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selected && (
            <div
              data-testid="admin-quality-detail"
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "16px",
                display: "grid",
                gap: "10px",
                alignContent: "start",
              }}
            >
              <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
                {selected.problem_id} · {selected.viewport}
              </h2>
              <div style={{ fontSize: "0.9rem", color: "var(--mm-color-text-secondary, #475569)" }}>
                해시: <code>{selected.snapshot_hash ?? "-"}</code> · 처리시간: {selected.elapsed_ms ?? "-"} ms
              </div>
              <div>
                실패 계약:{" "}
                {deriveContracts(selected).length > 0 ? deriveContracts(selected).join(", ") : "없음 (PASS)"}
              </div>
              <div>
                겹침: {selected.overlap_count ?? 0} · 잘림: {selected.clipped_count ?? 0} · 넘침:{" "}
                {selected.overflow_count ?? 0}
              </div>
              {versionMismatch && (
                <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>
                  승인 대상 버전과 실제 검증 버전이 다릅니다. 재검증이 필요합니다.
                </p>
              )}
              {canApprove && (onApprove || (selected.editor_id && selected.studio_revision)) && (
                <div style={{ display: "grid", gap: "8px" }}>
                  {!onApprove && (
                    <input
                      type="text"
                      aria-label="승인/반려 사유"
                      value={decisionReason}
                      onChange={(e) => setDecisionReason(e.target.value)}
                      style={{ minHeight: "48px", padding: "0 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  )}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      disabled={busy || isFailedRecord(selected) || versionMismatch}
                      onClick={() => void handleDecision(selected, "approve")}
                      style={{
                        minHeight: "48px",
                        padding: "0 16px",
                        borderRadius: "8px",
                        border: "none",
                        background: "var(--mm-color-primary, #0f172a)",
                        color: "var(--mm-color-text-on-primary, #ffffff)",
                        fontWeight: 700,
                        opacity: busy || isFailedRecord(selected) || versionMismatch ? 0.45 : 1,
                        cursor: busy || isFailedRecord(selected) || versionMismatch ? "not-allowed" : "pointer",
                      }}
                    >
                      최종 승인
                    </button>
                    {!onApprove && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecision(selected, "reject")}
                        style={{
                          minHeight: "48px",
                          padding: "0 16px",
                          borderRadius: "8px",
                          border: "1px solid #b91c1c",
                          background: "#ffffff",
                          color: "#b91c1c",
                          fontWeight: 700,
                          cursor: busy ? "not-allowed" : "pointer",
                        }}
                      >
                        반려
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default AdminQualityDashboard;
