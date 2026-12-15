const MATHJAX_BASE_URL = "/static/editor_next/konva_assets/mathjax";
const MATHJAX_FONT_BASE_URL = "/static/editor_next/konva_assets/mathjax-newcm";
const MATHJAX_COMPONENT_URL = `${MATHJAX_BASE_URL}/tex-svg.js`;

declare global {
  interface Window {
    MathJax?: {
      tex2svgPromise?: (latex: string, options?: Record<string, unknown>) => Promise<HTMLElement>;
      startup?: {
        promise?: Promise<void>;
      };
      loader?: Record<string, unknown>;
      tex?: Record<string, unknown>;
      svg?: Record<string, unknown>;
      options?: Record<string, unknown>;
    };
  }
}

let mathJaxLoadPromise: Promise<void> | null = null;
const MAX_LATEX_SVG_CACHE = 500;
const latexSvgCache = new Map<string, string>();
const inFlightLatexRenders = new Map<string, Promise<string>>();

function latexCacheKey(normalizedLatex: string, color: string): string {
  return `${color}\0${normalizedLatex}`;
}

export function getCachedLatexSvgDataUrl(latex: string, color = "#111827"): string | null {
  const normalizedLatex = latex.trim();
  if (!normalizedLatex) return "";
  const key = latexCacheKey(normalizedLatex, color);
  const cached = latexSvgCache.get(key);
  if (cached === undefined) return null;
  latexSvgCache.delete(key);
  latexSvgCache.set(key, cached);
  return cached;
}

function storeLatexSvgCache(key: string, dataUrl: string): void {
  latexSvgCache.delete(key);
  latexSvgCache.set(key, dataUrl);
  while (latexSvgCache.size > MAX_LATEX_SVG_CACHE) {
    const oldest = latexSvgCache.keys().next().value;
    if (oldest === undefined) break;
    latexSvgCache.delete(oldest);
  }
}

export async function renderLatexToSvgDataUrl(latex: string, color = "#111827"): Promise<string> {
  const normalizedLatex = latex.trim();
  if (!normalizedLatex) return "";

  const key = latexCacheKey(normalizedLatex, color);
  const cached = latexSvgCache.get(key);
  if (cached !== undefined) {
    latexSvgCache.delete(key);
    latexSvgCache.set(key, cached);
    return cached;
  }

  const pending = inFlightLatexRenders.get(key);
  if (pending) return pending;

  const task = (async () => {
    await loadMathJax();
    const mathJax = window.MathJax;
    if (!mathJax?.tex2svgPromise) return fallbackSvgDataUrl(normalizedLatex, color);

    try {
      const container = await mathJax.tex2svgPromise(normalizedLatex, { display: false });
      const svg = container.querySelector("svg");
      if (!svg) return fallbackSvgDataUrl(normalizedLatex, color);
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svg.setAttribute("style", `color: ${color};`);
      const dataUrl = svgToDataUrl(svg.outerHTML);
      storeLatexSvgCache(key, dataUrl);
      return dataUrl;
    } catch {
      return fallbackSvgDataUrl(normalizedLatex, color);
    }
  })().finally(() => {
    inFlightLatexRenders.delete(key);
  });

  inFlightLatexRenders.set(key, task);
  return task;
}

function loadMathJax(): Promise<void> {
  if (window.MathJax?.tex2svgPromise) return Promise.resolve();
  if (mathJaxLoadPromise) return mathJaxLoadPromise;

  window.MathJax = {
    loader: {
      load: ["input/tex", "output/svg"],
      paths: {
        mathjax: MATHJAX_BASE_URL,
        "mathjax-newcm": MATHJAX_FONT_BASE_URL,
      },
    },
    tex: {
      packages: { "[+]": ["ams"] },
      inlineMath: [["\\(", "\\)"]],
      displayMath: [["\\[", "\\]"]],
    },
    svg: {
      fontCache: "none",
      linebreaks: { automatic: false },
    },
    options: {
      enableMenu: false,
    },
  };

  mathJaxLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${MATHJAX_COMPONENT_URL}"]`);
    const script = existing ?? document.createElement("script");
    script.src = MATHJAX_COMPONENT_URL;
    script.async = true;
    script.onload = async () => {
      try {
        await (window.MathJax?.startup?.promise ?? Promise.resolve());
        resolve();
      } catch (error) {
        reject(error);
      }
    };
    script.onerror = () => reject(new Error("Could not load local MathJax bundle."));
    if (!existing) document.head.appendChild(script);
  });

  return mathJaxLoadPromise;
}

function fallbackSvgDataUrl(text: string, color = "#111827"): string {
  const escaped = escapeXml(text);
  const width = Math.max(120, text.length * 12);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="36" viewBox="0 0 ${width} 36"><rect width="100%" height="100%" fill="white"/><text x="0" y="26" font-family="Segoe UI, Arial" font-size="24" fill="${escapeXml(color)}">${escaped}</text></svg>`;
  return svgToDataUrl(svg);
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
