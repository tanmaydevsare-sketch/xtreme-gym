// White-Label Theme Studio, Multi-Tenant SaaS Owner Console & Deploy Center (/saas)
import { db } from "../store.js";
import { esc, money, toast, openModal } from "../utils.js";
import { applyWhiteLabelTheme, renderBrandMark, downloadJson, downloadText } from "../theme.js";

export function renderSaas(container, user, nav) {
  if (!db.hasPermission(user, "settings:manage")) {
    container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">White-Label Theme Studio & SaaS console require Super Admin permissions.</p></div>`;
    return;
  }

  let tab = "studio";
  let overview = null;
  let draft = null;

  const load = async () => {
    overview = await db.fetchSaasOverview();
    draft = structuredClone(overview.whiteLabel);
    draw();
  };

  const draw = () => {
    if (!overview) {
      container.innerHTML = `<div class="card"><p class="muted">Loading SaaS & White-Label Studio...</p></div>`;
      return;
    }
    const sym = db.getSettings().currencySymbol || "$";
    const { metrics, saasPlans, tenants, presets } = overview;

    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <div>
          <h1 style="margin:0;">White-Label Theme Studio & SaaS Console</h1>
          <p class="small muted" style="margin:4px 0 0;">Rebrand your template live, manage gym tenants, SaaS tiers, and export deployment configs</p>
        </div>
        <div class="row">
          <button class="btn btn-sm saas-tab ${tab === "studio" ? "btn-primary" : ""}" data-tab="studio">Theme Studio</button>
          <button class="btn btn-sm saas-tab ${tab === "tenants" ? "btn-primary" : ""}" data-tab="tenants">Tenants (${tenants.length})</button>
          <button class="btn btn-sm saas-tab ${tab === "plans" ? "btn-primary" : ""}" data-tab="plans">SaaS Plans (${saasPlans.length})</button>
          <button class="btn btn-sm saas-tab ${tab === "deploy" ? "btn-primary" : ""}" data-tab="deploy">Deploy & Export</button>
        </div>
      </div>

      <div class="grid grid-4" style="margin-bottom:18px;">
        <div class="kpi"><div class="kpi-label">Gym Tenants</div><div class="kpi-value">${metrics.activeTenants} / ${metrics.totalTenants}</div><div class="kpi-sub">Active workspaces</div></div>
        <div class="kpi"><div class="kpi-label">SaaS MRR</div><div class="kpi-value">${money(metrics.mrr, sym)}</div><div class="kpi-sub">Monthly recurring</div></div>
        <div class="kpi"><div class="kpi-label">Custom Domains</div><div class="kpi-value">${metrics.customDomains}</div><div class="kpi-sub">White-label hosts</div></div>
        <div class="kpi"><div class="kpi-label">Active Theme</div><div class="kpi-value" style="font-size:1.25rem;">${esc(draft.preset)}</div><div class="kpi-sub">${esc(draft.brandName)}</div></div>
      </div>

      ${tab === "studio" ? renderStudioTab(draft, presets) : ""}
      ${tab === "tenants" ? renderTenantsTab(tenants, saasPlans, presets) : ""}
      ${tab === "plans" ? renderPlansTab(saasPlans, sym) : ""}
      ${tab === "deploy" ? renderDeployTab(draft) : ""}
    `;

    container.querySelectorAll(".saas-tab").forEach((b) =>
      b.addEventListener("click", () => {
        tab = b.dataset.tab;
        draw();
      })
    );

    if (tab === "studio") mountStudioHandlers();
    if (tab === "tenants") mountTenantsHandlers();
    if (tab === "plans") mountPlansHandlers();
    if (tab === "deploy") mountDeployHandlers();
  };

  function renderStudioTab(d, presets) {
    const fonts = [
      ['Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', "Inter / System Sans"],
      ['"Space Grotesk", "Segoe UI", sans-serif', "Geometric Athletic"],
      ['"Plus Jakarta Sans", "Segoe UI", sans-serif', "Modern SaaS Sans"],
      ['Georgia, "Times New Roman", serif', "Editorial Luxury Serif"],
    ];
    return `
      <div class="grid" style="grid-template-columns:1.45fr 1fr;gap:18px;align-items:start;">
        <div class="card">
          <div class="card-header">
            <h3>Brand Presets (Instant Preview)</h3>
            <button type="button" class="btn btn-sm" id="wl-reset-btn">Reset Preset</button>
          </div>
          <div class="preset-grid" style="margin-bottom:18px;">
            ${presets.map((p) => `
              <button type="button" class="preset-card ${d.preset === p.id ? "active" : ""}" data-preset="${esc(p.id)}">
                <div class="row space-between">
                  <span class="swatch-pair">
                    <i style="background:${esc(p.bg)};border:1px solid ${esc(p.border)};"></i>
                    <i style="background:${esc(p.accent)};"></i>
                  </span>
                  <span class="badge">${esc(p.mode)}</span>
                </div>
                <strong>${esc(p.name)}</strong>
              </button>`).join("")}
          </div>

          <form id="wl-form">
            <div class="grid grid-2">
              <div class="field"><label>Brand Name</label><input class="input" name="brandName" value="${esc(d.brandName)}" required /></div>
              <div class="field"><label>Short Mark (1-3 chars)</label><input class="input" name="shortMark" maxlength="3" value="${esc(d.shortMark)}" required /></div>
              <div class="field"><label>Logo URL (optional)</label><input class="input" name="logoUrl" placeholder="https://.../logo.png" value="${esc(d.logoUrl || "")}" /></div>
              <div class="field"><label>App Domain</label><input class="input" name="appDomain" value="${esc(d.appDomain || "")}" /></div>
              <div class="field"><label>Tagline</label><input class="input" name="tagline" value="${esc(d.tagline || "")}" /></div>
              <div class="field"><label>Support Email</label><input class="input" type="email" name="supportEmail" value="${esc(d.supportEmail || "")}" /></div>
            </div>
            <div class="grid grid-2">
              <div class="field"><label>Hero Badge</label><input class="input" name="heroBadge" value="${esc(d.heroBadge || "")}" /></div>
              <div class="field"><label>Copyright Footer</label><input class="input" name="copyrightText" value="${esc(d.copyrightText || "")}" /></div>
            </div>
            <div class="field"><label>Hero Headline</label><input class="input" name="heroTitle" value="${esc(d.heroTitle || "")}" /></div>
            <div class="field"><label>Hero Subheadline</label><textarea class="input" name="heroSubtitle" rows="2">${esc(d.heroSubtitle || "")}</textarea></div>

            <div class="grid grid-3">
              <div class="field"><label>Primary Accent</label><div class="color-row"><input type="color" data-c="accent" value="${esc(d.theme.accent)}" /><input class="input" name="accent" value="${esc(d.theme.accent)}" /></div></div>
              <div class="field"><label>Background</label><div class="color-row"><input type="color" data-c="bg" value="${esc(d.theme.bg)}" /><input class="input" name="bg" value="${esc(d.theme.bg)}" /></div></div>
              <div class="field"><label>Surface Card</label><div class="color-row"><input type="color" data-c="surface" value="${esc(d.theme.surface)}" /><input class="input" name="surface" value="${esc(d.theme.surface)}" /></div></div>
            </div>
            <div class="grid grid-3">
              <div class="field"><label>Border Radius</label><select name="radius">${["6px", "10px", "12px", "14px", "18px"].map((r) => `<option value="${r}" ${d.theme.radius === r ? "selected" : ""}>${r}</option>`).join("")}</select></div>
              <div class="field"><label>Font Family</label><select name="font">${fonts.map(([v, l]) => `<option value="${esc(v)}" ${d.theme.font === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
              <div class="field" style="justify-content:center;"><label class="row small" style="margin-top:20px;"><input type="checkbox" name="hidePoweredBy" ${d.hidePoweredBy ? "checked" : ""} /> Hide Powered By</label></div>
            </div>
            <div class="field"><label>Custom CSS Override (White-Label Injection)</label><textarea class="input" name="customCss" rows="3" placeholder="/* e.g. .hero { border-width: 2px; } */">${esc(d.theme.customCss || "")}</textarea></div>
            <div class="row">
              <button type="submit" class="btn btn-primary" style="flex:1;">Save & Publish White-Label Theme</button>
              <button type="button" class="btn" id="wl-export-btn">Export JSON</button>
              <label class="btn" style="cursor:pointer;">Import JSON<input type="file" id="wl-import-file" accept=".json" hidden /></label>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3>Live Brand Preview</h3><span class="badge badge-accent">${esc(d.theme.mode)}</span></div>
          <div class="wl-preview" style="background:${esc(d.theme.bg)};border:1px solid ${esc(d.theme.border)};border-radius:${esc(d.theme.radius)};color:${esc(d.theme.text)};">
            <div class="row space-between" style="padding:12px 14px;border-bottom:1px solid ${esc(d.theme.border)};background:${esc(d.theme.surface)};">
              <div class="brand" style="font-size:0.95rem;">
                ${renderBrandMark(d)}
                <span>${esc(d.brandName)}</span>
              </div>
              <span class="badge" style="background:${esc(d.theme.accent)};color:#fff;border:none;">Live</span>
            </div>
            <div style="padding:18px;">
              <span class="badge" style="color:${esc(d.theme.accent)};border-color:${esc(d.theme.accent)};">${esc(d.heroBadge)}</span>
              <h3 style="margin:10px 0 6px;font-size:1.15rem;">${esc(d.heroTitle)}</h3>
              <p style="margin:0 0 14px;font-size:0.84rem;color:${esc(d.theme.muted)};">${esc(d.heroSubtitle)}</p>
              <button type="button" class="btn btn-sm" style="background:${esc(d.theme.accent)};color:#fff;border:none;">Start Membership</button>
            </div>
            <div style="padding:10px 14px;border-top:1px solid ${esc(d.theme.border)};font-size:0.75rem;color:${esc(d.theme.muted)};">
              &copy; ${new Date().getFullYear()} ${esc(d.brandName)}. ${esc(d.copyrightText)} ${d.hidePoweredBy ? "" : `&bull; ${esc(d.poweredByText)}`}
            </div>
          </div>
          <p class="small muted" style="margin-top:12px;">Changes update CSS variables, the sidebar brand mark, page title, and inline SVG favicon across the entire application immediately.</p>
        </div>
      </div>
    `;
  }

  function renderTenantsTab(tenants, saasPlans) {
    return `
      <div class="card table-wrap">
        <div class="card-header">
          <h3>Provisioned Gym Tenants (${tenants.length})</h3>
          <button class="btn btn-sm btn-primary" id="add-tenant-btn">+ Provision Gym Tenant</button>
        </div>
        <table>
          <thead><tr><th>Workspace</th><th>Slug / Preview</th><th>Owner</th><th>SaaS Plan</th><th>Domain</th><th>Theme</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${tenants.map((t) => {
              const sp = saasPlans.find((p) => p.id === t.saasPlanId);
              return `<tr>
                <td><strong>${esc(t.name)}</strong></td>
                <td><a href="/?tenant=${esc(t.slug)}" target="_blank" rel="noopener"><code>/?tenant=${esc(t.slug)}</code></a></td>
                <td class="small">${esc(t.ownerName)}<div class="muted">${esc(t.ownerEmail)}</div></td>
                <td><span class="badge">${esc(sp?.name || "Custom")}</span></td>
                <td class="small">${esc(t.customDomain || "—")}</td>
                <td><span class="badge badge-accent">${esc(t.whiteLabel?.preset || "ember")}</span></td>
                <td><span class="badge ${t.status === "Active" ? "badge-ok" : "badge-warn"}">${esc(t.status)}</span></td>
                <td class="row">
                  <button class="btn btn-sm toggle-tenant" data-id="${esc(t.id)}">${t.status === "Active" ? "Suspend" : "Activate"}</button>
                  ${t.id !== "t_flagship" ? `<button class="btn btn-sm btn-danger del-tenant" data-id="${esc(t.id)}">&times;</button>` : `<span class="small muted">Flagship</span>`}
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderPlansTab(saasPlans, sym) {
    return `
      <div class="row space-between" style="margin-bottom:14px;">
        <h3 style="margin:0;">SaaS Subscription Tiers (Sold to Gym Owners)</h3>
        <button class="btn btn-sm btn-primary" id="add-sp-btn">+ New SaaS Plan</button>
      </div>
      <div class="grid grid-3">
        ${saasPlans.map((p) => `
          <div class="card">
            <div class="row space-between"><strong>${esc(p.name)}</strong><span class="badge ${p.whiteLabelEnabled ? "badge-accent" : ""}">${p.whiteLabelEnabled ? "White-Label" : "Standard"}</span></div>
            <div class="kpi-value" style="margin:10px 0;">${money(p.price, sym)}<span class="small muted">/${esc(p.interval)}</span></div>
            <p class="small muted">${esc(p.description)}</p>
            <div class="small" style="margin-bottom:10px;">
              <div>Members: <strong>${p.maxMembers < 0 ? "Unlimited" : p.maxMembers}</strong></div>
              <div>Locations: <strong>${p.maxLocations < 0 ? "Unlimited" : p.maxLocations}</strong></div>
              <div>Custom Domain: <strong>${p.customDomainEnabled ? "Included" : "—"}</strong></div>
            </div>
            <button class="btn btn-sm btn-danger del-sp" data-id="${esc(p.id)}">Delete Plan</button>
          </div>`).join("")}
      </div>
    `;
  }

  function renderDeployTab(d) {
    const cliCmd = `node scripts/rebrand.js --name="${d.brandName}" --mark="${d.shortMark}" --preset="${d.preset}" --primary="${d.theme.accent}" --domain="${d.appDomain}" --email="${d.supportEmail}" --hide-powered-by=${d.hidePoweredBy}`;
    return `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>CodeCanyon Template Packaging</h3></div>
          <p class="small muted">Ship this project as a turnkey white-label SaaS template. All assets, Dockerfile, Render Blueprint, Firebase Cloud Functions, Web Setup Wizard, and standalone HTML docs are bundled.</p>
          <pre class="code-box">npm run package</pre>
          <p class="small muted">Generates <code>dist/xtreme-whitelabel-saas-codecanyon.zip</code> containing <code>app/</code> + <code>documentation/</code>.</p>
          <div class="row" style="margin-top:12px;">
            <button class="btn btn-primary btn-sm" id="dl-wl-cfg">Download white-label.config.json</button>
            <button class="btn btn-sm" id="dl-env-cfg">Download .env</button>
            <a class="btn btn-sm" href="/install" data-link="/install">Open Setup Wizard</a>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>CLI One-Command White-Label Rebrand</h3></div>
          <p class="small muted">Convert your source deployment into <strong>${esc(d.brandName)}</strong> automatically:</p>
          <pre class="code-box">${esc(cliCmd)}</pre>
          <h4 style="margin:14px 0 6px;">Deployment Targets</h4>
          <ul class="small muted" style="margin:0;padding-left:18px;">
            <li><strong>Docker VPS:</strong> <code>docker compose up -d --build</code></li>
            <li><strong>Render.com:</strong> Push repo & connect <code>render.yaml</code> blueprint</li>
            <li><strong>Firebase:</strong> Update <code>.firebaserc</code> & run <code>firebase deploy</code></li>
            <li><strong>Node 22+:</strong> <code>npm start</code> (zero external dependencies)</li>
          </ul>
        </div>
      </div>
    `;
  }

  function mountStudioHandlers() {
    container.querySelectorAll(".preset-card").forEach((b) =>
      b.addEventListener("click", () => {
        const p = overview.presets.find((x) => x.id === b.dataset.preset);
        if (!p) return;
        draft.preset = p.id;
        draft.theme = { ...draft.theme, ...p };
        applyWhiteLabelTheme(draft);
        draw();
      })
    );

    container.querySelectorAll("[data-c]").forEach((picker) => {
      picker.addEventListener("input", (e) => {
        const key = picker.dataset.c;
        draft.theme[key] = e.target.value;
        if (key === "accent") draft.theme.accentHover = e.target.value;
        const txt = container.querySelector(`input[name='${key}']`);
        if (txt) txt.value = e.target.value;
        applyWhiteLabelTheme(draft);
      });
    });

    document.getElementById("wl-reset-btn")?.addEventListener("click", async () => {
      try {
        const res = await db.resetWhiteLabel(draft.preset);
        draft = structuredClone(res.whiteLabel);
        overview.whiteLabel = structuredClone(res.whiteLabel);
        applyWhiteLabelTheme(draft);
        toast("Theme reset to preset defaults");
        draw();
      } catch (err) { toast(err.message, "error"); }
    });

    document.getElementById("wl-export-btn")?.addEventListener("click", () => {
      downloadJson(`${draft.brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "theme"}-whitelabel.json`, draft);
      toast("Exported white-label theme JSON");
    });

    document.getElementById("wl-import-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const saved = await db.saveWhiteLabel(parsed.config || parsed);
        draft = structuredClone(saved.whiteLabel);
        overview.whiteLabel = structuredClone(saved.whiteLabel);
        applyWhiteLabelTheme(draft);
        toast("Imported & applied white-label theme!");
        draw();
      } catch (err) { toast(`Import failed: ${err.message}`, "error"); }
    });

    document.getElementById("wl-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await db.saveWhiteLabel({
          brandName: fd.get("brandName"),
          shortMark: fd.get("shortMark"),
          logoUrl: fd.get("logoUrl"),
          appDomain: fd.get("appDomain"),
          tagline: fd.get("tagline"),
          supportEmail: fd.get("supportEmail"),
          heroBadge: fd.get("heroBadge"),
          copyrightText: fd.get("copyrightText"),
          heroTitle: fd.get("heroTitle"),
          heroSubtitle: fd.get("heroSubtitle"),
          hidePoweredBy: fd.get("hidePoweredBy") === "on",
          preset: draft.preset,
          theme: {
            ...draft.theme,
            accent: fd.get("accent"),
            accentHover: fd.get("accent"),
            bg: fd.get("bg"),
            surface: fd.get("surface"),
            radius: fd.get("radius"),
            font: fd.get("font"),
            customCss: fd.get("customCss"),
          },
        });
        draft = structuredClone(res.whiteLabel);
        overview.whiteLabel = structuredClone(res.whiteLabel);
        applyWhiteLabelTheme(draft);
        toast("White-label theme saved & live!");
        nav("/saas");
      } catch (err) { toast(err.message, "error"); }
    });
  }

  function mountTenantsHandlers() {
    document.getElementById("add-tenant-btn")?.addEventListener("click", () => {
      openModal(
        "Provision New White-Label Gym Tenant",
        `<form id="t-form">
          <div class="grid grid-2">
            <div class="field"><label>Gym Name</label><input class="input" name="name" required placeholder="Apex Athletics" /></div>
            <div class="field"><label>URL Slug</label><input class="input" name="slug" required placeholder="apex" /></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Owner Name</label><input class="input" name="ownerName" required /></div>
            <div class="field"><label>Owner Email</label><input class="input" type="email" name="ownerEmail" required /></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>SaaS Plan</label><select name="saasPlanId">${overview.saasPlans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
            <div class="field"><label>Default Theme</label><select name="preset">${overview.presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
          </div>
          <div class="field"><label>Custom Domain</label><input class="input" name="customDomain" placeholder="app.apexathletics.com" /></div>
          <button type="submit" class="btn btn-primary btn-block">Provision Tenant Workspace</button>
        </form>`,
        ({ close }) => {
          document.getElementById("t-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.createTenant({
                name: fd.get("name"), slug: fd.get("slug"), ownerName: fd.get("ownerName"),
                ownerEmail: fd.get("ownerEmail"), saasPlanId: fd.get("saasPlanId"),
                preset: fd.get("preset"), customDomain: fd.get("customDomain"),
              });
              close(); toast("Tenant provisioned!"); await load();
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    container.querySelectorAll(".toggle-tenant").forEach((b) =>
      b.addEventListener("click", async () => {
        const t = overview.tenants.find((x) => x.id === b.dataset.id);
        if (!t) return;
        try {
          await db.updateTenant(t.id, { status: t.status === "Active" ? "Suspended" : "Active" });
          toast(`Tenant ${t.name} updated`);
          await load();
        } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-tenant").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.deleteTenant(b.dataset.id); toast("Tenant removed", "warn"); await load(); } catch (err) { toast(err.message, "error"); }
      })
    );
  }

  function mountPlansHandlers() {
    document.getElementById("add-sp-btn")?.addEventListener("click", () => {
      openModal(
        "Create SaaS Subscription Tier",
        `<form id="sp-form">
          <div class="field"><label>Tier Name</label><input class="input" name="name" required placeholder="Agency Unlimited" /></div>
          <div class="grid grid-2">
            <div class="field"><label>Monthly Price</label><input class="input" type="number" step="0.01" name="price" value="149" required /></div>
            <div class="field"><label>Max Members (-1 = Unlimited)</label><input class="input" type="number" name="maxMembers" value="-1" required /></div>
          </div>
          <div class="field"><label>Description</label><input class="input" name="description" required /></div>
          <div class="row" style="margin-bottom:12px;">
            <label class="row small"><input type="checkbox" name="whiteLabelEnabled" checked /> White-Label Theme</label>
            <label class="row small"><input type="checkbox" name="customDomainEnabled" checked /> Custom Domain</label>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Create SaaS Plan</button>
        </form>`,
        ({ close }) => {
          document.getElementById("sp-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.createSaasPlan({
                name: fd.get("name"), price: Number(fd.get("price")), maxMembers: Number(fd.get("maxMembers")),
                maxLocations: -1, description: fd.get("description"),
                whiteLabelEnabled: fd.get("whiteLabelEnabled") === "on",
                customDomainEnabled: fd.get("customDomainEnabled") === "on",
              });
              close(); toast("SaaS plan created"); await load();
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    container.querySelectorAll(".del-sp").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.deleteSaasPlan(b.dataset.id); toast("SaaS plan deleted", "warn"); await load(); } catch (err) { toast(err.message, "error"); }
      })
    );
  }

  function mountDeployHandlers() {
    document.getElementById("dl-wl-cfg")?.addEventListener("click", () => {
      downloadJson("white-label.config.json", draft);
      toast("Downloaded white-label.config.json");
    });
    document.getElementById("dl-env-cfg")?.addEventListener("click", () => {
      const env = `PORT=5000\nXTREME_TOKEN_SECRET=replace-with-strong-64-char-random-secret\nXTREME_DB_PATH=./data/xtreme.sqlite\nINSTALLER_LOCK=true\n`;
      downloadText(".env", env);
      toast("Downloaded production .env template");
    });
  }

  draw();
  load().catch((err) => {
    container.innerHTML = `<div class="card"><h2>Error loading SaaS Console</h2><p class="muted">${esc(err.message)}</p></div>`;
  });
}
