import { Suspense, useState, type ReactNode } from "react";
import { useUi } from "../editorLanguage";
import { StudioReviewQueue } from "./StudioReviewQueue";

export function StudioHubWorkspace({
  showQueue,
  adminPanels,
  onClose,
}: {
  showQueue: boolean;
  adminPanels?: ReactNode;
  onClose: () => void;
}) {
  const ui = useUi();
  const hasAdmin = Boolean(adminPanels);
  const [tab, setTab] = useState<"queue" | "admin">(showQueue ? "queue" : "admin");

  return (
    <section className="review-admin-workspace" aria-label={ui("온쉼에듀 Studio")}>
      <header className="review-admin-header">
        <div>
          <h2>{ui("온쉼에듀 Studio")}</h2>
          <p>{ui("리비전 승인 대기열, Before/After 점수 비교 및 Studio 운영을 관리합니다.")}</p>
        </div>
        <button type="button" className="review-admin-back-btn" onClick={onClose}>
          {ui("편집으로 돌아가기")}
        </button>
      </header>

      {showQueue && hasAdmin && (
        <div className="editor-layout-controls" role="tablist" aria-label={ui("Studio 보기 전환")}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "queue"}
            aria-pressed={tab === "queue"}
            onClick={() => setTab("queue")}
          >
            {ui("승인 대기열")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "admin"}
            aria-pressed={tab === "admin"}
            onClick={() => setTab("admin")}
          >
            {ui("Studio 운영")}
          </button>
        </div>
      )}

      {tab === "queue" && showQueue && <StudioReviewQueue />}
      {tab === "admin" && hasAdmin && (
        <Suspense fallback={<p role="status">{ui("Studio 관리 도구를 불러오는 중입니다.")}</p>}>
          {adminPanels}
        </Suspense>
      )}
    </section>
  );
}
