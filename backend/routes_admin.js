// Admin, Staff, Instructor & Collection CRUD routes with server-side RBAC
const { sqlite, withTx, jparse } = require("./db");
const { uid, genMemberCode, hashPassword, hasPermission, mapUser, dispatchNotification, writeAudit } = require("./auth");
const { mapCollectionRow, readSettings } = require("./state_reader");
const { seedDatabase } = require("./seed");
const { runScheduledJobs } = require("./scheduler");

const num = (v, def = 0) => (v === undefined || v === null || v === "" ? def : Number(v));
const boolInt = (v, def = 0) => (v === undefined ? def : v ? 1 : 0);
const str = (v, def = "") => (v === undefined || v === null ? def : String(v));

function getStartOfWeek(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Table-driven collection registry: maps frontend collection key -> SQLite schema & RBAC
const COLLECTIONS = {
  groups: {
    table: "groups",
    prefix: "grp",
    perms: ["staff:manage"],
    cols: ["name", "description", "permissions_json", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.description ?? old?.description),
      JSON.stringify(d.permissions ?? (old ? jparse(old.permissions_json, []) : [])),
      old?.created_at || now,
    ],
  },
  locations: {
    table: "locations",
    prefix: "loc",
    perms: ["schedules:manage", "classes:manage", "templates:manage"],
    cols: ["label", "capacity", "active", "created_at"],
    toRow: (d, old, now) => [
      str(d.label ?? old?.label).trim(),
      num(d.capacity ?? old?.capacity, 20),
      boolInt(d.active, old ? old.active : 1),
      old?.created_at || now,
    ],
  },
  classes: {
    table: "classes",
    prefix: "cls",
    perms: ["classes:manage"],
    cols: ["name", "category", "duration_min", "capacity", "addons_json", "description", "active", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.category ?? old?.category, "Strength"),
      num(d.durationMin ?? old?.duration_min, 45),
      num(d.capacity ?? old?.capacity, 20),
      JSON.stringify(Array.isArray(d.addons) ? d.addons : old ? jparse(old.addons_json, []) : []),
      str(d.description ?? old?.description),
      boolInt(d.active, old ? old.active : 1),
      old?.created_at || now,
    ],
  },
  templates: {
    table: "templates",
    prefix: "tpl",
    perms: ["templates:manage", "schedules:manage"],
    cols: ["name", "active", "slots_json", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      boolInt(d.active, old ? old.active : 1),
      JSON.stringify(Array.isArray(d.slots) ? d.slots : old ? jparse(old.slots_json, []) : []),
      old?.created_at || now,
    ],
  },
  sessions: {
    table: "class_sessions",
    prefix: "ses",
    perms: ["schedules:manage"],
    cols: ["class_id", "instructor_id", "location", "start_at", "capacity", "signed_off", "created_at"],
    toRow: (d, old, now) => [
      str(d.classId ?? old?.class_id),
      d.instructorId ?? old?.instructor_id ?? null,
      str(d.location ?? old?.location, "Main Turf Arena"),
      str(d.startAt ?? old?.start_at, now),
      num(d.capacity ?? old?.capacity, 20),
      boolInt(d.signedOff, old ? old.signed_off : 0),
      old?.created_at || now,
    ],
  },
  plans: {
    table: "plans",
    prefix: "plan",
    perms: ["plans:manage"],
    cols: ["name", "price", "interval", "class_credits", "guest_passes", "active", "features_json", "description", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      num(d.price ?? old?.price, 0),
      str(d.interval ?? old?.interval, "month"),
      num(d.classCredits ?? old?.class_credits, 0),
      num(d.guestPasses ?? old?.guest_passes, 0),
      boolInt(d.active, old ? old.active : 1),
      JSON.stringify(Array.isArray(d.features) ? d.features : old ? jparse(old.features_json, []) : []),
      str(d.description ?? old?.description),
      old?.created_at || now,
    ],
  },
  coupons: {
    table: "coupons",
    prefix: "cpn",
    perms: ["coupons:manage"],
    cols: ["code", "type", "value", "max_uses", "used_count", "active", "expires_at", "created_at"],
    toRow: (d, old, now) => [
      str(d.code ?? old?.code).trim().toUpperCase(),
      str(d.type ?? old?.type, "percent"),
      num(d.value ?? old?.value, 10),
      num(d.maxUses ?? old?.max_uses, 100),
      num(d.usedCount ?? old?.used_count, 0),
      boolInt(d.active, old ? old.active : 1),
      d.expiresAt !== undefined ? d.expiresAt || null : old?.expires_at || null,
      old?.created_at || now,
    ],
  },
  taxes: {
    table: "taxes",
    prefix: "tax",
    perms: ["plans:manage", "settings:manage"],
    cols: ["country", "label", "rate", "active", "created_at"],
    toRow: (d, old, now) => [
      str(d.country ?? old?.country).trim(),
      str(d.label ?? old?.label).trim(),
      num(d.rate ?? old?.rate, 0),
      boolInt(d.active, old ? old.active : 1),
      old?.created_at || now,
    ],
  },
  paymentMethods: {
    table: "payment_methods",
    prefix: "pm",
    perms: ["plans:manage", "settings:manage"],
    cols: ["provider", "name", "active", "mode", "created_at"],
    toRow: (d, old, now) => [
      str(d.provider ?? old?.provider).trim().toLowerCase(),
      str(d.name ?? old?.name).trim(),
      boolInt(d.active, old ? old.active : 1),
      str(d.mode ?? old?.mode, "Test"),
      old?.created_at || now,
    ],
  },
  gateClouds: {
    table: "gate_clouds",
    prefix: "gc",
    perms: ["gatecloud:manage"],
    cols: ["door_number", "door_name", "controller", "reader_type", "status", "webhook_token", "created_at"],
    toRow: (d, old, now) => [
      str(d.doorNumber ?? old?.door_number, "01"),
      str(d.doorName ?? old?.door_name).trim(),
      str(d.controller ?? old?.controller).trim(),
      str(d.readerType ?? old?.reader_type, "QR + RFID"),
      str(d.status ?? old?.status, "Online"),
      str(d.webhookToken ?? old?.webhook_token, `XTR-GATE-${Math.floor(1000 + Math.random() * 9000)}`),
      old?.created_at || now,
    ],
  },
  products: {
    table: "products",
    prefix: "prd",
    perms: ["products:manage"],
    cols: ["sku", "name", "category", "vendor", "variant", "price", "stock", "location", "created_at"],
    toRow: (d, old, now) => [
      str(d.sku ?? old?.sku).trim(),
      str(d.name ?? old?.name).trim(),
      str(d.category ?? old?.category, "General"),
      str(d.vendor ?? old?.vendor, "XTREME"),
      str(d.variant ?? old?.variant),
      num(d.price ?? old?.price, 0),
      num(d.stock ?? old?.stock, 0),
      str(d.location ?? old?.location, "Main Reception Desk"),
      old?.created_at || now,
    ],
  },
  equipments: {
    table: "equipments",
    prefix: "eq",
    perms: ["fitness:manage"],
    cols: ["name", "zone", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.zone ?? old?.zone, "Main Turf Arena"),
      old?.created_at || now,
    ],
  },
  exercises: {
    table: "exercises",
    prefix: "ex",
    perms: ["fitness:manage"],
    cols: ["name", "muscle_group", "difficulty", "equipment_id", "sets", "reps", "rest_sec", "instructions", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.muscleGroup ?? old?.muscle_group, "Full Body"),
      str(d.difficulty ?? old?.difficulty, "Intermediate"),
      d.equipmentId !== undefined ? d.equipmentId || null : old?.equipment_id || null,
      num(d.sets ?? old?.sets, 3),
      str(d.reps ?? old?.reps, "10"),
      num(d.restSec ?? old?.rest_sec, 60),
      str(d.instructions ?? old?.instructions),
      old?.created_at || now,
    ],
  },
  workoutPlans: {
    table: "workout_plans",
    prefix: "wp",
    perms: ["fitness:manage"],
    cols: ["name", "goal", "level", "duration_weeks", "assigned_user_ids_json", "exercise_ids_json", "description", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.goal ?? old?.goal, "Strength"),
      str(d.level ?? old?.level, "Intermediate"),
      num(d.durationWeeks ?? old?.duration_weeks, 4),
      JSON.stringify(Array.isArray(d.assignedUserIds) ? d.assignedUserIds : old ? jparse(old.assigned_user_ids_json, []) : []),
      JSON.stringify(Array.isArray(d.exerciseIds) ? d.exerciseIds : old ? jparse(old.exercise_ids_json, []) : []),
      str(d.description ?? old?.description),
      old?.created_at || now,
    ],
  },
  dietMenus: {
    table: "diet_menus",
    prefix: "dm",
    perms: ["fitness:manage"],
    cols: ["name", "goal", "calories", "protein_g", "carbs_g", "fats_g", "assigned_user_ids_json", "meals_json", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.goal ?? old?.goal, "Performance"),
      num(d.calories ?? old?.calories, 2000),
      num(d.proteinG ?? old?.protein_g, 150),
      num(d.carbsG ?? old?.carbs_g, 200),
      num(d.fatsG ?? old?.fats_g, 65),
      JSON.stringify(Array.isArray(d.assignedUserIds) ? d.assignedUserIds : old ? jparse(old.assigned_user_ids_json, []) : []),
      JSON.stringify(Array.isArray(d.meals) ? d.meals : old ? jparse(old.meals_json, []) : []),
      old?.created_at || now,
    ],
  },
  badges: {
    table: "badges",
    prefix: "bdg",
    perms: ["badges:manage"],
    cols: ["name", "icon", "criteria", "points", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      str(d.icon ?? old?.icon, "🏆"),
      str(d.criteria ?? old?.criteria),
      num(d.points ?? old?.points, 50),
      old?.created_at || now,
    ],
  },
  pages: {
    table: "pages",
    prefix: "pg",
    perms: ["cms:manage"],
    cols: ["slug", "title", "active", "content", "created_at"],
    toRow: (d, old, now) => {
      const title = str(d.title ?? old?.title).trim();
      const slug = str(d.slug ?? old?.slug, title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
      return [slug, title, boolInt(d.active, old ? old.active : 1), str(d.content ?? old?.content), old?.created_at || now];
    },
  },
  blogs: {
    table: "blogs",
    prefix: "blg",
    perms: ["cms:manage"],
    cols: ["slug", "title", "tag", "active", "author", "body", "published_at"],
    toRow: (d, old, now) => {
      const title = str(d.title ?? old?.title).trim();
      const slug = str(d.slug ?? old?.slug, title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
      return [
        slug,
        title,
        str(d.tag ?? old?.tag, "Training"),
        boolInt(d.active, old ? old.active : 1),
        str(d.author ?? old?.author, "XTREME Coach"),
        str(d.body ?? old?.body),
        str(d.publishedAt ?? old?.published_at, now),
      ];
    },
  },
  notificationTemplates: {
    table: "notification_templates",
    prefix: "ntf",
    perms: ["settings:manage"],
    cols: ["key_name", "name", "channel", "active", "subject", "body", "created_at"],
    toRow: (d, old, now) => [
      str(d.keyName ?? old?.key_name, uid("tpl_key")).trim(),
      str(d.name ?? old?.name).trim(),
      str(d.channel ?? old?.channel, "Email / Push"),
      boolInt(d.active, old ? old.active : 1),
      str(d.subject ?? old?.subject),
      str(d.body ?? old?.body),
      old?.created_at || now,
    ],
  },
  announcements: {
    table: "announcements",
    prefix: "ann",
    perms: ["announcements:manage"],
    cols: ["title", "body", "active", "created_at"],
    toRow: (d, old, now) => [
      str(d.title ?? old?.title).trim(),
      str(d.body ?? old?.body),
      boolInt(d.active, old ? old.active : 1),
      old?.created_at || now,
    ],
  },
  tasks: {
    table: "tasks",
    prefix: "tsk",
    perms: ["tasks:manage"],
    cols: ["title", "assignee_id", "status", "priority", "due_at", "created_at"],
    toRow: (d, old, now) => [
      str(d.title ?? old?.title).trim(),
      d.assigneeId !== undefined ? d.assigneeId || null : old?.assignee_id || null,
      str(d.status ?? old?.status, "Open"),
      str(d.priority ?? old?.priority, "Medium"),
      d.dueAt !== undefined ? d.dueAt || null : old?.due_at || null,
      old?.created_at || now,
    ],
  },
  questionnaires: {
    table: "questionnaires",
    prefix: "q",
    perms: ["settings:manage", "members:edit"],
    cols: ["name", "is_default", "active", "questions_json", "created_at"],
    toRow: (d, old, now) => [
      str(d.name ?? old?.name).trim(),
      boolInt(d.isDefault, old ? old.is_default : 0),
      boolInt(d.active, old ? old.active : 1),
      JSON.stringify(Array.isArray(d.questions) ? d.questions : old ? jparse(old.questions_json, []) : []),
      old?.created_at || now,
    ],
  },
};

function requireAnyPerm(authCtx, perms, res) {
  if (!authCtx) {
    res.json(401, { error: "Authentication required." });
    return false;
  }
  const ok = perms.some((p) => hasPermission(authCtx.userRow, p));
  if (!ok) {
    res.json(403, { error: `Forbidden: requires permission (${perms.join(" or ")}).` });
    return false;
  }
  return true;
}

function handleUpsertCollection(colName, body, authCtx, res) {
  const cfg = COLLECTIONS[colName];
  if (!cfg) return res.json(404, { error: `Unknown collection '${colName}'.` });
  if (!requireAnyPerm(authCtx, cfg.perms, res)) return;

  const now = new Date().toISOString();
  const id = body.id || uid(cfg.prefix);
  const existing = body.id ? sqlite.prepare(`SELECT * FROM ${cfg.table} WHERE id = ?`).get(id) : null;
  const values = cfg.toRow(body, existing, now);
  if (!values[0] && ["groups", "locations", "classes", "templates", "plans", "coupons", "products", "badges"].includes(colName)) {
    return res.json(400, { error: "Required identifier or name cannot be empty." });
  }

  if (existing) {
    const sets = cfg.cols.map((c) => `${c} = ?`).join(", ");
    sqlite.prepare(`UPDATE ${cfg.table} SET ${sets} WHERE id = ?`).run(...values, id);
    writeAudit(authCtx.user.id, "update", colName, id, `Updated ${colName}`);
  } else {
    const colsSql = ["id", ...cfg.cols].join(", ");
    const placeholders = ["?", ...cfg.cols.map(() => "?")].join(", ");
    sqlite.prepare(`INSERT INTO ${cfg.table} (${colsSql}) VALUES (${placeholders})`).run(id, ...values);
    writeAudit(authCtx.user.id, "create", colName, id, `Created ${colName}`);
  }

  const saved = sqlite.prepare(`SELECT * FROM ${cfg.table} WHERE id = ?`).get(id);
  return res.json(existing ? 200 : 201, { item: mapCollectionRow(cfg.table, saved) });
}

function handleDeleteCollection(colName, id, authCtx, res) {
  const cfg = COLLECTIONS[colName];
  if (!cfg) return res.json(404, { error: `Unknown collection '${colName}'.` });
  if (!requireAnyPerm(authCtx, cfg.perms, res)) return;

  if (colName === "groups" && id === "grp_admin") {
    return res.json(400, { error: "Cannot delete the core Admin permission group." });
  }
  const existing = sqlite.prepare(`SELECT id FROM ${cfg.table} WHERE id = ?`).get(id);
  if (!existing) return res.json(404, { error: "Record not found." });

  withTx(() => {
    if (colName === "sessions") sqlite.prepare("DELETE FROM bookings WHERE session_id = ?").run(id);
    if (colName === "classes") {
      const sesIds = sqlite.prepare("SELECT id FROM class_sessions WHERE class_id = ?").all(id);
      sesIds.forEach((s) => sqlite.prepare("DELETE FROM bookings WHERE session_id = ?").run(s.id));
      sqlite.prepare("DELETE FROM class_sessions WHERE class_id = ?").run(id);
    }
    if (colName === "plans") sqlite.prepare("UPDATE users SET plan_id = NULL WHERE plan_id = ?").run(id);
    if (colName === "badges") sqlite.prepare("DELETE FROM user_badges WHERE badge_id = ?").run(id);
    sqlite.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`).run(id);
    writeAudit(authCtx.user.id, "delete", colName, id, `Deleted ${colName}`);
  });

  return res.json(200, { deleted: true, id });
}

function upsertUserRecord(mode, targetId, body, authCtx, res) {
  const isStaff = mode === "staff";
  if (isStaff && !requireAnyPerm(authCtx, ["staff:manage"], res)) return;
  if (!isStaff && !requireAnyPerm(authCtx, targetId ? ["members:edit"] : ["members:create"], res)) return;

  const existing = targetId ? sqlite.prepare("SELECT * FROM users WHERE id = ?").get(targetId) : null;
  if (targetId && !existing) return res.json(404, { error: "User not found." });

  const email = (body.email !== undefined ? String(body.email) : existing?.email || "").trim().toLowerCase();
  if (!email) return res.json(400, { error: "Email is required." });
  const fnCheck = str(body.firstName ?? existing?.first_name).trim();
  const lnCheck = str(body.lastName ?? existing?.last_name).trim();
  if (!fnCheck || !lnCheck) return res.json(400, { error: "First name and last name are required." });

  const conflict = sqlite.prepare("SELECT id FROM users WHERE LOWER(email) = ? AND id != ?").get(email, targetId || "");
  if (conflict) return res.json(409, { error: "An account with this email already exists." });

  const id = targetId || uid("u");
  const now = new Date().toISOString();
  const role = isStaff ? str(body.role ?? existing?.role, "staff") : "member";
  const isSuperAdmin = isStaff ? Boolean(body.isSuperAdmin !== undefined ? body.isSuperAdmin : role === "admin") : false;
  const isInstructor = isStaff ? (body.isInstructor !== undefined ? Boolean(body.isInstructor || role === "instructor") : Boolean(existing?.is_instructor || role === "instructor")) : false;
  const passwordHash = body.passcode || body.password ? hashPassword(body.passcode || body.password) : existing?.password_hash || hashPassword("xtreme123");
  const memberCode = existing?.member_code || genMemberCode();

  if (existing) {
    sqlite
      .prepare(`
        UPDATE users SET
          role = ?, group_id = ?, is_super_admin = ?, is_instructor = ?, is_pt = ?,
          first_name = ?, last_name = ?, email = ?, password_hash = ?,
          phone = ?, gender = ?, dob = ?, rag = ?, address_json = ?,
          status = ?, is_enquiry_lead = ?, plan_id = ?, sub_status = ?,
          auto_renew = ?, request_parq = ?, rfid_card = ?,
          specialty = ?, hours_per_week = ?, weekly_rent = ?
        WHERE id = ?
      `)
      .run(
        role,
        body.groupId !== undefined ? body.groupId || null : existing.group_id,
        isSuperAdmin ? 1 : 0,
        isInstructor ? 1 : 0,
        boolInt(body.isPt, existing.is_pt),
        str(body.firstName ?? existing.first_name).trim(),
        str(body.lastName ?? existing.last_name).trim(),
        email,
        passwordHash,
        str(body.phone ?? existing.phone),
        str(body.gender ?? existing.gender),
        str(body.dob ?? existing.dob),
        str(body.rag ?? existing.rag, "Green"),
        JSON.stringify(body.address ?? jparse(existing.address_json, {})),
        str(body.status ?? existing.status, "Active"),
        boolInt(body.isEnquiryLead, existing.is_enquiry_lead),
        body.planId !== undefined ? body.planId || null : existing.plan_id,
        str(body.subStatus ?? existing.sub_status, "none"),
        boolInt(body.autoRenew, existing.auto_renew),
        boolInt(body.requestParq, existing.request_parq),
        str(body.rfidCard ?? existing.rfid_card),
        str(body.specialty ?? existing.specialty),
        num(body.hoursPerWeek ?? existing.hours_per_week, 0),
        num(body.weeklyRent ?? existing.weekly_rent, 0),
        id
      );
    writeAudit(authCtx.user.id, "update", role, id, `Updated ${email}`);
  } else {
    sqlite
      .prepare(`
        INSERT INTO users (
          id, role, group_id, is_super_admin, is_instructor, is_pt,
          first_name, last_name, email, password_hash, phone, gender, dob, rag,
          address_json, status, is_enquiry_lead, plan_id, sub_status, auto_renew,
          request_parq, parq_completed, rfid_card, specialty, hours_per_week, weekly_rent,
          class_rates_json, insurance_valid, qualification_valid, notes_json, member_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '{}', 1, 1, '[]', ?, ?)
      `)
      .run(
        id,
        role,
        body.groupId || (role === "admin" ? "grp_admin" : role === "staff" ? "grp_sales" : role === "pos" ? "grp_pos" : role === "instructor" ? "grp_instructor" : null),
        isSuperAdmin ? 1 : 0,
        isInstructor ? 1 : 0,
        boolInt(body.isPt, isInstructor ? 1 : 0),
        str(body.firstName).trim(),
        str(body.lastName).trim(),
        email,
        passwordHash,
        str(body.phone),
        str(body.gender),
        str(body.dob),
        str(body.rag, "Green"),
        JSON.stringify(body.address || { line1: "", city: "", state: "", postalCode: "", country: "United States" }),
        str(body.status, isStaff ? "Active" : body.isEnquiryLead ? "Pending" : "Active"),
        boolInt(body.isEnquiryLead, 0),
        body.planId || null,
        str(body.subStatus, "none"),
        boolInt(body.autoRenew, 0),
        boolInt(body.requestParq, 0),
        str(body.rfidCard),
        str(body.specialty),
        num(body.hoursPerWeek, 0),
        num(body.weeklyRent, 0),
        memberCode,
        now
      );
    writeAudit(authCtx.user.id, "create", role, id, `Created ${email}`);
  }

  const saved = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return res.json(existing ? 200 : 201, { user: mapUser(saved) });
}

function handleAdminRoute(req, res, method, urlPath, body, authCtx, createSessionToken) {
  // Collections shorthand: /api/admin/collections/:col or /api/admin/collections/:col/:id
  const colMatch = urlPath.match(/^\/api\/admin\/collections\/([a-zA-Z]+)(?:\/([^/]+))?$/);
  if (colMatch) {
    const [, colName, itemId] = colMatch;
    if ((method === "POST" || method === "PUT") && (!itemId || method === "PUT")) {
      return handleUpsertCollection(colName, itemId ? { ...body, id: itemId } : body, authCtx, res);
    }
    if (method === "DELETE" && itemId) {
      return handleDeleteCollection(colName, itemId, authCtx, res);
    }
  }

  // Reports with range filter
  if (method === "GET" && urlPath === "/api/admin/reports") {
    if (!requireAnyPerm(authCtx, ["reports:view"], res)) return;
    const reqUrl = new URL(req.url, "http://localhost");
    const range = reqUrl.searchParams.get("range") || "monthly";
    const now = Date.now();
    const cutoffMs = range === "daily" ? 864e5 : range === "yearly" ? 365 * 864e5 : 30 * 864e5;
    const cutoffIso = new Date(now - cutoffMs).toISOString();

    const ordersInRange = sqlite.prepare("SELECT total, source, status, created_at FROM orders WHERE created_at >= ?").all(cutoffIso);
    const paidOrders = ordersInRange.filter((o) => o.status === "Paid");
    const revenue = +paidOrders.reduce((s, o) => s + Number(o.total || 0), 0).toFixed(2);
    const orderCount = paidOrders.length;
    const newMembers = sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'member' AND created_at >= ?").get(cutoffIso).c;
    const checkinsAllowed = sqlite.prepare("SELECT COUNT(*) AS c FROM checkins WHERE allowed = 1 AND created_at >= ?").get(cutoffIso).c;
    const bookingsCount = sqlite.prepare("SELECT COUNT(*) AS c FROM bookings WHERE status != 'cancelled' AND created_at >= ?").get(cutoffIso).c;
    const totalMembers = sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'member'").get().c;
    const activeSubs = sqlite.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'member' AND sub_status = 'active'").get().c;

    return res.json(200, { range, cutoffIso, revenue, orderCount, newMembers, checkinsAllowed, bookingsCount, totalMembers, activeSubs });
  }

  // Scheduled lifecycle jobs runner
  if (method === "POST" && urlPath === "/api/admin/jobs/run") {
    if (!requireAnyPerm(authCtx, ["settings:manage"], res)) return;
    const summary = runScheduledJobs();
    writeAudit(authCtx.user.id, "run_jobs", "scheduler", "manual", JSON.stringify(summary));
    return res.json(200, summary);
  }

  // Settings & Addons & Reset
  if ((method === "PUT" || method === "POST") && urlPath === "/api/admin/settings") {
    if (!requireAnyPerm(authCtx, ["settings:manage"], res)) return;
    const { settings } = readSettings();
    const next = { ...settings, ...body };
    sqlite
      .prepare("UPDATE settings SET gym_name = ?, tagline = ?, email = ?, phone = ?, address = ?, currency_symbol = ?, tax_rate = ?, shop_enabled = ?, opening_hours = ?, require_parq = ? WHERE id = 'default'")
      .run(
        str(next.gymName, "XTREME"),
        str(next.tagline),
        str(next.email),
        str(next.phone),
        str(next.address),
        str(next.currencySymbol, "$"),
        num(next.taxRate, 10),
        next.shopEnabled ? 1 : 0,
        str(next.openingHours),
        next.requireParq ? 1 : 0
      );
    writeAudit(authCtx.user.id, "update", "settings", "default", "Updated club settings");
    return res.json(200, { settings: readSettings().settings });
  }

  if (method === "POST" && urlPath === "/api/admin/addons/toggle") {
    if (!requireAnyPerm(authCtx, ["settings:manage"], res)) return;
    const key = str(body.key);
    if (!key) return res.json(400, { error: "Addon key required." });
    const cur = readSettings();
    const addons = { ...cur.addons, [key]: !cur.addons[key] };
    sqlite.prepare("UPDATE settings SET addons_json = ?, shop_enabled = ? WHERE id = 'default'").run(JSON.stringify(addons), addons.shop ? 1 : 0);
    writeAudit(authCtx.user.id, "toggle_addon", "addons", key, String(addons[key]));
    return res.json(200, { key, enabled: addons[key], addons });
  }

  if (method === "POST" && urlPath === "/api/admin/reset-demo") {
    if (!requireAnyPerm(authCtx, ["settings:manage"], res)) return;
    seedDatabase(true);
    return res.json(200, { reset: true });
  }

  // Members & Staff CRUD
  if (method === "POST" && urlPath === "/api/admin/members") return upsertUserRecord("member", null, body, authCtx, res);
  if (method === "PUT" && /^\/api\/admin\/members\/([^/]+)$/.test(urlPath)) {
    return upsertUserRecord("member", urlPath.split("/").pop(), body, authCtx, res);
  }
  if (method === "DELETE" && /^\/api\/admin\/members\/([^/]+)$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["members:edit"], res)) return;
    const id = urlPath.split("/").pop();
    const u = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!u) return res.json(404, { error: "Member not found." });
    if (u.is_super_admin) return res.json(400, { error: "Cannot delete Super Admin." });
    withTx(() => {
      sqlite.prepare("DELETE FROM bookings WHERE user_id = ?").run(id);
      sqlite.prepare("DELETE FROM guest_passes WHERE user_id = ?").run(id);
      sqlite.prepare("DELETE FROM auth_tokens WHERE user_id = ?").run(id);
      sqlite.prepare("DELETE FROM users WHERE id = ?").run(id);
      writeAudit(authCtx.user.id, "delete", "member", id, `Deleted ${u.email}`);
    });
    return res.json(200, { deleted: true, id });
  }

  if (method === "POST" && /^\/api\/admin\/members\/([^/]+)\/notes$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["members:edit", "members:create", "members:enquiry"], res)) return;
    const id = urlPath.split("/")[4];
    const u = sqlite.prepare("SELECT id, notes_json FROM users WHERE id = ?").get(id);
    if (!u) return res.json(404, { error: "Member not found." });
    const text = str(body.text).trim();
    if (!text) return res.json(400, { error: "Note text required." });
    const notes = jparse(u.notes_json, []);
    notes.unshift({ id: uid("nt"), author: `${authCtx.user.firstName} ${authCtx.user.lastName}`, text, at: new Date().toISOString() });
    sqlite.prepare("UPDATE users SET notes_json = ? WHERE id = ?").run(JSON.stringify(notes), id);
    return res.json(200, { notes });
  }

  if (method === "POST" && urlPath === "/api/admin/members/import") {
    if (!requireAnyPerm(authCtx, ["members:create"], res)) return;
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const now = new Date().toISOString();
    const pwHash = hashPassword("xtreme123");
    let count = 0;
    withTx(() => {
      const findStmt = sqlite.prepare("SELECT id FROM users WHERE LOWER(email) = ?");
      const insStmt = sqlite.prepare(`
        INSERT INTO users (id, role, first_name, last_name, email, password_hash, phone, rag, status, is_enquiry_lead, sub_status, notes_json, member_code, created_at)
        VALUES (?, 'member', ?, ?, ?, ?, ?, 'Green', 'Pending', 1, 'none', '[]', ?, ?)
      `);
      for (const r of rows) {
        const email = str(r.email || r.Email).trim().toLowerCase();
        if (!email || findStmt.get(email)) continue;
        insStmt.run(uid("u"), str(r.firstName || r.first_name || r.FirstName, "Member").trim(), str(r.lastName || r.last_name || r.LastName).trim(), email, pwHash, str(r.phone), genMemberCode(), now);
        count += 1;
      }
      writeAudit(authCtx.user.id, "import_csv", "members", String(count), `Imported ${count} rows`);
    });
    return res.json(200, { imported: count });
  }

  if (method === "POST" && /^\/api\/admin\/members\/([^/]+)\/login-as$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["members:impersonate"], res)) return;
    const id = urlPath.split("/")[4];
    const target = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!target) return res.json(404, { error: "Target user not found." });
    const impToken = createSessionToken(target.id, authCtx.user.id);
    writeAudit(authCtx.user.id, "impersonate", "user", target.id, `Logged in as ${target.email}`);
    return res.json(200, { token: impToken, user: mapUser(target), impersonator: authCtx.user });
  }

  if (method === "POST" && urlPath === "/api/admin/staff") return upsertUserRecord("staff", null, body, authCtx, res);
  if (method === "PUT" && /^\/api\/admin\/staff\/([^/]+)$/.test(urlPath)) return upsertUserRecord("staff", urlPath.split("/").pop(), body, authCtx, res);
  if (method === "DELETE" && /^\/api\/admin\/staff\/([^/]+)$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["staff:manage"], res)) return;
    const id = urlPath.split("/").pop();
    const u = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!u) return res.json(404, { error: "Staff account not found." });
    if (u.is_super_admin || id === authCtx.user.id) return res.json(400, { error: "Cannot delete Super Admin or current session user." });
    sqlite.prepare("DELETE FROM auth_tokens WHERE user_id = ?").run(id);
    sqlite.prepare("DELETE FROM users WHERE id = ?").run(id);
    writeAudit(authCtx.user.id, "delete", "staff", id, `Removed ${u.email}`);
    return res.json(200, { deleted: true, id });
  }

  if (method === "PUT" && /^\/api\/admin\/instructors\/([^/]+)$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["instructors:manage"], res)) return;
    const id = urlPath.split("/").pop();
    const u = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!u) return res.json(404, { error: "Instructor not found." });
    sqlite
      .prepare("UPDATE users SET specialty = ?, hours_per_week = ?, weekly_rent = ?, class_rates_json = ?, insurance_valid = ?, qualification_valid = ? WHERE id = ?")
      .run(
        str(body.specialty ?? u.specialty),
        num(body.hoursPerWeek ?? u.hours_per_week, 0),
        num(body.weeklyRent ?? u.weekly_rent, 0),
        JSON.stringify(body.classRates ?? jparse(u.class_rates_json, {})),
        boolInt(body.insuranceValid, u.insurance_valid),
        boolInt(body.qualificationValid, u.qualification_valid),
        id
      );
    writeAudit(authCtx.user.id, "update", "instructor", id, "Updated instructor profile & rates");
    return res.json(200, { user: mapUser(sqlite.prepare("SELECT * FROM users WHERE id = ?").get(id)) });
  }

  // Template Apply to Week
  if (method === "POST" && /^\/api\/admin\/templates\/([^/]+)\/apply$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["templates:manage", "schedules:manage"], res)) return;
    const tplId = urlPath.split("/")[4];
    const tpl = sqlite.prepare("SELECT * FROM templates WHERE id = ?").get(tplId);
    if (!tpl) return res.json(404, { error: "Template not found." });
    const slots = jparse(tpl.slots_json, []);
    const dayIndex = { Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3, Friday: 4, Saturday: 5, Sunday: 6 };
    const start = getStartOfWeek(body.weekStartIso ? new Date(body.weekStartIso) : new Date());
    const now = new Date().toISOString();
    let created = 0;

    withTx(() => {
      const findSes = sqlite.prepare("SELECT id FROM class_sessions WHERE class_id = ? AND start_at = ?");
      const insSes = sqlite.prepare("INSERT INTO class_sessions (id, class_id, instructor_id, location, start_at, capacity, signed_off, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)");
      for (const slot of slots) {
        if (!slot.classId || !sqlite.prepare("SELECT id FROM classes WHERE id = ?").get(slot.classId)) continue;
        const dt = new Date(start);
        dt.setDate(dt.getDate() + (dayIndex[slot.day] ?? 0));
        const [hh, mm] = String(slot.time || "09:00").split(":").map(Number);
        dt.setHours(hh || 9, mm || 0, 0, 0);
        const iso = dt.toISOString();
        if (!findSes.get(slot.classId, iso)) {
          insSes.run(uid("ses"), slot.classId, slot.instructorId || null, slot.location || "Main Turf Arena", iso, num(slot.capacity, 16), now);
          created += 1;
        }
      }
      writeAudit(authCtx.user.id, "apply_template", "templates", tplId, `Created ${created} sessions`);
    });
    return res.json(200, { created });
  }

  // Feedbacks moderation
  if (method === "POST" && /^\/api\/admin\/feedbacks\/([^/]+)\/toggle$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["schedules:manage", "classes:manage"], res)) return;
    const id = urlPath.split("/")[4];
    const fb = sqlite.prepare("SELECT * FROM feedbacks WHERE id = ?").get(id);
    if (!fb) return res.json(404, { error: "Feedback not found." });
    const next = fb.approved ? 0 : 1;
    sqlite.prepare("UPDATE feedbacks SET approved = ? WHERE id = ?").run(next, id);
    return res.json(200, { id, approved: Boolean(next) });
  }
  if (method === "DELETE" && /^\/api\/admin\/feedbacks\/([^/]+)$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["schedules:manage", "classes:manage"], res)) return;
    const id = urlPath.split("/").pop();
    sqlite.prepare("DELETE FROM feedbacks WHERE id = ?").run(id);
    return res.json(200, { deleted: true, id });
  }

  // Front-Desk / Gate Check-In
  if (method === "POST" && urlPath === "/api/admin/checkin") {
    if (!requireAnyPerm(authCtx, ["checkins:manage"], res)) return;
    const code = str(body.code).trim();
    const gate = str(body.gate, "Main Turnstile");
    return res.json(200, performGateCheckIn(code, gate, authCtx.user.id));
  }

  // Orders Status / Refund (restores stock atomically)
  if ((method === "PATCH" || method === "POST") && /^\/api\/admin\/orders\/([^/]+)(?:\/refund)?$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["orders:manage"], res)) return;
    const parts = urlPath.split("/");
    const id = parts[4];
    const isRefund = parts[5] === "refund" || body.status === "Refunded" || body.status === "Cancelled";
    const order = sqlite.prepare("SELECT * FROM orders WHERE id = ?").get(id);
    if (!order) return res.json(404, { error: "Order not found." });

    const nextStatus = parts[5] === "refund" ? "Refunded" : str(body.status, order.status);
    withTx(() => {
      if (isRefund && order.status === "Paid") {
        const items = jparse(order.items_json, []);
        const restock = sqlite.prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
        items.forEach((it) => { if (it.productId && it.qty > 0) restock.run(Number(it.qty), it.productId); });
      }
      sqlite.prepare("UPDATE orders SET status = ? WHERE id = ?").run(nextStatus, id);
      writeAudit(authCtx.user.id, "order_status", "orders", id, `Status -> ${nextStatus}`);
    });
    return res.json(200, { order: mapCollectionRow("orders", sqlite.prepare("SELECT * FROM orders WHERE id = ?").get(id)) });
  }

  // Badges Award
  if (method === "POST" && urlPath === "/api/admin/badges/award") {
    if (!requireAnyPerm(authCtx, ["badges:manage"], res)) return;
    const { userId, badgeId } = body;
    if (!userId || !badgeId) return res.json(400, { error: "userId and badgeId required." });
    const exists = sqlite.prepare("SELECT id FROM user_badges WHERE user_id = ? AND badge_id = ?").get(userId, badgeId);
    if (exists) return res.json(409, { error: "Member already holds this badge." });
    const id = uid("ub");
    const now = new Date().toISOString();
    sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, ?, ?)").run(id, userId, badgeId, now);
    writeAudit(authCtx.user.id, "award_badge", "badges", badgeId, `Awarded to ${userId}`);
    return res.json(201, { userBadge: { id, userId, badgeId, awardedAt: now } });
  }

  // Enquiry Reply
  if (method === "POST" && /^\/api\/admin\/enquiries\/([^/]+)\/reply$/.test(urlPath)) {
    if (!requireAnyPerm(authCtx, ["enquiries:manage"], res)) return;
    const id = urlPath.split("/")[4];
    const enq = sqlite.prepare("SELECT * FROM enquiries WHERE id = ?").get(id);
    if (!enq) return res.json(404, { error: "Enquiry not found." });
    const msgs = jparse(enq.messages_json, []);
    if (str(body.text).trim()) {
      msgs.push({
        author: `${authCtx.user.firstName} ${authCtx.user.lastName}`,
        role: authCtx.user.role,
        text: str(body.text).trim(),
        at: new Date().toISOString(),
      });
    }
    const status = str(body.status || enq.status);
    sqlite.prepare("UPDATE enquiries SET messages_json = ?, status = ? WHERE id = ?").run(JSON.stringify(msgs), status, id);
    dispatchNotification("welcome", enq.sender_email, { firstName: enq.sender_name, memberCode: "Enquiry Update" });
    return res.json(200, { enquiry: mapCollectionRow("enquiries", sqlite.prepare("SELECT * FROM enquiries WHERE id = ?").get(id)) });
  }

  return null;
}

// Shared Check-In engine used by Admin Desk and GateCloud Hardware Webhook
function performGateCheckIn(code, gate = "Main Turnstile", actorId = null) {
  const rawCode = String(code || "").trim();
  const needle = rawCode.toLowerCase();
  const now = new Date().toISOString();

  // Check active guest passes first if GP- code
  if (rawCode.toUpperCase().startsWith("GP-")) {
    const gp = sqlite.prepare("SELECT * FROM guest_passes WHERE UPPER(code) = ?").get(rawCode.toUpperCase());
    if (gp && gp.status === "Active") {
      const id = uid("ck");
      sqlite.prepare("UPDATE guest_passes SET status = 'Used' WHERE id = ?").run(gp.id);
      sqlite.prepare("INSERT INTO checkins (id, user_id, member_code, method, gate, allowed, reason, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)")
        .run(id, gp.user_id, gp.code, "Guest Pass", gate, `Guest Pass (${gp.guest_name})`, now);
      return { allowed: true, record: mapCollectionRow("checkins", sqlite.prepare("SELECT * FROM checkins WHERE id = ?").get(id)), user: null };
    }
  }

  const userRow = sqlite
    .prepare("SELECT * FROM users WHERE member_code = ? OR LOWER(COALESCE(rfid_card, '')) = ? OR LOWER(email) = ?")
    .get(rawCode, needle, needle);

  if (!userRow) {
    const id = uid("ck");
    sqlite
      .prepare("INSERT INTO checkins (id, user_id, member_code, method, gate, allowed, reason, created_at) VALUES (?, NULL, ?, 'QR / RFID', ?, 0, 'Unknown pass or RFID card', ?)")
      .run(id, rawCode, gate, now);
    return { allowed: false, record: mapCollectionRow("checkins", sqlite.prepare("SELECT * FROM checkins WHERE id = ?").get(id)), user: null };
  }

  const plan = userRow.plan_id ? sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(userRow.plan_id) : null;
  const allowed = userRow.role !== "member" || (userRow.status === "Active" && userRow.sub_status === "active");
  const reason = allowed
    ? plan
      ? `Active ${plan.name}`
      : `${userRow.role.toUpperCase()} Access`
    : `Access denied (${userRow.status} / ${userRow.sub_status})`;
  const method = userRow.rfid_card && userRow.rfid_card.toLowerCase() === needle ? "RFID Card" : "QR / Code";

  const id = uid("ck");
  withTx(() => {
    sqlite
      .prepare("INSERT INTO checkins (id, user_id, member_code, method, gate, allowed, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, userRow.id, userRow.member_code, method, gate, allowed ? 1 : 0, reason, now);

    if (allowed) {
      const hasFirst = sqlite.prepare("SELECT id FROM user_badges WHERE user_id = ? AND badge_id = 'bdg_first'").get(userRow.id);
      if (!hasFirst) {
        sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, 'bdg_first', ?)").run(uid("ub"), userRow.id, now);
      }
    }
    if (actorId) writeAudit(actorId, "checkin", "users", userRow.id, `${gate}: ${allowed ? "Allowed" : "Denied"}`);
  });

  return {
    allowed,
    record: mapCollectionRow("checkins", sqlite.prepare("SELECT * FROM checkins WHERE id = ?").get(id)),
    user: mapUser(userRow),
  };
}

module.exports = { handleAdminRoute, performGateCheckIn };
