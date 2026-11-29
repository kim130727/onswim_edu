// Lucian UX/UI Prompt #406 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#406
import type { ComponentPropsWithRef, CSSProperties } from "react";
import "./CanvasDigitInput.css";

export function CanvasDigitInput({ position, ...input }: Omit<ComponentPropsWithRef<"input">, "style"> & {
  position: CSSProperties;
  value: string;
}) {
  return (
    <div className={`ux u406 u406-b${input.value ? " is-fill" : ""}`} style={position}>
      <input {...input} className="u406-in" />
      <span key={input.value} className={`u406-g${input.value && !input.disabled ? " is-pop" : ""}`} aria-hidden="true">
        {input.value}
      </span>
    </div>
  );
}
