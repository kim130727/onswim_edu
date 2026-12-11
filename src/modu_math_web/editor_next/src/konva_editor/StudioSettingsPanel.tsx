import { useEffect, useState, type FormEvent } from "react";
import { loadStudioSettings, saveStudioSettings, type StudioSettings } from "../api/studioApi";

export function StudioSettingsPanel({ onSaved }: { onSaved?: (settings: StudioSettings) => void }) {
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioSettings(controller.signal).then(value => {
      if (!controller.signal.aborted) setSettings(value);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(String(reason));
    });
    return () => controller.abort();
  }, [retry]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await saveStudioSettings({
        max_revisions_per_problem: settings.max_revisions_per_problem,
        snapshot_interval: settings.snapshot_interval,
        rejected_retention_days: settings.rejected_retention_days,
        autosave_interval_seconds: settings.autosave_interval_seconds,
        edit_lease_seconds: settings.edit_lease_seconds,
        allow_self_approval: settings.allow_self_approval,
        db_warning_threshold_mb: settings.db_warning_threshold_mb,
      });
      setSettings(updated);
      setNotice("운영 정책이 저장됐습니다.");
      onSaved?.(updated);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }

  return <section className="editor-review-panel" aria-label="Studio 운영 설정">
    <h3>Studio 운영 설정</h3>
    {!settings && !error && <p role="status">운영 설정을 불러오는 중입니다.</p>}
    {error && <>
      <p role="alert">{error}</p>
      {!settings && <button type="button" onClick={() => { setError(""); setRetry(value => value + 1); }}>다시 확인</button>}
    </>}
    {settings && <form onSubmit={event => void handleSubmit(event)} className="studio-settings-form">
      <div className="studio-settings-grid">
        <label>
          <span>일반 리비전 보존 개수 (1~100)</span>
          <input
            type="number" min={1} max={100} required
            value={settings.max_revisions_per_problem}
            onChange={event => setSettings({ ...settings, max_revisions_per_problem: Number(event.target.value) })}
          />
        </label>
        <label>
          <span>스냅샷 생성 간격 (1~50회)</span>
          <input
            type="number" min={1} max={50} required
            value={settings.snapshot_interval}
            onChange={event => setSettings({ ...settings, snapshot_interval: Number(event.target.value) })}
          />
        </label>
        <label>
          <span>반려 리비전 보존 기간 (1~3650일)</span>
          <input
            type="number" min={1} max={3650} required
            value={settings.rejected_retention_days}
            onChange={event => setSettings({ ...settings, rejected_retention_days: Number(event.target.value) })}
          />
        </label>
        <label>
          <span>초안 자동 저장 간격 (10~600초)</span>
          <input
            type="number" min={10} max={600} required
            value={settings.autosave_interval_seconds}
            onChange={event => setSettings({ ...settings, autosave_interval_seconds: Number(event.target.value) })}
          />
        </label>
        <label>
          <span>편집 잠금 유지 시간 (30~1800초)</span>
          <input
            type="number" min={30} max={1800} required
            value={settings.edit_lease_seconds}
            onChange={event => setSettings({ ...settings, edit_lease_seconds: Number(event.target.value) })}
          />
        </label>
        <label>
          <span>DB 용량 경고 기준 (MB)</span>
          <input
            type="number" min={1} max={100000} required
            value={settings.db_warning_threshold_mb}
            onChange={event => setSettings({ ...settings, db_warning_threshold_mb: Number(event.target.value) })}
          />
        </label>
      </div>
      <label className="studio-settings-checkbox">
        <input
          type="checkbox"
          checked={settings.allow_self_approval}
          onChange={event => setSettings({ ...settings, allow_self_approval: event.target.checked })}
        />
        <span>관리자가 본인이 수정한 문항을 직접 승인할 수 있도록 허용</span>
      </label>
      <div className="studio-settings-actions">
        <button type="submit" disabled={saving}>{saving ? "저장 중…" : "운영 설정 저장"}</button>
        {notice && <span role="status">{notice}</span>}
        {settings.updated_by && (
          <small>최근 변경: {settings.updated_by} ({new Date(settings.updated_at).toLocaleString("ko-KR")})</small>
        )}
      </div>
    </form>}
  </section>;
}
