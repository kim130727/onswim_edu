import { useEffect, useState } from "react";
import { acquireStudioLease, loadStudioLease, releaseStudioLease, type StudioLease } from "../api/studioApi";

export function useStudioLease(editorId: string | null) {
  const [lease, setLease] = useState<StudioLease | null>(null);
  const [error, setError] = useState("");
  const [known, setKnown] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLease(null);
    setKnown(false);
    setError("");
    if (!editorId) return;
    const controller = new AbortController();
    const id = editorId;
    async function update() {
      try {
        const status = await loadStudioLease(id, controller.signal);
        if (controller.signal.aborted) return;
        setLease(status.lease);
        setKnown(true);
        if (status.lease?.mine) await acquireStudioLease(id);
        if (!controller.signal.aborted) setError("");
      } catch (reason) {
        if (!controller.signal.aborted) {
          setKnown(false);
          setError(String(reason));
        }
      }
    }
    void update();
    const timer = window.setInterval(() => void update(), 25_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [editorId]);

  async function run(action: () => Promise<unknown>) {
    if (!editorId) return;
    setBusy(true);
    setError("");
    try {
      await action();
      setLease((await loadStudioLease(editorId)).lease);
      setKnown(true);
    } catch (reason) {
      setKnown(false);
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return {
    lease, error, known, busy,
    acquire: () => editorId && void run(() => acquireStudioLease(editorId)),
    release: (force = false) => editorId && void run(() => releaseStudioLease(editorId, force)),
  };
}

export function StudioEditLock({ lock, admin }: { lock: ReturnType<typeof useStudioLease>; admin: boolean }) {
  const { lease, error, known, busy } = lock;
  return <section className="editor-review-panel" aria-label="Studio 편집 잠금">
    <h3>편집 잠금</h3>
    {error && <p role="alert">{error}</p>}
    {!known && !error && <p role="status">편집 잠금 상태를 확인하는 중입니다.</p>}
    {known && <p>{lease?.mine ? "현재 탭이 편집 잠금을 보유합니다." : lease
      ? `${lease.username} 계정의 다른 편집 세션이 잠금을 보유합니다.` : "임시 잠금이 없습니다."}</p>}
    <div className="editor-review-actions">
      {known && !lease && <button type="button" disabled={busy} onClick={lock.acquire}>잠금 획득</button>}
      {known && lease?.mine && <button type="button" disabled={busy} onClick={() => lock.release()}>잠금 해제</button>}
      {known && lease && !lease.mine && admin && <button type="button" disabled={busy}
        onClick={() => lock.release(true)}>관리자 잠금 해제</button>}
    </div>
  </section>;
}
