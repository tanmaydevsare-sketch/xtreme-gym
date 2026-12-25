// Unified HTTP API router for XTREME (mounted by local Node server & Firebase Cloud Functions)
const { sqlite, withTx } = require("./db");
const {
  uid,
  genMemberCode,
  hashPassword,
  verifyPassword,
  createSessionToken,
  revokeToken,
  hasPermission,
  mapUser,
  resolveAuth,
  dispatchNotification,
  writeAudit,
} = require("./auth");
const { getPublicBootstrap, getStateForUser, mapCollectionRow, readSettings } = require("./state_reader");
const { handleAdminRoute, performGateCheckIn } = require("./routes_admin");
const { handleSaasRoute, getActiveWhiteLabel } = require("./routes_saas");
const { THEME_PRESETS } = require("./whitelabel");

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error("Payload too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function previewDiscountSql(amount, code) {
  const base = Number(amount || 0);
  if (!code) return { valid: false, discount: 0, finalPrice: base, coupon: null };
  const cpn = sqlite.prepare("SELECT * FROM coupons WHERE UPPER(code) = ?").get(String(code).trim().toUpperCase());
  if (!cpn || !cpn.active) throw new Error("Coupon is invalid or inactive.");
  if (cpn.expires_at && new Date(cpn.expires_at) < new Date()) throw new Error("Coupon has expired.");
  if (cpn.max_uses && cpn.used_count >= cpn.max_uses) throw new Error("Coupon usage limit reached.");
  const mapped = mapCollectionRow("coupons", cpn);
  const disc = mapped.type === "percent" ? +(base * (mapped.value / 100)).toFixed(2) : Math.min(base, mapped.value);
  return { valid: true, discount: disc, finalPrice: +Math.max(0, base - disc).toFixed(2), coupon: mapped };
}

function activateSubscriptionTx(userId, planId, paymentMethod = "Card", couponCode = "") {
  return withTx(() => {
    const userRow = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    const planRow = sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(planId);
    if (!userRow || !planRow) throw new Error("Member or plan not found.");

    let discount = 0;
    if (couponCode) {
      const prev = previewDiscountSql(planRow.price, couponCode);
      discount = prev.discount;
      sqlite.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE id = ?").run(prev.coupon.id);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const endIso = new Date(now.getTime() + 30 * 864e5).toISOString();
    sqlite
      .prepare(`
        UPDATE users SET
          plan_id = ?, sub_status = 'active', status = 'Active', is_enquiry_lead = 0,
          auto_renew = 1, sub_starts_at = ?, sub_ends_at = ?, classes_used = 0, guest_passes_used = 0, usage_reset_at = ?
        WHERE id = ?
      `)
      .run(planRow.id, nowIso, endIso, endIso, userId);

    const taxRate = Number(readSettings().settings?.taxRate ?? 10);
    const discounted = Math.max(0, Number(planRow.price) - discount);
    if (Number(planRow.price) > 0) {
      const tax = +(discounted * (taxRate / 100)).toFixed(2);
      sqlite
        .prepare("INSERT INTO orders (id, user_id, customer_name, source, payment_method, status, items_json, subtotal, discount, tax, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(
          uid("ord"),
          userId,
          `${userRow.first_name} ${userRow.last_name}`,
          "Membership",
          paymentMethod,
          "Paid",
          JSON.stringify([{ productId: planRow.id, name: `${planRow.name} (Monthly)`, price: Number(planRow.price), qty: 1 }]),
          Number(planRow.price),
          discount,
          tax,
          +(discounted + tax).toFixed(2),
          nowIso
        );
    }

    dispatchNotification("subscription_renewed", userRow.email, { planName: planRow.name, firstName: userRow.first_name });
    writeAudit(userId, "subscribe", "plans", planRow.id, `Subscribed to ${planRow.name}`);
    return mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(userId));
  });
}

