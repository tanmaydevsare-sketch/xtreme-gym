// Cryptographic authentication, RBAC permissions, notifications outbox & audit logging
const crypto = require("crypto");
const { sqlite, jparse } = require("./db");

const TOKEN_SECRET = process.env.XTREME_TOKEN_SECRET || "xtreme-local-dev-secret-change-in-prod";

const uid = (prefix = "id") =>
  `${prefix}_${crypto.randomBytes(4).toString("hex")}${Date.now().toString(36).slice(-4)}`;

const genMemberCode = () =>
  String(Math.floor(1000000000 + Math.random() * 8999999999));

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function signToken(rawToken) {
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(rawToken).digest("hex").slice(0, 24);
  return `${rawToken}.${sig}`;
}

function verifySignedToken(signed) {
  if (!signed || !signed.includes(".")) return null;
  const [rawToken, sig] = signed.split(".");
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(rawToken).digest("hex").slice(0, 24);
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return rawToken;
}

function createSessionToken(userId, impersonatorId = null) {
  const raw = crypto.randomBytes(24).toString("hex");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 864e5).toISOString();
  sqlite
    .prepare("INSERT INTO auth_tokens (token, user_id, impersonator_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(raw, userId, impersonatorId, expiresAt, now);
  return signToken(raw);
}

function revokeToken(signed) {
  const raw = verifySignedToken(signed);
  if (raw) sqlite.prepare("DELETE FROM auth_tokens WHERE token = ?").run(raw);
}

function getUserPermissions(userRow) {
  if (!userRow) return [];
  if (userRow.is_super_admin || userRow.role === "admin") return ["*"];
  if (userRow.role === "member") return ["member:portal"];
  if (!userRow.group_id) return [];
  const grp = sqlite.prepare("SELECT permissions_json FROM groups WHERE id = ?").get(userRow.group_id);
  return grp ? jparse(grp.permissions_json, []) : [];
}

function hasPermission(userRow, perm) {
  if (!userRow) return false;
  const perms = getUserPermissions(userRow);
  return perms.includes("*") || perms.includes(perm);
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    groupId: row.group_id,
    isSuperAdmin: Boolean(row.is_super_admin),
    isInstructor: Boolean(row.is_instructor),
    isPt: Boolean(row.is_pt),
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone || "",
    gender: row.gender || "",
    dob: row.dob || "",
    rag: row.rag || "Green",
    address: jparse(row.address_json, {}),
    status: row.status,
    isEnquiryLead: Boolean(row.is_enquiry_lead),
    planId: row.plan_id,
    subStatus: row.sub_status || "none",
    autoRenew: Boolean(row.auto_renew),
    subStartsAt: row.sub_starts_at,
    subEndsAt: row.sub_ends_at,
    classesUsed: Number(row.classes_used || 0),
    guestPassesUsed: Number(row.guest_passes_used || 0),
    usageResetAt: row.usage_reset_at,
    requestParq: Boolean(row.request_parq),
    parqCompleted: Boolean(row.parq_completed),
    parqSubmittedAt: row.parq_submitted_at,
    rfidCard: row.rfid_card || "",
    specialty: row.specialty || "",
    hoursPerWeek: Number(row.hours_per_week || 0),
    weeklyRent: Number(row.weekly_rent || 0),
    classRates: jparse(row.class_rates_json, {}),
    insuranceValid: Boolean(row.insurance_valid),
    qualificationValid: Boolean(row.qualification_valid),
    notes: jparse(row.notes_json, []),
    memberCode: row.member_code,
    permissions: getUserPermissions(row),
    createdAt: row.created_at,
  };
}

function resolveAuth(req) {
  const hdr = req.headers["authorization"] || "";
  const tokenStr = hdr.startsWith("Bearer ") ? hdr.slice(7).trim() : null;
  if (!tokenStr) return null;
  const raw = verifySignedToken(tokenStr);
  if (!raw) return null;
  const sess = sqlite.prepare("SELECT * FROM auth_tokens WHERE token = ?").get(raw);
  if (!sess) return null;
  if (new Date(sess.expires_at) < new Date()) {
    sqlite.prepare("DELETE FROM auth_tokens WHERE token = ?").run(raw);
    return null;
  }
  const userRow = sqlite.prepare("SELECT * FROM users WHERE id = ?").get(sess.user_id);
  if (!userRow) return null;
  if (userRow.status !== "Active" && userRow.role !== "member") return null;
  const impersonatorRow = sess.impersonator_id
    ? sqlite.prepare("SELECT * FROM users WHERE id = ?").get(sess.impersonator_id)
    : null;
  return {
    token: tokenStr,
    rawToken: raw,
    userRow,
    user: mapUser(userRow),
    impersonator: mapUser(impersonatorRow),
  };
}

function dispatchNotification(templateKey, recipient, vars = {}) {
  const tpl = sqlite.prepare("SELECT * FROM notification_templates WHERE key_name = ? AND active = 1").get(templateKey);
  if (!tpl) return null;
  const interpolate = (str) =>
    String(str || "").replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
  const subject = interpolate(tpl.subject);
  const body = interpolate(tpl.body);
  const id = uid("nlog");
  sqlite
    .prepare(
      "INSERT INTO notification_logs (id, template_key, recipient, channel, subject, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, templateKey, recipient || "system", tpl.channel, subject, body, "Queued/Logged", new Date().toISOString());
  return { id, templateKey, recipient, subject, body };
}

function writeAudit(actorId, action, entity, entityId = "", details = "") {
  sqlite
    .prepare("INSERT INTO audit_logs (id, actor_id, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(uid("aud"), actorId || null, action, entity, String(entityId || ""), details, new Date().toISOString());
}

module.exports = {
  uid,
  genMemberCode,
  hashPassword,
  verifyPassword,
  createSessionToken,
  revokeToken,
  getUserPermissions,
  hasPermission,
  mapUser,
  resolveAuth,
  dispatchNotification,
  writeAudit,
};
