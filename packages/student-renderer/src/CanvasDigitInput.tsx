// Lucian UX/UI Prompt #026 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#026
// Lucian UX/UI Prompt #406 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#406
import type { ComponentPropsWithRef, CSSProperties } from "react";
import "./CanvasDigitInput.css";

export function CanvasDigitInput({
  position,
  variant = "answer",
  multiChar = false,
  textAlign = "center",
  fontWeight,
  ...input
}: Omit<ComponentPropsWithRef<"input">, "style"> & {
  position: CSSProperties;
  value: string;
  variant?: "answer" | "carry";
  multiChar?: boolean;
  textAlign?: "left" | "center" | "right";
  fontWeight?: number;
}) {
  return (
    <div
      className={`ux u026 u026-c u406 u406-b${variant === "carry" ? " is-carry" : ""}${multiChar ? " is-multi" : ""}${input.value ? " is-fill" : ""}`}
      style={position}
    >
      <input
        {...input}
        className={`u406-in${multiChar ? " is-multi" : ""}`}
        style={multiChar ? { textAlign, fontWeight } : undefined}
      />
      {!multiChar && (
        <span key={input.value} className={`u406-g u026-g${input.value && !input.disabled ? " is-pop" : ""}`}
          style={{ fontWeight }} aria-hidden="true">
          {input.value}
        </span>
      )}
    </div>
  );
}