function createApiRouter() {
  return async function routeApi(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, G-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.json = (statusCode, payload) => {
      if (res.writableEnded) return;
      res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    };

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }

    const method = req.method.toUpperCase();
    let urlPath;
    try {
      urlPath = decodeURIComponent(req.url.split("?")[0]);
    } catch {
      return res.json(400, { error: "Malformed request URL." });
    }

    try {
      const body = method === "GET" || method === "HEAD" ? {} : await readJsonBody(req);

      // 1. Health, Public Bootstrap & Silent Session Boot Check
      if (method === "GET" && urlPath === "/api/health") {
        return res.json(200, { status: "ok", backend: "sqlite", timestamp: new Date().toISOString() });
      }
      if (method === "GET" && urlPath === "/api/public/bootstrap") {
        const wl = getActiveWhiteLabel(req.url, req.headers);
        const saasPlans = sqlite.prepare("SELECT id, name, price, interval, max_members, max_locations, white_label_enabled, custom_domain_enabled, active, features_json, description FROM saas_plans WHERE active = 1 ORDER BY price ASC").all().map((r) => ({
          id: r.id, name: r.name, price: Number(r.price), interval: r.interval,
          maxMembers: Number(r.max_members), maxLocations: Number(r.max_locations),
          whiteLabelEnabled: Boolean(r.white_label_enabled), customDomainEnabled: Boolean(r.custom_domain_enabled),
          active: Boolean(r.active), features: JSON.parse(r.features_json || "[]"), description: r.description || "",
        }));
        return res.json(200, {
          ...getPublicBootstrap(),
          whiteLabel: wl.whiteLabel,
          tenant: wl.tenant,
          installed: wl.installed,
          presets: Object.values(THEME_PRESETS),
          saasPlans,
        });
      }
      if (method === "GET" && urlPath === "/api/session") {
        const ctx = resolveAuth(req);
        const wl = getActiveWhiteLabel(req.url, req.headers);
        if (!ctx) return res.json(200, { authenticated: false, state: { ...getPublicBootstrap(), whiteLabel: wl.whiteLabel, tenant: wl.tenant, installed: wl.installed, presets: Object.values(THEME_PRESETS) } });
        return res.json(200, {
          authenticated: true,
          user: ctx.user,
          impersonator: ctx.impersonator,
          state: { ...getStateForUser(ctx), whiteLabel: wl.whiteLabel, tenant: wl.tenant, installed: wl.installed, presets: Object.values(THEME_PRESETS) },
        });
      }

      // Public White-Label, Installer & Tenant Registration routes
      if (urlPath === "/api/whitelabel" || urlPath.startsWith("/api/install/") || urlPath === "/api/tenants/register") {
        const maybeAuth = resolveAuth(req);
        const handled = handleSaasRoute(req, res, method, urlPath, body, maybeAuth);
        if (handled !== null) return;
      }
      if (method === "POST" && urlPath === "/api/public/enquiry") {
        const senderName = String(body.senderName || "").trim();
        const senderEmail = String(body.senderEmail || "").trim();
        const subject = String(body.subject || "").trim();
        const text = String(body.text || "").trim();
        if (!senderName || !senderEmail || !subject || !text) {
          return res.json(400, { error: "Name, email, subject, and message are required." });
        }
        const id = uid("enq");
        const now = new Date().toISOString();
        sqlite
          .prepare("INSERT INTO enquiries (id, user_id, sender_name, sender_email, subject, status, messages_json, created_at) VALUES (?, NULL, ?, ?, ?, 'Open', ?, ?)")
          .run(id, senderName, senderEmail, subject, JSON.stringify([{ author: senderName, role: "guest", text, at: now }]), now);
        dispatchNotification("welcome", senderEmail, { firstName: senderName, memberCode: "Enquiry Received" });
        return res.json(201, { enquiry: mapCollectionRow("enquiries", sqlite.prepare("SELECT * FROM enquiries WHERE id = ?").get(id)) });
      }

      // 2. GateCloud Hardware Webhook (G-Token authenticated)
      if (method === "POST" && urlPath === "/api/gatecloud/webhook") {
        const token = String(req.headers["g-token"] || body.token || "").trim();
        const doorRow = token ? sqlite.prepare("SELECT * FROM gate_clouds WHERE webhook_token = ?").get(token) : null;
        if (!doorRow) return res.json(401, { error: "Invalid or missing G-Token gate credential." });
        if (doorRow.status !== "Online") return res.json(403, { error: `Door ${doorRow.door_name} is currently ${doorRow.status}.` });

        const code = String(body.code || body.rfid || body.memberCode || body.card || "").trim();
        if (!code) return res.json(400, { error: "Member pass code or RFID card ID required." });

        const result = performGateCheckIn(code, doorRow.door_name, null);
        return res.json(200, { door: doorRow.door_name, ...result });
      }

      // 3. Authentication Routes
      if (method === "POST" && urlPath === "/api/auth/login") {
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.passcode || body.password || "");
        const userRow = sqlite.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email);
        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
          return res.json(401, { error: "Invalid email or password." });
        }
        if (userRow.status !== "Active" && userRow.role !== "member") {
          return res.json(403, { error: "Staff account is currently inactive." });
        }
        const token = createSessionToken(userRow.id);
        return res.json(200, { token, user: mapUser(userRow), impersonator: null });
      }

      if (method === "POST" && urlPath === "/api/auth/signup") {
        const firstName = String(body.firstName || "").trim();
        const lastName = String(body.lastName || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.passcode || body.password || "");
        const phone = String(body.phone || "").trim();
        if (!firstName || !lastName || !email || password.length < 4) {
          return res.json(400, { error: "First name, last name, email, and password (4+ chars) are required." });
        }
        if (sqlite.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(email)) {
          return res.json(409, { error: "An account with this email already exists." });
        }

        const plan = body.planId ? sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(body.planId) : null;
        const settings = readSettings().settings;
        const isFreeActive = Boolean(plan && Number(plan.price) === 0);
        const now = new Date().toISOString();
        const futureEnd = new Date(Date.now() + 30 * 864e5).toISOString();
        const userId = uid("u");
        const memberCode = genMemberCode();

        const couponPreview = !isFreeActive && plan && body.couponCode ? previewDiscountSql(plan.price, body.couponCode) : null;

        withTx(() => {
          sqlite
            .prepare(`
              INSERT INTO users (
                id, role, is_super_admin, is_instructor, is_pt, first_name, last_name, email, password_hash,
                phone, rag, address_json, status, is_enquiry_lead, plan_id, sub_status, auto_renew,
                sub_starts_at, sub_ends_at, classes_used, guest_passes_used, usage_reset_at,
                request_parq, parq_completed, notes_json, member_code, created_at
              ) VALUES (?, 'member', 0, 0, 0, ?, ?, ?, ?, ?, 'Green', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 0, '[]', ?, ?)
            `)
            .run(
              userId,
              firstName,
              lastName,
              email,
              hashPassword(password),
              phone,
              JSON.stringify({ line1: "", city: "", state: "", postalCode: "", country: "United States" }),
              isFreeActive ? "Active" : "Pending",
              isFreeActive ? 0 : 1,
              isFreeActive ? plan.id : null,
              isFreeActive ? "active" : "none",
              isFreeActive ? 1 : 0,
              isFreeActive ? now : null,
              isFreeActive ? futureEnd : null,
              isFreeActive ? futureEnd : null,
              settings?.requireParq ? 1 : 0,
              memberCode,
              now
            );

          if (couponPreview && couponPreview.finalPrice === 0) {
            activateSubscriptionTx(userId, plan.id, "Promo", body.couponCode);
          }

          dispatchNotification("welcome", email, { firstName, memberCode });
        });

        const token = createSessionToken(userId);
        const createdUser = mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(userId));
        return res.json(201, { token, user: createdUser, impersonator: null });
      }

      if (method === "POST" && urlPath === "/api/auth/forgot-password") {
        const email = String(body.email || "").trim().toLowerCase();
        const userRow = sqlite.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email);
        if (!userRow) return res.json(200, { sent: true, message: "If that account exists, a reset token was queued." });
        const resetToken = uid("rst").toUpperCase();
        const now = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
        sqlite
          .prepare("INSERT INTO password_resets (token, user_id, email, expires_at, used, created_at) VALUES (?, ?, ?, ?, 0, ?)")
          .run(resetToken, userRow.id, userRow.email, expiresAt, now);
        dispatchNotification("password_reset", userRow.email, { firstName: userRow.first_name, token: resetToken });
        return res.json(200, {
          sent: true,
          message: "Password reset token issued and logged to Notification Outbox.",
          demoToken: resetToken,
        });
      }

      if (method === "POST" && urlPath === "/api/auth/reset-password") {
        const token = String(body.token || "").trim();
        const newPassword = String(body.newPassword || body.passcode || "");
        if (!token || newPassword.length < 4) {
          return res.json(400, { error: "Valid reset token and new password (4+ chars) required." });
        }
        const row = sqlite.prepare("SELECT * FROM password_resets WHERE token = ? AND used = 0").get(token);
        if (!row || new Date(row.expires_at) < new Date()) {
          return res.json(400, { error: "Reset token is invalid or expired." });
        }
        withTx(() => {
          sqlite.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), row.user_id);
          sqlite.prepare("UPDATE password_resets SET used = 1 WHERE token = ?").run(token);
          sqlite.prepare("DELETE FROM auth_tokens WHERE user_id = ?").run(row.user_id);
          writeAudit(row.user_id, "reset_password", "users", row.user_id, "Password updated via reset token");
        });
        return res.json(200, { reset: true });
      }

      if (method === "POST" && urlPath === "/api/coupons/preview") {
        const resCalc = previewDiscountSql(body.amount, body.code);
        return res.json(200, resCalc);
      }

      // Resolve Bearer Token for authenticated routes
      const authCtx = resolveAuth(req);

      if (method === "POST" && urlPath === "/api/auth/logout") {
        const hdr = req.headers["authorization"] || "";
        if (hdr.startsWith("Bearer ")) revokeToken(hdr.slice(7).trim());
        return res.json(200, { ok: true });
      }

      if (!authCtx) return res.json(401, { error: "Authentication required." });

      if (method === "GET" && urlPath === "/api/auth/me") {
        return res.json(200, { user: authCtx.user, impersonator: authCtx.impersonator });
      }

      if (method === "PUT" && urlPath === "/api/auth/me") {
        const u = authCtx.userRow;
        sqlite
          .prepare("UPDATE users SET first_name = ?, last_name = ?, phone = ?, gender = ?, dob = ?, address_json = ?, rfid_card = ? WHERE id = ?")
          .run(
            String(body.firstName ?? u.first_name).trim(),
            String(body.lastName ?? u.last_name).trim(),
            String(body.phone ?? u.phone ?? ""),
            String(body.gender ?? u.gender ?? ""),
            String(body.dob ?? u.dob ?? ""),
            JSON.stringify(body.address ?? authCtx.user.address),
            String(body.rfidCard ?? u.rfid_card ?? ""),
            u.id
          );
        return res.json(200, { user: mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(u.id)) });
      }

      if (method === "POST" && urlPath === "/api/auth/change-password") {
        const curPw = String(body.currentPassword || "");
        const newPw = String(body.newPassword || "");
        if (!verifyPassword(curPw, authCtx.userRow.password_hash)) {
          return res.json(400, { error: "Current password is incorrect." });
        }
        if (newPw.length < 4) return res.json(400, { error: "New password must be at least 4 characters." });
        sqlite.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPw), authCtx.user.id);
        writeAudit(authCtx.user.id, "change_password", "users", authCtx.user.id, "Changed account password");
        return res.json(200, { changed: true });
      }

      if (method === "POST" && urlPath === "/api/auth/exit-impersonation") {
        if (!authCtx.impersonator) return res.json(400, { error: "Not currently impersonating." });
        revokeToken(authCtx.token);
        const origToken = createSessionToken(authCtx.impersonator.id, null);
        return res.json(200, { token: origToken, user: authCtx.impersonator, impersonator: null });
      }

      // 4. Scoped State Synchronization
      if (method === "GET" && urlPath === "/api/state") {
        const wl = getActiveWhiteLabel(req.url, req.headers);
        return res.json(200, {
          user: authCtx.user,
          impersonator: authCtx.impersonator,
          state: { ...getStateForUser(authCtx), whiteLabel: wl.whiteLabel, tenant: wl.tenant, installed: wl.installed, presets: Object.values(THEME_PRESETS) },
        });
      }

      // 5. Member Self-Service & Booking Routes
      const resolveTargetUserId = (reqUserId, permRequired) => {
        if (reqUserId && reqUserId !== authCtx.user.id) {
          if (!hasPermission(authCtx.userRow, permRequired)) return null;
          return reqUserId;
        }
        return authCtx.user.id;
      };

      if (method === "POST" && urlPath === "/api/member/subscribe") {
        const targetId = resolveTargetUserId(body.userId, "members:edit");
        if (!targetId) return res.json(403, { error: "Forbidden." });
        if (!body.planId) return res.json(400, { error: "planId is required." });
        const user = activateSubscriptionTx(targetId, String(body.planId), body.paymentMethod || "Card", body.couponCode || "");
        return res.json(200, { user });
      }

      if (method === "POST" && urlPath === "/api/member/auto-renew") {
        const targetId = resolveTargetUserId(body.userId, "members:edit");
        if (!targetId) return res.json(403, { error: "Forbidden." });
        const row = sqlite.prepare("SELECT auto_renew FROM users WHERE id = ?").get(targetId);
        if (!row) return res.json(404, { error: "Member not found." });
        const next = row.auto_renew ? 0 : 1;
        sqlite.prepare("UPDATE users SET auto_renew = ? WHERE id = ?").run(next, targetId);
        return res.json(200, { user: mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(targetId)) });
      }

      if (method === "POST" && urlPath === "/api/member/cancel-subscription") {
        const targetId = resolveTargetUserId(body.userId, "members:edit");
        if (!targetId) return res.json(403, { error: "Forbidden." });
        const resUpd = sqlite.prepare("UPDATE users SET sub_status = 'canceled', auto_renew = 0 WHERE id = ?").run(targetId);
        if (!resUpd.changes) return res.json(404, { error: "Member not found." });
        return res.json(200, { user: mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(targetId)) });
      }

      if (method === "POST" && urlPath === "/api/bookings") {
        const targetId = resolveTargetUserId(body.userId, "schedules:manage");
        if (!targetId) return res.json(403, { error: "Forbidden." });
        const sessionId = String(body.sessionId || "").trim();
        const addon = String(body.addon || "");
        if (!sessionId) return res.json(400, { error: "sessionId is required." });

        const booking = withTx(() => {
          const u = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(targetId);
          const ses = sqlite.prepare("SELECT * FROM class_sessions WHERE id = ?").get(sessionId);
          if (!u || !ses) throw new Error("Member or session not found.");
          if (u.status !== "Active" || u.sub_status !== "active") {
            throw new Error("An active member account and membership subscription are required to book classes.");
          }

          const plan = u.plan_id ? sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(u.plan_id) : null;
          if (plan && plan.class_credits >= 0 && u.classes_used >= plan.class_credits) {
            throw new Error("Monthly class credit limit reached. Upgrade your plan for more classes.");
          }
          const dup = sqlite.prepare("SELECT id FROM bookings WHERE session_id = ? AND user_id = ? AND status != 'cancelled'").get(sessionId, targetId);
          if (dup) throw new Error("You have already booked this class.");

          if (addon) {
            const spotTaken = sqlite.prepare("SELECT id FROM bookings WHERE session_id = ? AND addon = ? AND status = 'booked'").get(sessionId, addon);
            if (spotTaken) throw new Error(`${addon} is already reserved for this session.`);
          }

          const activeCnt = sqlite.prepare("SELECT COUNT(*) AS c FROM bookings WHERE session_id = ? AND status = 'booked'").get(sessionId).c;
          const status = activeCnt >= ses.capacity ? "standby" : "booked";
          const bkId = uid("bk");
          const now = new Date().toISOString();
          sqlite
            .prepare("INSERT INTO bookings (id, session_id, user_id, addon, status, attended, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)")
            .run(bkId, sessionId, targetId, addon || "", status, now);

          if (status === "booked") {
            sqlite.prepare("UPDATE users SET classes_used = classes_used + 1 WHERE id = ?").run(targetId);
          }

          const cls = sqlite.prepare("SELECT name FROM classes WHERE id = ?").get(ses.class_id);
          dispatchNotification("booking_confirmed", u.email, {
            className: cls?.name || "Class",
            startAt: ses.start_at,
            location: ses.location,
          });
          return mapCollectionRow("bookings", sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(bkId));
        });
        return res.json(201, { booking });
      }

      const bkCancelMatch = urlPath.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
      if ((method === "POST" && bkCancelMatch) || (method === "DELETE" && /^\/api\/bookings\/([^/]+)$/.test(urlPath))) {
        const bkId = bkCancelMatch ? bkCancelMatch[1] : urlPath.split("/").pop();
        const booking = withTx(() => {
          const bk = sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(bkId);
          if (!bk) throw new Error("Booking not found.");
          if (bk.user_id !== authCtx.user.id && !hasPermission(authCtx.userRow, "schedules:manage")) {
            const err = new Error("Forbidden.");
            err.status = 403;
            throw err;
          }
          if (bk.status === "cancelled") return mapCollectionRow("bookings", bk);

          const wasBooked = bk.status === "booked";
          sqlite.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bkId);

          if (wasBooked) {
            sqlite.prepare("UPDATE users SET classes_used = MAX(0, classes_used - 1) WHERE id = ?").run(bk.user_id);
            const standby = sqlite
              .prepare("SELECT * FROM bookings WHERE session_id = ? AND status = 'standby' ORDER BY created_at ASC LIMIT 1")
              .get(bk.session_id);
            if (standby) {
              sqlite.prepare("UPDATE bookings SET status = 'booked' WHERE id = ?").run(standby.id);
              sqlite.prepare("UPDATE users SET classes_used = classes_used + 1 WHERE id = ?").run(standby.user_id);
            }
          }
          return mapCollectionRow("bookings", sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(bkId));
        });
        return res.json(200, { booking });
      }

      if (method === "POST" && urlPath === "/api/member/guest-passes") {
        const guestName = String(body.guestName || "").trim();
        const guestEmail = String(body.guestEmail || "").trim();
        const visitDate = String(body.visitDate || "");
        if (!guestName) return res.json(400, { error: "Guest name is required." });

        const gp = withTx(() => {
          const u = authCtx.userRow;
          if (u.sub_status !== "active") throw new Error("Active subscription required to issue guest passes.");
          const plan = u.plan_id ? sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(u.plan_id) : null;
          if (plan && u.guest_passes_used >= plan.guest_passes) throw new Error("All guest pass credits for your plan have been used.");
          const id = uid("gp");
          const code = "GP-" + Math.floor(1000 + Math.random() * 9000);
          const now = new Date().toISOString();
          sqlite
            .prepare("INSERT INTO guest_passes (id, user_id, guest_name, guest_email, code, status, visit_date, created_at) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?)")
            .run(id, u.id, guestName, guestEmail, code, visitDate, now);
          sqlite.prepare("UPDATE users SET guest_passes_used = guest_passes_used + 1 WHERE id = ?").run(u.id);
          return mapCollectionRow("guest_passes", sqlite.prepare("SELECT * FROM guest_passes WHERE id = ?").get(id));
        });
        return res.json(201, { guestPass: gp });
      }

      if (method === "POST" && urlPath === "/api/member/parq") {
        const now = new Date().toISOString();
        withTx(() => {
          sqlite
            .prepare("INSERT INTO parq_submissions (id, user_id, questionnaire_id, answers_json, submitted_at) VALUES (?, ?, ?, ?, ?)")
            .run(uid("sub"), authCtx.user.id, String(body.questionnaireId || "q_parq_default"), JSON.stringify(body.answers || {}), now);
          sqlite.prepare("UPDATE users SET request_parq = 0, parq_completed = 1, parq_submitted_at = ? WHERE id = ?").run(now, authCtx.user.id);
        });
        return res.json(201, { user: mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(authCtx.user.id)) });
      }

      if (method === "POST" && urlPath === "/api/member/feedback") {
        const sessionId = String(body.sessionId || "").trim();
        if (!sessionId) return res.json(400, { error: "sessionId is required." });
        const { classRating, instructorRating, difficultyRating, comment } = body;
        const sesExists = sqlite.prepare("SELECT id FROM class_sessions WHERE id = ?").get(sessionId);
        if (!sesExists) return res.json(404, { error: "Class session not found." });
        const dup = sqlite.prepare("SELECT id FROM feedbacks WHERE session_id = ? AND user_id = ?").get(sessionId, authCtx.user.id);
        if (dup) return res.json(409, { error: "You already reviewed this class." });
        const clamp = (v, def) => {
          if (v === undefined || v === null || v === "") return def;
          const n = Number(v);
          return Math.min(5, Math.max(1, Number.isFinite(n) ? Math.round(n) : def));
        };
        const cr = clamp(classRating, 5);
        const ir = clamp(instructorRating, 5);
        const dr = clamp(difficultyRating, 4);
        const rating = +(3 / (1 / cr + 1 / ir + 1 / dr)).toFixed(1);
        const id = uid("fb");
        sqlite
          .prepare("INSERT INTO feedbacks (id, session_id, user_id, class_rating, instructor_rating, difficulty_rating, rating, comment, approved, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)")
          .run(id, sessionId, authCtx.user.id, cr, ir, dr, rating, String(comment || "").trim(), new Date().toISOString());
        return res.json(201, { feedback: mapCollectionRow("feedbacks", sqlite.prepare("SELECT * FROM feedbacks WHERE id = ?").get(id)) });
      }

      if (method === "POST" && /^\/api\/member\/workouts\/([^/]+)\/log$/.test(urlPath)) {
        const planId = urlPath.split("/")[4];
        const durationMin = Number(body.durationMin || 30);
        const caloriesEst = Math.round(durationMin * 9.5);
        const id = uid("wh");
        const now = new Date().toISOString();
        withTx(() => {
          sqlite
            .prepare("INSERT INTO workout_histories (id, user_id, workout_plan_id, duration_min, calories_est, completed_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(id, authCtx.user.id, planId, durationMin, caloriesEst, now);
          if (!sqlite.prepare("SELECT id FROM user_badges WHERE user_id = ? AND badge_id = 'bdg_workout'").get(authCtx.user.id)) {
            sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, 'bdg_workout', ?)").run(uid("ub"), authCtx.user.id, now);
          }
        });
        return res.json(201, { record: mapCollectionRow("workout_histories", sqlite.prepare("SELECT * FROM workout_histories WHERE id = ?").get(id)) });
      }

      if (method === "POST" && urlPath === "/api/member/friends") {
        const friendId = String(body.friendId || "");
        if (!friendId || friendId === authCtx.user.id) return res.json(400, { error: "Select a valid member." });
        const exists = sqlite
          .prepare("SELECT id FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)")
          .get(authCtx.user.id, friendId, friendId, authCtx.user.id);
        if (exists) return res.json(409, { error: "Already connected." });
        const id = uid("fr");
        const now = new Date().toISOString();
        withTx(() => {
          sqlite.prepare("INSERT INTO friendships (id, user_id, friend_id, status, created_at) VALUES (?, ?, ?, 'accepted', ?)").run(id, authCtx.user.id, friendId, now);
          if (!sqlite.prepare("SELECT id FROM user_badges WHERE user_id = ? AND badge_id = 'bdg_social'").get(authCtx.user.id)) {
            sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, 'bdg_social', ?)").run(uid("ub"), authCtx.user.id, now);
          }
        });
        return res.json(201, { friendship: mapCollectionRow("friendships", sqlite.prepare("SELECT * FROM friendships WHERE id = ?").get(id)) });
      }

      if (method === "DELETE" && /^\/api\/member\/friends\/([^/]+)$/.test(urlPath)) {
        const id = urlPath.split("/").pop();
        const fr = sqlite.prepare("SELECT * FROM friendships WHERE id = ?").get(id);
        if (!fr) return res.json(404, { error: "Friend connection not found." });
        if (fr.user_id !== authCtx.user.id && fr.friend_id !== authCtx.user.id) return res.json(403, { error: "Forbidden." });
        sqlite.prepare("DELETE FROM friendships WHERE id = ?").run(id);
        return res.json(200, { deleted: true, id });
      }

      if (method === "POST" && urlPath === "/api/enquiries") {
        const subject = String(body.subject || "").trim();
        const text = String(body.text || "").trim();
        if (!subject || !text) return res.json(400, { error: "Subject and message required." });
        const id = uid("enq");
        const now = new Date().toISOString();
        const fullName = `${authCtx.user.firstName} ${authCtx.user.lastName}`;
        sqlite
          .prepare("INSERT INTO enquiries (id, user_id, sender_name, sender_email, subject, status, messages_json, created_at) VALUES (?, ?, ?, ?, ?, 'Open', ?, ?)")
          .run(id, authCtx.user.id, fullName, authCtx.user.email, subject, JSON.stringify([{ author: fullName, role: authCtx.user.role, text, at: now }]), now);
        return res.json(201, { enquiry: mapCollectionRow("enquiries", sqlite.prepare("SELECT * FROM enquiries WHERE id = ?").get(id)) });
      }

      // 6. POS & Shop Checkout (Atomic stock decrement + coupon increment)
      if (method === "POST" && urlPath === "/api/orders") {
        const items = Array.isArray(body.items) ? body.items : [];
        if (!items.length) return res.json(400, { error: "Cart is empty." });
        const isPos = body.source === "POS Terminal";
        if (isPos && !hasPermission(authCtx.userRow, "pos:operate") && !hasPermission(authCtx.userRow, "orders:manage")) {
          return res.json(403, { error: "Forbidden: POS operator permission required." });
        }
        const customerUserId = isPos ? body.userId || null : authCtx.user.id;

        const order = withTx(() => {
          let subtotal = 0;
          const lineItems = items.map((it) => {
            const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
            const pid = String(it.productId || "");
            const prod = pid ? sqlite.prepare("SELECT * FROM products WHERE id = ?").get(pid) : null;
            if (!prod) throw new Error(`Product ${it.name || it.productId} unavailable.`);
            const upd = sqlite.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?").run(qty, prod.id, qty);
            if (!upd.changes) throw new Error(`Insufficient stock for ${prod.name}.`);
            subtotal += Number(prod.price) * qty;
            return { productId: prod.id, name: prod.name, price: Number(prod.price), qty };
          });

          let discount = 0;
          if (body.couponCode) {
            const prev = previewDiscountSql(subtotal, body.couponCode);
            discount = prev.discount;
            sqlite.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE id = ?").run(prev.coupon.id);
          }

          const taxRate = Number(readSettings().settings?.taxRate ?? 10);
          const afterDisc = Math.max(0, subtotal - discount);
          const tax = +(afterDisc * (taxRate / 100)).toFixed(2);
          const total = +(afterDisc + tax).toFixed(2);
          const id = uid("ord");
          const now = new Date().toISOString();
          sqlite
            .prepare("INSERT INTO orders (id, user_id, customer_name, source, payment_method, status, items_json, subtotal, discount, tax, total, created_at) VALUES (?, ?, ?, ?, ?, 'Paid', ?, ?, ?, ?, ?, ?)")
            .run(
              id,
              customerUserId,
              String(body.customerName || `${authCtx.user.firstName} ${authCtx.user.lastName}`),
              String(body.source || "POS Terminal"),
              String(body.paymentMethod || "Cash"),
              JSON.stringify(lineItems),
              +subtotal.toFixed(2),
              discount,
              tax,
              total,
              now
            );
          writeAudit(authCtx.user.id, "create_order", "orders", id, `Total ${total}`);
          return mapCollectionRow("orders", sqlite.prepare("SELECT * FROM orders WHERE id = ?").get(id));
        });
        return res.json(201, { order });
      }

      // 7. Instructor Attendance & Session Sign-off
      if (method === "POST" && urlPath === "/api/instructor/attendance") {
        if (!authCtx.userRow.is_instructor && authCtx.userRow.role !== "instructor" && !hasPermission(authCtx.userRow, "schedules:manage")) {
          return res.json(403, { error: "Instructor permission required." });
        }
        const bookingId = String(body.bookingId || "").trim();
        if (!bookingId) return res.json(400, { error: "bookingId is required." });
        const attended = Boolean(body.attended);
        const booking = withTx(() => {
          const bk = sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId);
          if (!bk) throw new Error("Booking not found.");
          const ses = sqlite.prepare("SELECT instructor_id FROM class_sessions WHERE id = ?").get(bk.session_id);
          if (ses && ses.instructor_id !== authCtx.user.id && !hasPermission(authCtx.userRow, "schedules:manage")) {
            const err = new Error("Forbidden: only the assigned instructor or schedule manager can mark attendance.");
            err.status = 403;
            throw err;
          }
          sqlite.prepare("UPDATE bookings SET attended = ? WHERE id = ?").run(attended ? 1 : 0, bookingId);
          if (attended) {
            const mem = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(bk.user_id);
            if (mem) {
              const now = new Date().toISOString();
              sqlite
                .prepare("INSERT INTO checkins (id, user_id, member_code, method, gate, allowed, reason, created_at) VALUES (?, ?, ?, 'Class Roster', 'Coach Sign-In', 1, 'Attended class', ?)")
                .run(uid("ck"), mem.id, mem.member_code, now);
              const attCount = sqlite.prepare("SELECT COUNT(*) AS c FROM bookings WHERE user_id = ? AND attended = 1").get(mem.id).c;
              if (attCount >= 2 && !sqlite.prepare("SELECT id FROM user_badges WHERE user_id = ? AND badge_id = 'bdg_class5'").get(mem.id)) {
                sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, 'bdg_class5', ?)").run(uid("ub"), mem.id, now);
              }
            }
          }
          return mapCollectionRow("bookings", sqlite.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId));
        });
        return res.json(200, { booking });
      }

      if (method === "POST" && /^\/api\/instructor\/sessions\/([^/]+)\/sign-off$/.test(urlPath)) {
        if (!authCtx.userRow.is_instructor && authCtx.userRow.role !== "instructor" && !hasPermission(authCtx.userRow, "schedules:manage")) {
          return res.json(403, { error: "Instructor permission required." });
        }
        const sesId = urlPath.split("/")[4];
        const ses = sqlite.prepare("SELECT * FROM class_sessions WHERE id = ?").get(sesId);
        if (!ses) return res.json(404, { error: "Session not found." });
        if (ses.instructor_id !== authCtx.user.id && !hasPermission(authCtx.userRow, "schedules:manage")) {
          return res.json(403, { error: "Forbidden: only the assigned instructor or schedule manager can sign off this session." });
        }
        const next = ses.signed_off ? 0 : 1;
        sqlite.prepare("UPDATE class_sessions SET signed_off = ? WHERE id = ?").run(next, sesId);
        return res.json(200, { session: mapCollectionRow("class_sessions", sqlite.prepare("SELECT * FROM class_sessions WHERE id = ?").get(sesId)) });
      }

      // 8. Admin / Staff / RBAC & SaaS Owner Routes
      if (urlPath.startsWith("/api/saas/")) {
        const handledSaas = handleSaasRoute(req, res, method, urlPath, body, authCtx);
        if (handledSaas !== null) return;
      }
      if (urlPath.startsWith("/api/admin/")) {
        const handled = handleAdminRoute(req, res, method, urlPath, body, authCtx, createSessionToken);
        if (handled !== null) return;
      }

      return res.json(404, { error: `Unknown API endpoint: ${method} ${urlPath}` });
    } catch (err) {
      const code = err.status || (err.message && err.message.includes("UNIQUE") ? 409 : 400);
      return res.json(code, { error: err.message || "Request failed." });
    }
  };
}

module.exports = { createApiRouter };
