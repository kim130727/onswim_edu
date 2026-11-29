// Lucian UX/UI Prompt #072 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#072
import { useEffect, useState } from "react";
import { translateStudent, type NormalizedStudentItem, type StudentLocale } from "@modu/student-renderer";
import { getStorageItem, PORTRAIT_PREFERENCE_KEY, setStorageItem } from "../services/storage";

function benefitsFromLandscape(item: NormalizedStudentItem) {
  if (!item.showCanvas) return false;
  const elements = item.renderer.elements ?? [];
  if (elements.some((element) => element.widget || element.type === "interactive_widget")) return true;
  const viewport = item.renderer.presentation_viewport ?? item.renderer.view_box;
  return Boolean(viewport?.width && viewport.height && viewport.width / viewport.height >= 1.8 &&
    elements.some((element) => ["circle", "polygon", "path", "polyline", "line", "image", "svg", "math", "latex"].includes(element.type ?? "")));
}

export function ProblemOrientationHint({ item, locale }: { item: NormalizedStudentItem; locale: StudentLocale }) {
  const [show, setShow] = useState(false);
  const recommendLandscape = benefitsFromLandscape(item);
  useEffect(() => {
    if (!recommendLandscape) return;
    let active = true;
    void getStorageItem(PORTRAIT_PREFERENCE_KEY).then((saved) => {
      if (active) setShow(saved !== "keep");
    }).catch(() => { if (active) setShow(true); });
    return () => { active = false; };
  }, [recommendLandscape]);

  if (!recommendLandscape || !show) return null;
  return (
    <aside className="ux u072 student-orientation-hint">
      <div className="u072-a">
        <span className="u072-ic" aria-hidden="true">↻</span>
        <span>{translateStudent(locale, "landscapeHint")}</span>
        <button type="button" className="student-btn small" onClick={() => {
          setShow(false);
          void setStorageItem(PORTRAIT_PREFERENCE_KEY, "keep").catch(() => {});
        }}>{translateStudent(locale, "keepPortrait")}</button>
      </div>
    </aside>
  );
}
