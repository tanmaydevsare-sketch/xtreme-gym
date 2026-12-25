// White-Label Theme Studio, Multi-Tenant SaaS & Web Installer routes
const { sqlite, withTx, jparse } = require("./db");
const { uid, genMemberCode, hashPassword, createSessionToken, hasPermission, mapUser, dispatchNotification, writeAudit } = require("./auth");
const {
  THEME_PRESETS,
  loadDefaultWhiteLabel,
  saveDefaultWhiteLabel,
  sanitizeWhiteLabel,
} = require("./whitelabel");

function getSaasConfigRow() {
  let row = sqlite.prepare("SELECT * FROM saas_config WHERE id = 'default'").get();
  if (!row) {
    const wl = loadDefaultWhiteLabel();
    const now = new Date().toISOString();
    sqlite
      .prepare("INSERT INTO saas_config (id, installed, whitelabel_json, updated_at) VALUES ('default', 1, ?, ?)")
      .run(JSON.stringify(wl), now);
    row = sqlite.prepare("SELECT * FROM saas_config WHERE id = 'default'").get();
  }
  return row;
}

function getActiveWhiteLabel(reqUrl = "", reqHeaders = {}) {
  const cfgRow = getSaasConfigRow();
  const base = sanitizeWhiteLabel(jparse(cfgRow.whitelabel_json, loadDefaultWhiteLabel()));
  let tenantSlug = "";

  try {
    const u = new URL(reqUrl || "/", "http://localhost");
    tenantSlug = (u.searchParams.get("tenant") || reqHeaders["x-tenant-slug"] || "").trim().toLowerCase();
  } catch {}

  let activeTenant = null;
  if (tenantSlug) {
    const tRow = sqlite.prepare("SELECT * FROM tenants WHERE LOWER(slug) = ? AND status = 'Active'").get(tenantSlug);
    if (tRow) {
      activeTenant = mapTenant(tRow);
      return {
        installed: Boolean(cfgRow.installed),
        whiteLabel: sanitizeWhiteLabel({ ...base, ...activeTenant.whiteLabel }),
        tenant: activeTenant,
      };
    }
  }

  return {
    installed: Boolean(cfgRow.installed),
    whiteLabel: base,
    tenant: null,
  };
}

function mapSaasPlan(r) {
  return {
    id: r.id,
    name: r.name,
    price: Number(r.price),
    interval: r.interval || "month",
    maxMembers: Number(r.max_members),
    maxLocations: Number(r.max_locations),
    whiteLabelEnabled: Boolean(r.white_label_enabled),
    customDomainEnabled: Boolean(r.custom_domain_enabled),
    active: Boolean(r.active),
    features: jparse(r.features_json, []),
    description: r.description || "",
    createdAt: r.created_at,
  };
}

function mapTenant(r) {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    ownerName: r.owner_name || "",
    ownerEmail: r.owner_email,
    saasPlanId: r.saas_plan_id,
    status: r.status || "Active",
    customDomain: r.custom_domain || "",
    whiteLabel: sanitizeWhiteLabel(jparse(r.whitelabel_json, {})),
    createdAt: r.created_at,
  };
}

