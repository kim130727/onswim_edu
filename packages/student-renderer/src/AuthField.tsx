// Lucian UX/UI Prompt #403 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#403
import { useId, useState, type ComponentProps } from "react";
import "./AuthField.css";

export function AuthField({ label, showPasswordLabel, type = "text", ...input }: ComponentProps<"input"> & {
  label: string;
  showPasswordLabel?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === "password";
  return <div className={`ux u403 u403-f${password ? " u403-pw" : ""}`}>
    <input {...input} id={input.id ?? id} className="u403-in"
      type={password && visible ? "text" : type} placeholder=" " />
    <label htmlFor={input.id ?? id}>{label}</label>
    {password && <button type="button" className="u403-eye" aria-label={showPasswordLabel ?? "비밀번호 보기"}
      aria-pressed={visible} disabled={input.disabled} onClick={() => setVisible(!visible)}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <g className="lid"><path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z" /><circle cx="10" cy="10" r="2.4" /></g>
        <g className="lash"><path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6" /></g>
      </svg>
    </button>}
  </div>;
}
