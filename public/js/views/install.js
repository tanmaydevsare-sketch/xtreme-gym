// Interactive CodeCanyon-style Web Setup Wizard (/install)
import { db } from "../store.js";
import { esc, toast } from "../utils.js";
import { applyWhiteLabelTheme, renderBrandMark } from "../theme.js";

export function renderInstallWizard(root, nav) {
  const state = db.getState();
  const wl = state.whiteLabel || {};
  const presets = state.presets || [];
  let draft = {
    brandName: wl.brandName || "XTREME",
    shortMark: wl.shortMark || "X",
    logoUrl: wl.logoUrl || "",
    tagline: wl.tagline || "High-Performance Gym & Fitness Management",
    supportEmail: wl.supportEmail || "hello@yourgym.com",
    appDomain: wl.appDomain || window.location.host,
    hidePoweredBy: Boolean(wl.hidePoweredBy),
    preset: wl.preset || "ember",
    theme: { ...(wl.theme || {}) },
    adminEmail: "admin@xtreme.local",
    adminPassword: "",
  };

  const draw = () => {
    root.innerHTML = `
      <div class="container" style="max-width:860px;padding-top:34px;">
        <div class="row space-between" style="margin-bottom:18px;">
          <a class="brand" href="/" data-link="/">
            ${renderBrandMark(draft)}
            <span>${esc(draft.brandName)} Setup Wizard</span>
          </a>
          <a class="btn btn-sm" href="/" data-link="/">Back to Site</a>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <span class="badge badge-accent">WHITE-LABEL INSTALLER</span>
              <h1 style="margin:8px 0 4px;">Configure & Deploy Your SaaS Brand</h1>
              <p class="small muted" style="margin:0;">Rebrand the entire frontend, member portal, POS, dynamic favicon, and email identity in one step.</p>
            </div>
          </div>

          <form id="install-form">
            <h3 style="margin:10px 0;">1. Brand Identity</h3>
            <div class="grid grid-2">
              <div class="field"><label>Brand / SaaS Name</label><input class="input" name="brandName" value="${esc(draft.brandName)}" required /></div>
              <div class="field"><label>Short Monogram (1-3 chars)</label><input class="input" name="shortMark" maxlength="3" value="${esc(draft.shortMark)}" required /></div>
              <div class="field"><label>Tagline</label><input class="input" name="tagline" value="${esc(draft.tagline)}" /></div>
              <div class="field"><label>Logo Image URL (Optional)</label><input class="input" name="logoUrl" placeholder="https://.../logo.png" value="${esc(draft.logoUrl)}" /></div>
              <div class="field"><label>Support Email</label><input class="input" type="email" name="supportEmail" value="${esc(draft.supportEmail)}" required /></div>
              <div class="field"><label>App Domain</label><input class="input" name="appDomain" value="${esc(draft.appDomain)}" /></div>
            </div>

            <h3 style="margin:18px 0 10px;">2. White-Label Theme Preset & Accent</h3>
            <div class="preset-grid" style="margin-bottom:14px;">
              ${presets.map((p) => `
                <button type="button" class="preset-card ${draft.preset === p.id ? "active" : ""}" data-preset="${esc(p.id)}">
                  <div class="row space-between">
                    <span class="swatch-pair">
                      <i style="background:${esc(p.bg)};border:1px solid ${esc(p.border)};"></i>
                      <i style="background:${esc(p.accent)};"></i>
                    </span>
                    <span class="badge">${esc(p.mode)}</span>
                  </div>
                  <strong>${esc(p.name)}</strong>
                  <span class="small muted">${esc(p.description)}</span>
                </button>`).join("")}
            </div>

            <div class="grid grid-3" style="margin-bottom:12px;">
              <div class="field">
                <label>Primary Accent Color</label>
                <div class="color-row">
                  <input type="color" id="inst-accent-color" value="${esc(draft.theme.accent || "#f97316")}" />
                  <input class="input" name="accent" id="inst-accent-text" value="${esc(draft.theme.accent || "#f97316")}" />
                </div>
              </div>
              <div class="field">
                <label>Corner Radius</label>
                <select name="radius">
                  ${["6px", "10px", "12px", "14px", "18px"].map((r) => `<option value="${r}" ${draft.theme.radius === r ? "selected" : ""}>${r}</option>`).join("")}
                </select>
              </div>
              <div class="field" style="justify-content:center;">
                <label class="row small" style="margin-top:20px;cursor:pointer;">
                  <input type="checkbox" name="hidePoweredBy" ${draft.hidePoweredBy ? "checked" : ""} />
                  Hide "Powered by" footer badge
                </label>
              </div>
            </div>

            <h3 style="margin:18px 0 10px;">3. Super Admin Login (Optional Update)</h3>
            <p class="small muted" style="margin-top:0;">Leave password blank to keep your existing admin credentials (default demo: <code>admin@xtreme.local</code> / <code>xtreme123</code>).</p>
            <div class="grid grid-2">
              <div class="field"><label>Admin Email</label><input class="input" type="email" name="adminEmail" value="${esc(draft.adminEmail)}" /></div>
              <div class="field"><label>New Admin Password (optional)</label><input class="input" type="password" name="adminPassword" placeholder="Keep current password" /></div>
            </div>

            <div class="row" style="margin-top:18px;">
              <button type="submit" class="btn btn-primary" style="flex:1;">Apply White-Label Brand & Launch</button>
              <a class="btn" href="/login" data-link="/login">Skip to Sign In</a>
            </div>
          </form>
        </div>
      </div>
    `;

    root.querySelectorAll(".preset-card").forEach((b) =>
      b.addEventListener("click", () => {
        const p = presets.find((x) => x.id === b.dataset.preset);
        if (!p) return;
        draft.preset = p.id;
        draft.theme = { ...draft.theme, ...p };
        applyWhiteLabelTheme(draft);
        draw();
      })
    );

    const colInp = document.getElementById("inst-accent-color");
    const txtInp = document.getElementById("inst-accent-text");
    colInp?.addEventListener("input", (e) => {
      draft.theme.accent = e.target.value;
      draft.theme.accentHover = e.target.value;
      if (txtInp) txtInp.value = e.target.value;
      applyWhiteLabelTheme(draft);
    });
    txtInp?.addEventListener("input", (e) => {
      if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
        draft.theme.accent = e.target.value;
        draft.theme.accentHover = e.target.value;
        if (colInp) colInp.value = e.target.value;
        applyWhiteLabelTheme(draft);
      }
    });

    document.getElementById("install-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await db.runInstaller({
          brandName: fd.get("brandName"),
          shortMark: fd.get("shortMark"),
          logoUrl: fd.get("logoUrl"),
          tagline: fd.get("tagline"),
          supportEmail: fd.get("supportEmail"),
          appDomain: fd.get("appDomain"),
          hidePoweredBy: fd.get("hidePoweredBy") === "on",
          preset: draft.preset,
          theme: {
            ...draft.theme,
            accent: fd.get("accent"),
            accentHover: fd.get("accent"),
            radius: fd.get("radius"),
          },
          adminEmail: fd.get("adminEmail"),
          adminPassword: fd.get("adminPassword"),
        });
        applyWhiteLabelTheme(res.whiteLabel);
        toast(`Rebranded & installed as ${res.whiteLabel.brandName}!`);
        nav("/");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  };

  draw();
}