function seedSaasDefaults(forceReset = false) {
  const now = new Date().toISOString();
  const baseWl = loadDefaultWhiteLabel();

  if (forceReset || !sqlite.prepare("SELECT id FROM saas_config WHERE id = 'default'").get()) {
    sqlite.prepare("DELETE FROM saas_config WHERE id = 'default'").run();
    sqlite
      .prepare("INSERT INTO saas_config (id, installed, whitelabel_json, updated_at) VALUES ('default', 1, ?, ?)")
      .run(JSON.stringify(baseWl), now);
  }

  const spCnt = sqlite.prepare("SELECT COUNT(*) AS c FROM saas_plans").get().c;
  if (forceReset || spCnt === 0) {
    if (forceReset) sqlite.exec("DELETE FROM saas_plans;");
    const ins = sqlite.prepare(`
      INSERT INTO saas_plans (id, name, price, interval, max_members, max_locations, white_label_enabled, custom_domain_enabled, active, features_json, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    ins.run(
      "sp_starter",
      "Starter Studio",
      49,
      "month",
      150,
      1,
      0,
      0,
      JSON.stringify(["Up to 150 members", "1 studio location", "Class booking & QR pass", "POS & Pro Shop"]),
      "Perfect for boutique studios and independent coaches launching fast.",
      now
    );
    ins.run(
      "sp_growth",
      "Growth Club",
      99,
      "month",
      750,
      3,
      1,
      0,
      JSON.stringify(["Up to 750 members", "3 locations", "Custom brand logo & colors", "GateCloud RFID webhooks"]),
      "Full white-label theme studio for expanding multi-studio clubs.",
      now
    );
    ins.run(
      "sp_enterprise",
      "Enterprise White-Label",
      199,
      "month",
      -1,
      -1,
      1,
      1,
      JSON.stringify(["Unlimited members & locations", "Custom domain + zero branding", "Dedicated Theme Studio & CSS", "Full API & source template license"]),
      "Agency & franchise tier with complete white-label ownership.",
      now
    );
  }

  const tCnt = sqlite.prepare("SELECT COUNT(*) AS c FROM tenants").get().c;
  if (forceReset || tCnt === 0) {
    if (forceReset) sqlite.exec("DELETE FROM tenants;");
    const insT = sqlite.prepare(`
      INSERT INTO tenants (id, slug, name, owner_name, owner_email, saas_plan_id, status, custom_domain, whitelabel_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insT.run(
      "t_flagship",
      baseWl.brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "xtreme",
      baseWl.brandName,
      "Ava Sterling",
      baseWl.supportEmail,
      "sp_enterprise",
      "Active",
      baseWl.appDomain,
      JSON.stringify(baseWl),
      now
    );
    const emeraldWl = sanitizeWhiteLabel({
      brandName: "Verdant Athletics",
      shortMark: "VA",
      tagline: "Functional Strength & Recovery Studio",
      heroBadge: "VERDANT PERFORMANCE CLUB",
      heroTitle: "Move Better. Build Lasting Strength.",
      heroSubtitle: "Boutique conditioning classes, personalized nutrition, and seamless studio access.",
      supportEmail: "hello@verdant.example",
      appDomain: "verdant.example",
      hidePoweredBy: true,
      preset: "emerald",
      theme: THEME_PRESETS.emerald,
    });
    insT.run(
      "t_verdant",
      "verdant",
      "Verdant Athletics",
      "Devon Brooks",
      "devon@verdant.example",
      "sp_growth",
      "Active",
      "app.verdant.example",
      JSON.stringify(emeraldWl),
      now
    );
  }
}

function slugifyTenant(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function handleSaasRoute(req, res, method, urlPath, body, authCtx) {
  // Public: Active White-Label Config + Presets + SaaS Plans
  if (method === "GET" && urlPath === "/api/whitelabel") {
    const resolved = getActiveWhiteLabel(req.url, req.headers);
    const saasPlans = sqlite.prepare("SELECT * FROM saas_plans WHERE active = 1 ORDER BY price ASC").all().map(mapSaasPlan);
    return res.json(200, {
      ...resolved,
      presets: Object.values(THEME_PRESETS),
      saasPlans,
    });
  }

  // Public: Installer status
  if (method === "GET" && urlPath === "/api/install/status") {
    const cfg = getSaasConfigRow();
    return res.json(200, {
      installed: Boolean(cfg.installed),
      whiteLabel: sanitizeWhiteLabel(jparse(cfg.whitelabel_json, loadDefaultWhiteLabel())),
      presets: Object.values(THEME_PRESETS),
    });
  }

  // Public or Admin: Run CodeCanyon Web Setup Wizard
  if (method === "POST" && urlPath === "/api/install/run") {
    const isAdmin = authCtx && (authCtx.userRow.is_super_admin || hasPermission(authCtx.userRow, "settings:manage"));
    const cfgRow = getSaasConfigRow();
    if (cfgRow.installed && process.env.INSTALLER_LOCK === "true" && !isAdmin) {
      return res.json(403, { error: "Installer is locked in production. Sign in as Super Admin to reconfigure." });
    }

    const nextWl = sanitizeWhiteLabel({
      brandName: body.brandName,
      shortMark: body.shortMark,
      logoUrl: body.logoUrl,
      tagline: body.tagline,
      heroBadge: body.heroBadge,
      heroTitle: body.heroTitle,
      heroSubtitle: body.heroSubtitle,
      supportEmail: body.supportEmail,
      appDomain: body.appDomain,
      copyrightText: body.copyrightText,
      hidePoweredBy: body.hidePoweredBy,
      poweredByText: body.poweredByText,
      preset: body.preset,
      theme: body.theme,
    });

    const now = new Date().toISOString();
    let adminToken = null;
    let adminUser = null;

    withTx(() => {
      sqlite
        .prepare("UPDATE saas_config SET installed = 1, whitelabel_json = ?, updated_at = ? WHERE id = 'default'")
        .run(JSON.stringify(nextWl), now);
      sqlite
        .prepare("UPDATE settings SET gym_name = ?, tagline = ?, email = ? WHERE id = 'default'")
        .run(nextWl.brandName, nextWl.tagline, nextWl.supportEmail);

      // Update flagship tenant branding to match setup wizard
      sqlite
        .prepare("UPDATE tenants SET name = ?, whitelabel_json = ?, custom_domain = ? WHERE id = 't_flagship'")
        .run(nextWl.brandName, JSON.stringify(nextWl), nextWl.appDomain);

      // Optional: update primary admin credentials during initial setup
      const adminEmail = String(body.adminEmail || "").trim().toLowerCase();
      const adminPassword = String(body.adminPassword || "");
      if (adminEmail && adminPassword.length >= 4 && (!cfgRow.installed || isAdmin)) {
        const curAdmin = sqlite.prepare("SELECT * FROM users WHERE id = 'u_admin'").get();
        if (curAdmin) {
          sqlite
            .prepare("UPDATE users SET email = ?, password_hash = ? WHERE id = 'u_admin'")
            .run(adminEmail, hashPassword(adminPassword));
          adminToken = createSessionToken("u_admin");
          adminUser = mapUser(sqlite.prepare("SELECT * FROM users WHERE id = 'u_admin'").get());
        }
      }
      writeAudit(authCtx?.user?.id || null, "install_wizard", "saas_config", "default", `Configured brand ${nextWl.brandName} (${nextWl.preset})`);
    });

    try {
      saveDefaultWhiteLabel(nextWl);
    } catch {}

    return res.json(200, {
      installed: true,
      whiteLabel: nextWl,
      token: adminToken,
      user: adminUser,
    });
  }

  // Public: Self-service Tenant Workspace Registration ("Launch Your Gym Brand")
  if (method === "POST" && urlPath === "/api/tenants/register") {
    const gymName = String(body.gymName || "").trim();
    const ownerName = String(body.ownerName || "").trim();
    const ownerEmail = String(body.ownerEmail || "").trim().toLowerCase();
    const preset = THEME_PRESETS[body.preset] ? body.preset : "cobalt";
    const saasPlanId = String(body.saasPlanId || "sp_starter");
    const slug = slugifyTenant(body.slug || gymName);

    if (!gymName || !ownerEmail || !slug) {
      return res.json(400, { error: "Gym name, workspace slug, and owner email are required." });
    }
    if (sqlite.prepare("SELECT id FROM tenants WHERE LOWER(slug) = ?").get(slug)) {
      return res.json(409, { error: `Workspace URL slug '${slug}' is already taken.` });
    }

    const pRow = THEME_PRESETS[preset];
    const wl = sanitizeWhiteLabel({
      brandName: gymName,
      shortMark: gymName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "G",
      tagline: `${gymName} — Powered by White-Label Gym SaaS`,
      heroBadge: `${gymName.toUpperCase()} CLUB`,
      heroTitle: `Welcome to ${gymName}. Train Without Limits.`,
      heroSubtitle: "Book classes, track workouts, manage memberships, and scan your digital pass.",
      supportEmail: ownerEmail,
      appDomain: `${slug}.your-saas-domain.com`,
      preset,
      theme: { ...pRow, accent: body.accent || pRow.accent },
    });

    const id = uid("t");
    const now = new Date().toISOString();
    sqlite
      .prepare("INSERT INTO tenants (id, slug, name, owner_name, owner_email, saas_plan_id, status, custom_domain, whitelabel_json, created_at) VALUES (?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)")
      .run(id, slug, gymName, ownerName || "Club Owner", ownerEmail, saasPlanId, wl.appDomain, JSON.stringify(wl), now);

    dispatchNotification("welcome", ownerEmail, { firstName: ownerName || gymName, memberCode: `TENANT:${slug}` });
    return res.json(201, {
      tenant: mapTenant(sqlite.prepare("SELECT * FROM tenants WHERE id = ?").get(id)),
      previewUrl: `/?tenant=${encodeURIComponent(slug)}`,
    });
  }

  // Protected SaaS Owner Endpoints
  if (!urlPath.startsWith("/api/saas/")) return null;

  if (!authCtx) return res.json(401, { error: "Authentication required." });
  const isSaasOwner = authCtx.userRow.is_super_admin || hasPermission(authCtx.userRow, "settings:manage");
  if (!isSaasOwner) return res.json(403, { error: "Forbidden: SaaS Owner / Super Admin permission required." });

  if (method === "GET" && urlPath === "/api/saas/overview") {
    const cfg = getSaasConfigRow();
    const plans = sqlite.prepare("SELECT * FROM saas_plans ORDER BY price ASC").all().map(mapSaasPlan);
    const tenants = sqlite.prepare("SELECT * FROM tenants ORDER BY created_at DESC").all().map(mapTenant);
    const planPriceMap = new Map(plans.map((p) => [p.id, p.price]));
    const activeTenants = tenants.filter((t) => t.status === "Active");
    const mrr = +activeTenants.reduce((s, t) => s + Number(planPriceMap.get(t.saasPlanId) || 0), 0).toFixed(2);
    const customDomains = tenants.filter((t) => t.customDomain).length;

    return res.json(200, {
      installed: Boolean(cfg.installed),
      whiteLabel: sanitizeWhiteLabel(jparse(cfg.whitelabel_json, loadDefaultWhiteLabel())),
      presets: Object.values(THEME_PRESETS),
      metrics: {
        totalTenants: tenants.length,
        activeTenants: activeTenants.length,
        mrr,
        customDomains,
        planCount: plans.length,
      },
      saasPlans: plans,
      tenants,
    });
  }

  if (method === "PUT" && urlPath === "/api/saas/whitelabel") {
    const cur = sanitizeWhiteLabel(jparse(getSaasConfigRow().whitelabel_json, loadDefaultWhiteLabel()));
    const next = sanitizeWhiteLabel({
      ...cur,
      ...body,
      theme: { ...cur.theme, ...(body.theme || {}) },
    });
    const now = new Date().toISOString();
    withTx(() => {
      sqlite
        .prepare("UPDATE saas_config SET whitelabel_json = ?, updated_at = ? WHERE id = 'default'")
        .run(JSON.stringify(next), now);
      sqlite
        .prepare("UPDATE settings SET gym_name = ?, tagline = ?, email = ? WHERE id = 'default'")
        .run(next.brandName, next.tagline, next.supportEmail);
      sqlite
        .prepare("UPDATE tenants SET name = ?, whitelabel_json = ?, custom_domain = ? WHERE id = 't_flagship'")
        .run(next.brandName, JSON.stringify(next), next.appDomain);
      writeAudit(authCtx.user.id, "update_whitelabel", "saas_config", "default", `Theme -> ${next.brandName} (${next.preset})`);
    });
    try {
      saveDefaultWhiteLabel(next);
    } catch {}
    return res.json(200, { whiteLabel: next });
  }

  if (method === "POST" && urlPath === "/api/saas/whitelabel/reset") {
    const presetKey = THEME_PRESETS[body.preset] ? body.preset : "ember";
    const preset = THEME_PRESETS[presetKey];
    const cur = sanitizeWhiteLabel(jparse(getSaasConfigRow().whitelabel_json, loadDefaultWhiteLabel()));
    const next = sanitizeWhiteLabel({
      ...cur,
      preset: presetKey,
      theme: { ...preset, font: cur.theme.font, customCss: "" },
    });
    sqlite
      .prepare("UPDATE saas_config SET whitelabel_json = ?, updated_at = ? WHERE id = 'default'")
      .run(JSON.stringify(next), new Date().toISOString());
    try {
      saveDefaultWhiteLabel(next);
    } catch {}
    return res.json(200, { whiteLabel: next });
  }

  if (method === "GET" && urlPath === "/api/saas/whitelabel/export") {
    const cfg = sanitizeWhiteLabel(jparse(getSaasConfigRow().whitelabel_json, loadDefaultWhiteLabel()));
    return res.json(200, {
      exportedAt: new Date().toISOString(),
      template: "white-label-gym-saas",
      config: cfg,
    });
  }

  // SaaS Plans CRUD
  if (method === "POST" && urlPath === "/api/saas/plans") {
    const name = String(body.name || "").trim();
    if (!name) return res.json(400, { error: "Plan name is required." });
    const id = uid("sp");
    const now = new Date().toISOString();
    sqlite
      .prepare(`
        INSERT INTO saas_plans (id, name, price, interval, max_members, max_locations, white_label_enabled, custom_domain_enabled, active, features_json, description, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `)
      .run(
        id,
        name,
        Number(body.price || 0),
        String(body.interval || "month"),
        Number(body.maxMembers ?? 250),
        Number(body.maxLocations ?? 1),
        body.whiteLabelEnabled ? 1 : 0,
        body.customDomainEnabled ? 1 : 0,
        JSON.stringify(Array.isArray(body.features) ? body.features : []),
        String(body.description || ""),
        now
      );
    writeAudit(authCtx.user.id, "create", "saas_plans", id, name);
    return res.json(201, { plan: mapSaasPlan(sqlite.prepare("SELECT * FROM saas_plans WHERE id = ?").get(id)) });
  }

  if (method === "PUT" && /^\/api\/saas\/plans\/([^/]+)$/.test(urlPath)) {
    const id = urlPath.split("/").pop();
    const old = sqlite.prepare("SELECT * FROM saas_plans WHERE id = ?").get(id);
    if (!old) return res.json(404, { error: "SaaS plan not found." });
    sqlite
      .prepare(`
        UPDATE saas_plans SET name = ?, price = ?, interval = ?, max_members = ?, max_locations = ?,
        white_label_enabled = ?, custom_domain_enabled = ?, active = ?, features_json = ?, description = ?
        WHERE id = ?
      `)
      .run(
        String(body.name ?? old.name).trim(),
        Number(body.price ?? old.price),
        String(body.interval ?? old.interval),
        Number(body.maxMembers ?? old.max_members),
        Number(body.maxLocations ?? old.max_locations),
        body.whiteLabelEnabled !== undefined ? (body.whiteLabelEnabled ? 1 : 0) : old.white_label_enabled,
        body.customDomainEnabled !== undefined ? (body.customDomainEnabled ? 1 : 0) : old.custom_domain_enabled,
        body.active !== undefined ? (body.active ? 1 : 0) : old.active,
        JSON.stringify(Array.isArray(body.features) ? body.features : jparse(old.features_json, [])),
        String(body.description ?? old.description),
        id
      );
    return res.json(200, { plan: mapSaasPlan(sqlite.prepare("SELECT * FROM saas_plans WHERE id = ?").get(id)) });
  }

  if (method === "DELETE" && /^\/api\/saas\/plans\/([^/]+)$/.test(urlPath)) {
    const id = urlPath.split("/").pop();
    sqlite.prepare("DELETE FROM saas_plans WHERE id = ?").run(id);
    return res.json(200, { deleted: true, id });
  }

  // Tenants CRUD
  if (method === "POST" && urlPath === "/api/saas/tenants") {
    const name = String(body.name || "").trim();
    const slug = slugifyTenant(body.slug || name);
    const ownerEmail = String(body.ownerEmail || "").trim().toLowerCase();
    if (!name || !slug || !ownerEmail) return res.json(400, { error: "Tenant name, slug, and owner email are required." });
    if (sqlite.prepare("SELECT id FROM tenants WHERE LOWER(slug) = ?").get(slug)) {
      return res.json(409, { error: `Slug '${slug}' already exists.` });
    }
    const presetKey = THEME_PRESETS[body.preset] ? body.preset : "cobalt";
    const wl = sanitizeWhiteLabel({
      brandName: name,
      shortMark: body.shortMark || name.slice(0, 2).toUpperCase(),
      tagline: body.tagline || `${name} Fitness Studio`,
      supportEmail: ownerEmail,
      appDomain: body.customDomain || `${slug}.your-saas-domain.com`,
      preset: presetKey,
      theme: { ...THEME_PRESETS[presetKey], ...(body.accent ? { accent: body.accent } : {}) },
      hidePoweredBy: Boolean(body.hidePoweredBy),
    });
    const id = uid("t");
    const now = new Date().toISOString();
    sqlite
      .prepare("INSERT INTO tenants (id, slug, name, owner_name, owner_email, saas_plan_id, status, custom_domain, whitelabel_json, created_at) VALUES (?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)")
      .run(id, slug, name, String(body.ownerName || "Owner"), ownerEmail, String(body.saasPlanId || "sp_growth"), wl.appDomain, JSON.stringify(wl), now);
    writeAudit(authCtx.user.id, "create", "tenants", id, `Provisioned ${slug}`);
    return res.json(201, { tenant: mapTenant(sqlite.prepare("SELECT * FROM tenants WHERE id = ?").get(id)) });
  }

  if (method === "PUT" && /^\/api\/saas\/tenants\/([^/]+)$/.test(urlPath)) {
    const id = urlPath.split("/").pop();
    const old = sqlite.prepare("SELECT * FROM tenants WHERE id = ?").get(id);
    if (!old) return res.json(404, { error: "Tenant not found." });
    const oldWl = jparse(old.whitelabel_json, loadDefaultWhiteLabel());
    const nextWl = body.whiteLabel ? sanitizeWhiteLabel({ ...oldWl, ...body.whiteLabel }) : sanitizeWhiteLabel(oldWl);
    sqlite
      .prepare("UPDATE tenants SET name = ?, status = ?, saas_plan_id = ?, custom_domain = ?, whitelabel_json = ? WHERE id = ?")
      .run(
        String(body.name ?? old.name).trim(),
        String(body.status ?? old.status),
        String(body.saasPlanId ?? old.saas_plan_id),
        String(body.customDomain ?? old.custom_domain),
        JSON.stringify(nextWl),
        id
      );
    writeAudit(authCtx.user.id, "update", "tenants", id, `Updated ${old.slug}`);
    return res.json(200, { tenant: mapTenant(sqlite.prepare("SELECT * FROM tenants WHERE id = ?").get(id)) });
  }

  if (method === "DELETE" && /^\/api\/saas\/tenants\/([^/]+)$/.test(urlPath)) {
    const id = urlPath.split("/").pop();
    if (id === "t_flagship") return res.json(400, { error: "Cannot delete the flagship platform tenant." });
    sqlite.prepare("DELETE FROM tenants WHERE id = ?").run(id);
    writeAudit(authCtx.user.id, "delete", "tenants", id, "Removed tenant");
    return res.json(200, { deleted: true, id });
  }

  return null;
}

module.exports = {
  getSaasConfigRow,
  getActiveWhiteLabel,
  seedSaasDefaults,
  handleSaasRoute,
};
