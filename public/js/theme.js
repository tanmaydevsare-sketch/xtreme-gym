// Live White-Label Theme Engine: applies CSS design tokens, dynamic favicon, title & custom CSS
import { esc } from "./utils.js";

export function applyWhiteLabelTheme(wl) {
  if (!wl) return;
  const root = document.documentElement;
  const t = wl.theme || {};

  if (t.bg) root.style.setProperty("--bg", t.bg);
  if (t.surface) root.style.setProperty("--surface", t.surface);
  if (t.surface2) root.style.setProperty("--surface-2", t.surface2);
  if (t.border) root.style.setProperty("--border", t.border);
  if (t.text) root.style.setProperty("--text", t.text);
  if (t.muted) root.style.setProperty("--muted", t.muted);
  if (t.accent) root.style.setProperty("--accent", t.accent);
  if (t.accentHover) root.style.setProperty("--accent-hover", t.accentHover);
  if (t.radius) root.style.setProperty("--radius", t.radius);
  if (t.font) root.style.setProperty("--font-sans", t.font);

  root.dataset.themeMode = t.mode === "light" ? "light" : "dark";
  document.title = wl.brandName || "XTREME";

  // Dynamic inline SVG favicon matching brand mark & accent color
  const mark = String(wl.shortMark || wl.brandName?.[0] || "X").slice(0, 2).toUpperCase();
  const accent = t.accent || "#f97316";
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='${accent}'/><text x='16' y='22' text-anchor='middle' font-family='Arial' font-weight='900' font-size='16' fill='white'>${mark.replace(/[<>&'"]/g, "")}</text></svg>`;
  let link = document.querySelector("link[rel='icon']");
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/svg+xml";
    document.head.appendChild(link);
  }
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  // Optional custom CSS override
  let styleEl = document.getElementById("wl-custom-css");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "wl-custom-css";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = String(t.customCss || "");
}

export function renderBrandMark(wl) {
  if (wl?.logoUrl) {
    return `<img class="brand-logo-img" src="${esc(wl.logoUrl)}" alt="${esc(wl.brandName || "Brand")}" />`;
  }
  return `<span class="brand-mark">${esc(wl?.shortMark || (wl?.brandName || "X").slice(0, 1).toUpperCase())}</span>`;
}

export function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
