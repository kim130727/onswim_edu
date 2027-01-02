import { useRef, useState } from "react";
import { requestJson } from "../api/editorApi";
import "./offlineTransfer.css";

type Item = { problem_id: string; score: number; uk?: { strings: Record<string, unknown> } };
type Row = {
  id: string;
  item?: Item;
  status: "pending" | "ready" | "existing" | "conflict" | "created" | "failed";
  detail?: string;
  digest?: string;
  editor_id?: string;
  uk_editor_id?: string;
  uk_only?: boolean;
  excluded?: boolean;
};
const labels = { pending: "검사 전", ready: "신규 등록 가능", existing: "이미 등록됨", conflict: "충돌", created: "등록 완료", failed: "검사 실패" };
const post = <T,>(url: string, data: unknown) => requestJson<T>("/api/editor/" + url + "/", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
});

export function OfflineTransfer({ local, onRefresh }: { local: boolean; onRefresh: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [count, setCount] = useState(0);
  const size = 20;
  const [message, setMessage] = useState("");
  const title = local ? "초안 내보내기" : "오프라인 초안 등록";
  const ready = rows.filter(row => row.status === "ready" && !row.excluded);
  const created = rows.some(row => row.status === "created");

  async function run(commit = false, file?: File, batch = 0) {
    setBusy(true);
    setMessage("");
    try {
      let items = rows.slice();
      if (!commit) {
        setRows([]);
        if (local) {
          const { ids } = await post<{ ids: string[] }>("offline/export", {});
          setPage(batch);
          setCount(ids.length);
          items = ids.slice(batch * size, (batch + 1) * size).map(id => ({ id, status: "pending" }));
        } else {
          if (!file || file.size > 64 * 1024 * 1024) throw Error("64MB 이하의 이관 파일을 선택하세요.");
          const data = JSON.parse(await file.text());
          if (data.format !== "onswim.offline.v1" || !Array.isArray(data.items)
            || data.items.length > size || data.items.some((x: Item) => typeof x?.problem_id !== "string")
            || new Set(data.items.map((x: Item) => x.problem_id)).size !== data.items.length)
            throw Error("파일 형식 또는 중복 문항 ID를 확인하세요.");
          items = data.items.map((item: Item) => ({ id: item.problem_id, item, status: "pending" }));
        }
        setRows([...items]);
      }
      if (!items.length) setMessage("이관할 초안이 없습니다.");
      for (const [i, row] of items.entries()) {
        if (commit && (row.status !== "ready" || row.excluded)) continue;
        try {
          if (local) {
            const result = await post<{item?: Item; error?: string}>("offline/export", { problem_id: row.id });
            if (!result.item) throw Error(result.error || "내보내기 실패");
            items[i] = { ...row, item: result.item, status: "ready" };
          } else {
            const result = await post<Pick<Row, "status" | "detail" | "digest" | "editor_id" | "uk_editor_id" | "uk_only">>("studio/offline-import",
              { mode: commit ? "create" : "check", item: row.item, digest: row.digest });
            items[i] = { ...row, ...result };
          }
        } catch (error) {
          items[i] = { ...row, status: "failed", detail: String(error).slice(0, 300) };
        }
        setRows([...items]);
      }
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }

  function download() {
    const blob = new Blob([JSON.stringify({ format: "onswim.offline.v1", items: ready.map(r => r.item) })],
      { type: "application/json" });
    if (blob.size > 64 * 1024 * 1024) {
      setMessage("64MB를 넘습니다. 문항을 나눠 선택하세요.");
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "onswim-offline-" + Date.now() + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  return <>
    <button
      type="button"
      className="transfer-open"
      title={local ? "로컬 오프라인 초안을 JSON 파일로 내보내 스튜디오로 이관합니다" : "오프라인에서 내보낸 초안 JSON 파일을 스튜디오에 등록합니다"}
      onClick={() => {
        dialog.current?.showModal();
        if (local) void run();
      }}
    >{title}</button>
    <dialog ref={dialog} aria-label={title} className="offline-transfer"
      onCancel={e => { if (busy) e.preventDefault(); }}
      onClose={() => { if (created) { setRows([]); onRefresh(); } }}>
      <header><strong>{title}</strong><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>닫기</button></header>
      <p>{local ? "준비된 우크라이나어 번역을 자동으로 포함합니다. 원본 PNG가 들어 있으므로 파일은 안전하게 보관하세요."
        : "파일을 선택하면 서버에서 검사합니다. 기존 문항과 교정본은 유지하고 새 번역은 교정 대기로 등록합니다."}</p>
      {local && count > size && <header>
        <button type="button" disabled={busy || !page} onClick={() => void run(false, undefined, page-1)}>이전</button>
        {page+1} / {Math.ceil(count/size)} 묶음 · 총 {count}개
        <button type="button" disabled={busy || (page+1)*size >= count} onClick={() => void run(false, undefined, page+1)}>다음</button>
      </header>}
      {!local && <input type="file" aria-label="오프라인 이관 파일" disabled={busy} accept=".json"
        onChange={e => { const file = e.target.files?.[0]; if (file) void run(false, file); e.target.value = ""; }} />}
      <p role="status">{message || (rows.length ? [
        busy ? "처리 중" : "", "전체 " + rows.length, ...Object.entries(labels).map(([s, label]) => {
          const count = rows.filter(r => r.status === s).length;
          return count ? (local && s === "ready" ? "검사 통과" : label) + " " + count : "";
        })].filter(Boolean).join(" · ") : "")}</p>
      <ul>{rows.map(row => <li key={row.id}>
        <label>{row.status === "ready" && <input type="checkbox" checked={!row.excluded} disabled={busy}
          onChange={() => setRows(all => all.map(r => r.id === row.id ? { ...r, excluded: !r.excluded } : r))} />}
          {row.id}</label>
        <b>{local && row.status === "ready" ? "검사 통과" : labels[row.status]}</b>
        {row.item && <small>{row.item.uk
          ? (row.uk_only ? "우크라이나어만 추가" : "한국어 + 우크라이나어") +
            " · 번역 " + Object.keys(row.item.uk.strings ?? {}).length + "개"
          : "한국어만"}</small>}
        {row.detail && <small>{row.detail}</small>}
        {row.editor_id && ["existing","created"].includes(row.status) &&
          <a href={"?problem=" + encodeURIComponent(row.editor_id)} target="_blank" rel="noreferrer">온라인 문항 열기</a>}
        {row.uk_editor_id && ["existing","created"].includes(row.status) &&
          <a href={"?problem=" + encodeURIComponent(row.uk_editor_id)} target="_blank" rel="noreferrer">우크라이나어 열기</a>}
      </li>)}</ul>
      <button className="transfer-action" type="button" disabled={busy || !ready.length}
        onClick={() => local ? download() : void run(true)}>
        {local ? "통과한 " + ready.length + "개 파일로 저장" : "신규 " + ready.length + "개 등록"}
      </button>
    </dialog>
  </>;
}
