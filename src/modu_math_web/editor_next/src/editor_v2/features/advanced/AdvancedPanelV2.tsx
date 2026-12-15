import { useMemo, useState } from "react";
import type { ProblemDetailResponse } from "../../../api/editorApi";
import type { EditorShapeDocument } from "../../../types/editorShape";
import type { ProblemJson } from "../../../types/problem";
import { buildProblemPatches } from "../../adapters/problemAdapter";
import { defaultWidgetRegistry } from "../../widgets/registry";

export interface AdvancedPanelV2Props {
  detail: ProblemDetailResponse | null;
  document: EditorShapeDocument | null;
  baseProblemJson: ProblemJson | null;
}

export function AdvancedPanelV2({ detail, document, baseProblemJson }: AdvancedPanelV2Props) {
  const [tab, setTab] = useState<"diagnostics" | "patches" | "dsl" | "json">("diagnostics");

  const diagnostics = useMemo(() => {
    if (!document) return [];
    return document.shapes.flatMap((shape) => defaultWidgetRegistry.validate(shape));
  }, [document]);

  const patchPreview = useMemo(() => {
    if (!document || !baseProblemJson) return null;
    try {
      return buildProblemPatches(document, baseProblemJson);
    } catch {
      return null;
    }
  }, [document, baseProblemJson]);

  if (!detail || !document) {
    return <div className="v2-empty">문항을 선택하면 DSL/JSON 및 컴파일 진단을 확인할 수 있습니다.</div>;
  }

  return (
    <div data-testid="v2-advanced-panel">
      <div className="v2-alert v2-alert-warn">
        고급 진단 모드입니다. 일반 교사 저작 흐름에서는 숨겨집니다.
      </div>

      <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 10 }}>
        {(
          [
            ["diagnostics", `진단 (${diagnostics.length})`],
            ["patches", `패치 (${patchPreview?.patches.length ?? 0})`],
            ["dsl", "DSL"],
            ["json", "JSON"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`v2-btn ${tab === key ? "v2-btn-active" : ""}`}
            style={{ height: 26, fontSize: "0.74rem" }}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "diagnostics" ? (
        diagnostics.length === 0 ? (
          <div className="v2-alert">검출된 수학/구조 오류가 없습니다.</div>
        ) : (
          diagnostics.map((issue, idx) => (
            <div
              key={idx}
              className={`v2-alert ${issue.severity === "error" ? "v2-alert-danger" : "v2-alert-warn"}`}
            >
              <strong>[{issue.code}]</strong> {issue.message}
              {issue.shapeId ? <div style={{ fontSize: "0.72rem" }}>대상: {issue.shapeId}</div> : null}
            </div>
          ))
        )
      ) : tab === "patches" ? (
        <pre
          style={{
            fontSize: "0.72rem",
            background: "#f5f7f5",
            padding: 8,
            borderRadius: 6,
            overflow: "auto",
            maxHeight: 420,
          }}
        >
          {JSON.stringify(patchPreview?.patches ?? [], null, 2)}
        </pre>
      ) : tab === "dsl" ? (
        <pre
          style={{
            fontSize: "0.72rem",
            background: "#f5f7f5",
            padding: 8,
            borderRadius: 6,
            overflow: "auto",
            maxHeight: 420,
          }}
        >
          {detail.dsl || "(DSL 없음)"}
        </pre>
      ) : (
        <pre
          style={{
            fontSize: "0.72rem",
            background: "#f5f7f5",
            padding: 8,
            borderRadius: 6,
            overflow: "auto",
            maxHeight: 420,
          }}
        >
          {JSON.stringify(patchPreview?.nextProblemJson ?? baseProblemJson, null, 2)}
        </pre>
      )}
    </div>
  );
}
