// White-Label Theme Presets, Config Loader & Validation
const fs = require("fs");
const path = require("path");

const CONFIG_PATH = path.join(__dirname, "..", "white-label.config.json");

const THEME_PRESETS = {
  ember: {
    id: "ember",
    name: "Ember Dark",
    description: "Bold athletic dark theme with fiery orange accent",
    mode: "dark",
    bg: "#0b0f17",
    surface: "#121826",
    surface2: "#182132",
    border: "#243047",
    text: "#f1f5f9",
    muted: "#94a3b8",
    accent: "#f97316",
    accentHover: "#ea580c",
    radius: "12px",
  },
  "obsidian-gold": {
    id: "obsidian-gold",
    name: "Obsidian Gold",
    description: "Luxury boutique club theme with champagne gold highlights",
    mode: "dark",
    bg: "#09090b",
    surface: "#141417",
    surface2: "#1e1e24",
    border: "#2c2c35",
    text: "#fafaf9",
    muted: "#a1a1aa",
    accent: "#eab308",
    accentHover: "#ca8a04",
    radius: "10px",
  },
  emerald: {
    id: "emerald",
    name: "Emerald Pulse",
    description: "Modern wellness & cross-training aesthetic in deep slate green",
    mode: "dark",
    bg: "#07120e",
    surface: "#0d1f19",
    surface2: "#132c24",
    border: "#1f473a",
    text: "#ecfdf5",
    muted: "#86b9a6",
    accent: "#10b981",
    accentHover: "#059669",
    radius: "14px",
  },
  cobalt: {
    id: "cobalt",
    name: "Cobalt SaaS",
    description: "Crisp B2B SaaS platform theme with electric blue accent",
    mode: "dark",
    bg: "#08101f",
    surface: "#0f1b33",
    surface2: "#162544",
    border: "#233963",
    text: "#f0f9ff",
    muted: "#93a8c7",
    accent: "#3b82f6",
    accentHover: "#2563eb",
    radius: "12px",
  },
  arctic: {
    id: "arctic",
    name: "Arctic Light",
    description: "Clean high-contrast daylight theme for yoga & Pilates studios",
    mode: "light",
    bg: "#f4f6fb",
    surface: "#ffffff",
    surface2: "#eef2f7",
    border: "#d5dce6",
    text: "#0f172a",
    muted: "#475569",
    accent: "#4f46e5",
    accentHover: "#4338ca",
    radius: "14px",
  },
};

function loadDefaultWhiteLabel() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return sanitizeWhiteLabel(parsed);
  } catch {
    return sanitizeWhiteLabel({
      brandName: "XTREME",
      shortMark: "X",
      preset: "ember",
      theme: THEME_PRESETS.ember,
    });
  }
}

function saveDefaultWhiteLabel(cfg) {
  const clean = sanitizeWhiteLabel(cfg);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(clean, null, 2) + "\n", "utf8");
  return clean;
}

const safeHex = (val, fallback) =>
  typeof val === "string" && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : fallback;

const safeUrl = (val) => {
  const s = String(val || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/|\/|data:image\/(png|jpeg|jpg|webp|svg\+xml))/i.test(s)) return s;
  return "";
};

function sanitizeWhiteLabel(input = {}) {
  const presetKey = THEME_PRESETS[input.preset] ? input.preset : "ember";
  const preset = THEME_PRESETS[presetKey];
  const t = input.theme && typeof input.theme === "object" ? input.theme : {};
  const brandName = String(input.brandName || "XTREME").trim().slice(0, 60) || "XTREME";
  const shortMark = String(input.shortMark || brandName.slice(0, 1) || "X").trim().slice(0, 3).toUpperCase();

  return {
    brandName,
    shortMark,
    logoUrl: safeUrl(input.logoUrl),
    tagline: String(input.tagline || "High-Performance Gym & Fitness Management").trim().slice(0, 160),
    heroBadge: String(input.heroBadge || `${brandName.toUpperCase()} PERFORMANCE CLUB`).trim().slice(0, 80),
    heroTitle: String(input.heroTitle || "Train Harder. Track Every Class. Own Your Fitness.").trim().slice(0, 140),
    heroSubtitle: String(
      input.heroSubtitle ||
        "Member portal, live class booking, workout & diet plans, digital QR/RFID gate pass, and pro-shop POS in one deployable white-label platform."
    )
      .trim()
      .slice(0, 280),
    supportEmail: String(input.supportEmail || "hello@xtreme-gym.local").trim().slice(0, 120),
    appDomain: String(input.appDomain || "localhost:5000").trim().slice(0, 120),
    copyrightText: String(input.copyrightText || "All rights reserved.").trim().slice(0, 120),
    hidePoweredBy: Boolean(input.hidePoweredBy),
    poweredByText: String(input.poweredByText || `Powered by ${brandName}`).trim().slice(0, 100),
    preset: presetKey,
    theme: {
      mode: t.mode === "light" || t.mode === "dark" ? t.mode : preset.mode,
      bg: safeHex(t.bg, preset.bg),
      surface: safeHex(t.surface, preset.surface),
      surface2: safeHex(t.surface2, preset.surface2),
      border: safeHex(t.border, preset.border),
      text: safeHex(t.text, preset.text),
      muted: safeHex(t.muted, preset.muted),
      accent: safeHex(t.accent, preset.accent),
      accentHover: safeHex(t.accentHover, preset.accentHover),
      radius: /^\d{1,2}px$/.test(String(t.radius || "").trim()) ? String(t.radius).trim() : preset.radius,
      font: String(
        t.font || 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
      )
        .trim()
        .slice(0, 180),
      customCss: String(t.customCss || "").slice(0, 4000),
    },
  };
}

module.exports = {
  CONFIG_PATH,
  THEME_PRESETS,
  loadDefaultWhiteLabel,
  saveDefaultWhiteLabel,
  sanitizeWhiteLabel,
};
