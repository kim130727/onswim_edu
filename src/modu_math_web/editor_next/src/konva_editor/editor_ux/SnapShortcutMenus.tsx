import type { SmartSnapConfig } from "./smartSnap";

const GRID_SIZE_OPTIONS = [8, 10, 16, 20, 32] as const;

export function SnapSettingsMenu({
  snapConfig,
  showGrid,
  placement = "up",
  onSnapConfigChange,
  onShowGridChange,
}: {
  snapConfig: SmartSnapConfig;
  showGrid: boolean;
  placement?: "up" | "down";
  onSnapConfigChange: (patch: Partial<SmartSnapConfig>) => void;
  onShowGridChange: (next: boolean) => void;
}) {
  return (
    <div
      className={`editor-floating-popover ${placement === "up" ? "is-up" : "is-down-right"}`}
      role="dialog"
      aria-label="스냅 설정"
    >
      <div className="editor-floating-popover-title">수학 Smart Snap</div>
      <label className="editor-snap-check">
        <input
          type="checkbox"
          checked={snapConfig.enabled}
          onChange={(e) => onSnapConfigChange({ enabled: e.target.checked })}
        />
        <span>전체 스냅 활성화 (Alt 일시 해제)</span>
      </label>
      <label className="editor-snap-check">
        <input
          type="checkbox"
          checked={snapConfig.mathSnap}
          disabled={!snapConfig.enabled}
          onChange={(e) => onSnapConfigChange({ mathSnap: e.target.checked })}
        />
        <span>수학 기하 스냅 (교점·중점·중심·원주·평행·직각)</span>
      </label>
      <label className="editor-snap-check">
        <input
          type="checkbox"
          checked={snapConfig.shapeSnap}
          disabled={!snapConfig.enabled}
          onChange={(e) => onSnapConfigChange({ shapeSnap: e.target.checked })}
        />
        <span>도형 정렬 가이드 스냅</span>
      </label>
      <label className="editor-snap-check">
        <input
          type="checkbox"
          checked={snapConfig.gridSnap}
          disabled={!snapConfig.enabled}
          onChange={(e) => onSnapConfigChange({ gridSnap: e.target.checked })}
        />
        <span>격자 스냅</span>
      </label>
      <label className="editor-snap-check">
        <input
          type="checkbox"
          checked={showGrid}
          onChange={(e) => onShowGridChange(e.target.checked)}
        />
        <span>편집 격자 표시</span>
      </label>
      <div className="editor-snap-grid-sizes">
        <span>간격</span>
        {GRID_SIZE_OPTIONS.map((sz) => (
          <button
            key={sz}
            type="button"
            className={snapConfig.gridSize === sz ? "is-selected" : undefined}
            onClick={() => onSnapConfigChange({ gridSize: sz })}
          >
            {sz}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ShortcutsMenu({ placement = "up" }: { placement?: "up" | "down" }) {
  return (
    <div
      className={`editor-floating-popover ${placement === "up" ? "is-up" : "is-down-right"} is-wide`}
      role="dialog"
      aria-label="키보드 단축키"
    >
      <div className="editor-floating-popover-title">편집 단축키</div>
      <dl className="editor-shortcut-list">
        <div><dt>V / H</dt><dd>선택 / 화면 이동</dd></div>
        <div><dt>Space+드래그</dt><dd>화면 이동 (Pan)</dd></div>
        <div><dt>Ctrl+휠</dt><dd>커서 기준 확대·축소</dd></div>
        <div><dt>L / A / R / O / P</dt><dd>선분 / 화살표 / 사각 / 원 / 삼각</dd></div>
        <div><dt>T / M</dt><dd>텍스트 / 수식 추가</dd></div>
        <div><dt>Alt+드래그</dt><dd>스냅 일시 해제</dd></div>
        <div><dt>Shift+선/회전</dt><dd>15° 각도 고정</dd></div>
        <div><dt>Ctrl+G / Shift+G</dt><dd>그룹화 / 그룹 해제</dd></div>
        <div><dt>Ctrl+L / Ctrl+A</dt><dd>잠금 / 전체 선택</dd></div>
        <div><dt>Ctrl+[ / ]</dt><dd>레이어 뒤로 / 앞으로</dd></div>
        <div><dt>Ctrl+Z / Ctrl+Y</dt><dd>실행 취소 / 다시 실행</dd></div>
        <div><dt>Ctrl+D / Del</dt><dd>복제 / 삭제</dd></div>
      </dl>
    </div>
  );
}
