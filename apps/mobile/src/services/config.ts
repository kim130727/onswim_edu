import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";

/**
 * Resolves the API base URL cleanly across:
 * 1. Vite dev server (`http://localhost:3000` with `/api` proxy -> `""`)
 * 2. Production web (`/student/` on Django or port 3000 Nginx -> `""` / same-origin)
 * 3. Capacitor native WebView (Android/iOS -> `VITE_CAPACITOR_API_BASE_URL` or fallback)
 */
export function resolveApiBaseUrl(): string {
  if (Capacitor.isNativePlatform()) {
    const capUrl = (import.meta.env.VITE_CAPACITOR_API_BASE_URL ?? "").trim();
    if (capUrl && capUrl !== "same-origin") {
      return capUrl.replace(/\/+$/, "");
    }
    const envUrl = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
    if (envUrl && envUrl !== "same-origin") {
      return envUrl.replace(/\/+$/, "");
    }
    return Capacitor.getPlatform() === "android"
      ? "http://10.0.2.2:8000"
      : "http://127.0.0.1:8000";
  }

  const webUrl = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  if (!webUrl || webUrl === "same-origin") {
    return "";
  }
  return webUrl.replace(/\/+$/, "");
}

/**
 * Opens external URLs in the system browser on Capacitor native apps
 * and in a new tab on web, keeping internal app routes inside the SPA.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * When VITE_STATIC_MODE=true (e.g. Cloudflare Pages static frontend deploy),
 * authentication and backend student data screens are skipped without deleting
 * any existing code, and public problems are served from static JSON files.
 */
export function isStaticMode(): boolean {
  return String(import.meta.env.VITE_STATIC_MODE ?? "").trim().toLowerCase() === "true";
}

export function isSupabaseStudentMode(): boolean {
  if (isStaticMode()) return false;
  const backend = String(import.meta.env.VITE_STUDENT_BACKEND ?? "").trim().toLowerCase();
  const flag = String(import.meta.env.VITE_SUPABASE_STUDENT_MODE ?? "").trim().toLowerCase();
  if (flag === "false" || backend === "django") return false;
  if (backend === "supabase" || flag === "true") return true;
  // Auto-enable when Supabase URL & anon key are configured without a separate Django API base URL.
  const hasSupabaseUrl = Boolean(String(import.meta.env.VITE_SUPABASE_URL ?? "").trim());
  const hasSupabaseKey = Boolean(String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim());
  const apiBase = String(import.meta.env.VITE_API_BASE_URL ?? "").trim();
  const hasExplicitDjangoApi = Boolean(apiBase && apiBase !== "same-origin");
  return hasSupabaseUrl && hasSupabaseKey && !hasExplicitDjangoApi;
}

export function resolveSupabaseStudentConfig(): {
  url: string;
  anonKey: string;
  contentBaseUrl: string;
} {
  const url = String(import.meta.env.VITE_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();
  const explicitContent = String(import.meta.env.VITE_CONTENT_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/+$/, "");
  const fallbackContent = url ? `${url}/storage/v1/object/public/student-public` : `${base}/static-data`;
  return {
    url,
    anonKey,
    contentBaseUrl: explicitContent || fallbackContent,
  };
}

export function publicProblemSnapshotEnabled(): boolean {
  return !isStaticMode() && !isSupabaseStudentMode() && import.meta.env.VITE_STUDIO_PUBLIC_SNAPSHOT === "true";
}
