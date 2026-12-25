#!/usr/bin/env node
// CLI White-Label Rebrand Tool
// Usage: node scripts/rebrand.js --name="Apex Club" --mark="AC" --preset="emerald" --primary="#10b981" --domain="app.apexclub.com" --email="hello@apexclub.com" --hide-powered-by=true
const fs = require("fs");
const path = require("path");
const { THEME_PRESETS, loadDefaultWhiteLabel, saveDefaultWhiteLabel } = require("../backend/whitelabel");

const args = {};
process.argv.slice(2).forEach((arg) => {
  const m = arg.match(/^--([^=]+)=(.*)$/);
  if (m) args[m[1]] = m[2];
});

const cur = loadDefaultWhiteLabel();
const presetKey = args.preset && THEME_PRESETS[args.preset] ? args.preset : cur.preset;
const preset = THEME_PRESETS[presetKey];

const next = {
  ...cur,
  brandName: args.name || cur.brandName,
  shortMark: args.mark || (args.name ? args.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() : cur.shortMark),
  logoUrl: args.logo !== undefined ? args.logo : cur.logoUrl,
  tagline: args.tagline || cur.tagline,
  supportEmail: args.email || cur.supportEmail,
  appDomain: args.domain || cur.appDomain,
  copyrightText: args.copyright || cur.copyrightText,
  hidePoweredBy: args["hide-powered-by"] !== undefined ? args["hide-powered-by"] === "true" : cur.hidePoweredBy,
  preset: presetKey,
  theme: {
    ...preset,
    accent: args.primary || (args.preset ? preset.accent : cur.theme.accent),
    accentHover: args["primary-hover"] || (args.preset ? preset.accentHover : cur.theme.accentHover),
    radius: args.radius || preset.radius,
    font: args.font || cur.theme.font,
    customCss: cur.theme.customCss || "",
  },
};

const saved = saveDefaultWhiteLabel(next);

// Update index.html default title
const htmlPath = path.join(__dirname, "..", "public", "index.html");
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, "utf8");
  fs.writeFileSync(
    htmlPath,
    html.replace(/<title>.*?<\/title>/, `<title>${saved.brandName}</title>`),
    "utf8"
  );
}

// Sync active DB if present
if (args["sync-db"] !== "false") {
  try {
    const { sqlite } = require("../backend/db");
    sqlite
      .prepare("UPDATE saas_config SET whitelabel_json = ?, updated_at = ? WHERE id = 'default'")
      .run(JSON.stringify(saved), new Date().toISOString());
    sqlite
      .prepare("UPDATE settings SET gym_name = ?, tagline = ?, email = ? WHERE id = 'default'")
      .run(saved.brandName, saved.tagline, saved.supportEmail);
  } catch {}
}

console.log(`Rebranded successfully -> ${saved.brandName} (${saved.preset}, accent: ${saved.theme.accent})`);
console.log(`Updated white-label.config.json and public/index.html.`);
