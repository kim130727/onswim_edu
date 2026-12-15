import type { StudioLease } from "../../../api/studioApi";

export interface ConflictBannerV2Props {
  conflictMessage: string;
  lease: StudioLease | null;
  onReloadLatest: () => void;
  onDismissConflict: () => void;
}

export function ConflictBannerV2({
  conflictMessage,
  lease,
  onReloadLatest,
  onDismissConflict,
}: ConflictBannerV2Props) {
  const foreignLease = lease && !lease.mine ? lease : null;
  if (!conflictMessage && !foreignLease) return null;

  return (
    <div style={{ padding: "8px 12px 0" }} data-testid="v2-conflict-banner">
      {foreignLease ? (
        <div className="v2-alert v2-alert-warn" style={{ marginBottom: 6 }}>
          다른 편집자(<strong>{foreignLease.username}</strong>)가 이 문항을 편집 중입니다. 저장 시 충돌이 발생할 수 있습니다.
        </div>
      ) : null}

      {conflictMessage ? (
        <div className="v2-alert v2-alert-danger" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div>
            <strong>저장 충돌 감지 (409):</strong> {conflictMessage} — 현재 편집 내용은 안전하게 유지되었습니다.
          </div>
          <div className="v2-row">
            <button type="button" className="v2-btn v2-btn-primary" style={{ height: 26 }} onClick={onReloadLatest}>
              최신 버전 다시 불러오기
            </button>
            <button type="button" className="v2-btn" style={{ height: 26 }} onClick={onDismissConflict}>
              편집 유지
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
