// XTREME Gym REST API Client & Synchronized State Cache
// Talks directly to /api/* (SQLite locally, Firebase Cloud Functions in production).

const TOKEN_KEY = "xtreme_auth_token_v1";
const CART_KEY = "xtreme_gym_cart_v3";

export const ALL_PERMISSIONS = [
  "dashboard:view",
  "members:list",
  "members:create",
  "members:edit",
  "members:enquiry",
  "members:impersonate",
  "reports:view",
  "checkins:manage",
  "gatecloud:manage",
  "classes:view",
  "classes:manage",
  "schedules:view",
  "schedules:manage",
  "templates:manage",
  "instructors:manage",
  "plans:view",
  "plans:manage",
  "coupons:manage",
  "announcements:view",
  "announcements:manage",
  "enquiries:manage",
  "tasks:manage",
  "products:view",
  "products:manage",
  "orders:manage",
  "pos:operate",
  "cms:manage",
  "fitness:manage",
  "badges:manage",
  "staff:manage",
  "settings:manage",
];

export const ROLE_META = {
  admin: { label: "Super Admin", portal: "/admin" },
  staff: { label: "Sales & Front Desk", portal: "/admin" },
  pos: { label: "POS Cashier", portal: "/pos" },
  instructor: { label: "Instructor / Coach", portal: "/instructor" },
  member: { label: "Member", portal: "/member" },
};

export const uid = (prefix = "id") =>
  `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

export const genMemberCode = () =>
  String(Math.floor(1000000000 + Math.random() * 8999999999));

const EMPTY_STATE = {
  settings: { gymName: "XTREME", tagline: "", currencySymbol: "$", taxRate: 10, shopEnabled: true, openingHours: "", requireParq: true },
  addons: {},
  plans: [],
  coupons: [],
  taxes: [],
  paymentMethods: [],
  groups: [],
  users: [],
  locations: [],
  classes: [],
  templates: [],
  sessions: [],
  bookings: [],
  feedbacks: [],
  questionnaires: [],
  parqSubmissions: [],
  gateClouds: [],
  checkins: [],
  guestPasses: [],
  categories: [],
  shopLocations: [],
  products: [],
  orders: [],
  equipments: [],
  exercises: [],
  workoutPlans: [],
  workoutHistories: [],
  dietMenus: [],
  badges: [],
  userBadges: [],
  friendships: [],
  pages: [],
  blogs: [],
  notificationTemplates: [],
  notificationLogs: [],
  announcements: [],
  enquiries: [],
  tasks: [],
  auditLogs: [],
  whiteLabel: null,
  tenant: null,
  presets: [],
  saasPlans: [],
};

const _cache = {
  user: null,
  impersonator: null,
  state: structuredClone(EMPTY_STATE),
  ready: false,
};

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function setToken(tok) {
  if (tok) localStorage.setItem(TOKEN_KEY, tok);
  else localStorage.removeItem(TOKEN_KEY);
}

function getTenantSlug() {
  try {
    return new URLSearchParams(window.location.search).get("tenant") || "";
  } catch {
    return "";
  }
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const tok = getToken();
  if (tok && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${tok}`;
  }
  const slug = getTenantSlug();
  if (slug && !headers["X-Tenant-Slug"]) {
    headers["X-Tenant-Slug"] = slug;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const db = {
  async init() {
    if (getToken()) {
      const res = await apiFetch("/api/session");
      if (res.authenticated) {
        _cache.user = res.user;
        _cache.impersonator = res.impersonator || null;
        _cache.state = { ...structuredClone(EMPTY_STATE), ...res.state };
        _cache.ready = true;
        return;
      }
      setToken("");
      _cache.user = null;
      _cache.impersonator = null;
      _cache.state = { ...structuredClone(EMPTY_STATE), ...res.state };
      _cache.ready = true;
      return;
    }
    await this.bootstrap();
    _cache.ready = true;
  },

  async bootstrap() {
    const pub = await apiFetch("/api/public/bootstrap");
    _cache.user = null;
    _cache.impersonator = null;
    _cache.state = { ...structuredClone(EMPTY_STATE), ...pub };
    return _cache.state;
  },

  async sync() {
    if (!getToken()) return this.bootstrap();
    const res = await apiFetch("/api/state");
    _cache.user = res.user;
    _cache.impersonator = res.impersonator || null;
    _cache.state = { ...structuredClone(EMPTY_STATE), ...res.state };
    return _cache.state;
  },

  getState() {
    return _cache.state;
  },
  getSettings() {
    return _cache.state.settings || EMPTY_STATE.settings;
  },
  hasAddon(key) {
    return Boolean(_cache.state.addons?.[key]);
  },
  backendMode() {
    return "SQLite REST API";
  },

  currentUser() {
    return _cache.user;
  },
  impersonator() {
    return _cache.impersonator;
  },
  getUserPermissions(user) {
    if (!user) return [];
    if (user.isSuperAdmin || user.role === "admin") return ["*"];
    if (Array.isArray(user.permissions) && user.permissions.length) return user.permissions;
    const grp = (_cache.state.groups || []).find((g) => g.id === user.groupId);
    return grp ? grp.permissions : [];
  },
  hasPermission(user, perm) {
    if (!user) return false;
    if (user.isSuperAdmin || user.role === "admin") return true;
    const perms = this.getUserPermissions(user);
    return perms.includes("*") || perms.includes(perm);
  },

  // Auth & Password Lifecycle
  async login(email, passcode) {
    const res = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, passcode }),
    });
    setToken(res.token);
    await this.sync();
    return _cache.user;
  },
  async signup(payload) {
    const res = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setToken(res.token);
    await this.sync();
    return _cache.user;
  },
  async logout() {
    try {
      if (getToken()) await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {}
    setToken("");
    await this.bootstrap();
  },
  async forgotPassword(email) {
    return apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
  async resetPassword(token, newPassword) {
    return apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    });
  },
  async changePassword(currentPassword, newPassword) {
    return apiFetch("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
  async updateProfile(patch) {
    const res = await apiFetch("/api/auth/me", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
    await this.sync();
    return res.user;
  },
  async loginAs(targetUserId) {
    const res = await apiFetch(`/api/admin/members/${encodeURIComponent(targetUserId)}/login-as`, {
      method: "POST",
    });
    setToken(res.token);
    await this.sync();
    return _cache.user;
  },
  async exitImpersonation() {
    const res = await apiFetch("/api/auth/exit-impersonation", { method: "POST" });
    setToken(res.token);
    await this.sync();
    return _cache.user;
  },

  // Settings, Addons, Jobs, Reports & Reset
  async updateSettings(patch) {
    const res = await apiFetch("/api/admin/settings", { method: "PUT", body: JSON.stringify(patch) });
    await this.sync();
    return res.settings;
  },
  async toggleAddon(key) {
    const res = await apiFetch("/api/admin/addons/toggle", { method: "POST", body: JSON.stringify({ key }) });
    await this.sync();
    return res.enabled;
  },
  async resetDemo() {
    await apiFetch("/api/admin/reset-demo", { method: "POST" });
    setToken("");
    await this.bootstrap();
  },
  async fetchReports(range = "monthly") {
    return apiFetch(`/api/admin/reports?range=${encodeURIComponent(range)}`);
  },
  async runScheduledJobs() {
    const res = await apiFetch("/api/admin/jobs/run", { method: "POST" });
    await this.sync();
    return res;
  },

  // Coupons
  previewDiscount(amount, code) {
    const base = Number(amount || 0);
    if (!code) return { valid: false, discount: 0, finalPrice: base, coupon: null };
    const cpn = (_cache.state.coupons || []).find((c) => c.code.toUpperCase() === String(code).trim().toUpperCase());
    if (!cpn || !cpn.active) throw new Error("Coupon is invalid or inactive.");
    if (cpn.expiresAt && new Date(cpn.expiresAt) < new Date()) throw new Error("Coupon has expired.");
    if (cpn.maxUses && cpn.usedCount >= cpn.maxUses) throw new Error("Coupon usage limit reached.");
    const disc = cpn.type === "percent" ? +(base * (cpn.value / 100)).toFixed(2) : Math.min(base, Number(cpn.value));
    return { valid: true, discount: disc, finalPrice: +Math.max(0, base - disc).toFixed(2), coupon: cpn };
  },
  async previewDiscountAsync(amount, code) {
    return apiFetch("/api/coupons/preview", {
      method: "POST",
      body: JSON.stringify({ amount, code }),
    });
  },

  // Subscriptions & Bookings
  async subscribeMember(userId, planId, paymentMethod = "Card", couponCode = "") {
    const res = await apiFetch("/api/member/subscribe", {
      method: "POST",
      body: JSON.stringify({ userId, planId, paymentMethod, couponCode }),
    });
    await this.sync();
    return res.user;
  },
  async toggleAutoRenew(userId) {
    const res = await apiFetch("/api/member/auto-renew", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
    await this.sync();
    return res.user;
  },
  async cancelSubscription(userId) {
    const res = await apiFetch("/api/member/cancel-subscription", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
    await this.sync();
    return res.user;
  },
  async applyTemplateToWeek(templateId, weekStartIso) {
    const res = await apiFetch(`/api/admin/templates/${encodeURIComponent(templateId)}/apply`, {
      method: "POST",
      body: JSON.stringify({ weekStartIso }),
    });
    await this.sync();
    return res.created;
  },
  async bookSession(userId, sessionId, addon = "") {
    const res = await apiFetch("/api/bookings", {
      method: "POST",
      body: JSON.stringify({ userId, sessionId, addon }),
    });
    await this.sync();
    return res.booking;
  },
  async cancelBooking(bookingId) {
    const res = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: "POST" });
    await this.sync();
    return res.booking;
  },
  async markAttendance(bookingId, attended) {
    const res = await apiFetch("/api/instructor/attendance", {
      method: "POST",
      body: JSON.stringify({ bookingId, attended }),
    });
    await this.sync();
    return res.booking;
  },
  async signOffSession(sessionId) {
    const res = await apiFetch(`/api/instructor/sessions/${encodeURIComponent(sessionId)}/sign-off`, { method: "POST" });
    await this.sync();
    return res.session;
  },

  // Check-ins & GateCloud Webhook
  async checkInByCode(code, gate = "Main Turnstile") {
    const res = await apiFetch("/api/admin/checkin", {
      method: "POST",
      body: JSON.stringify({ code, gate }),
    });
    await this.sync();
    return res;
  },
  async triggerGateWebhook(webhookToken, code) {
    const res = await apiFetch("/api/gatecloud/webhook", {
      method: "POST",
      headers: { "G-Token": webhookToken },
      body: JSON.stringify({ code }),
    });
    if (getToken()) await this.sync();
    return res;
  },

  // PAR-Q, Guest Passes, Orders, Feedback, Workouts, Badges, Friends
  async submitParq(userId, questionnaireId, answers) {
    const res = await apiFetch("/api/member/parq", {
      method: "POST",
      body: JSON.stringify({ userId, questionnaireId, answers }),
    });
    await this.sync();
    return res.user;
  },
  async issueGuestPass(userId, guestName, guestEmail, visitDate) {
    const res = await apiFetch("/api/member/guest-passes", {
      method: "POST",
      body: JSON.stringify({ userId, guestName, guestEmail, visitDate }),
    });
    await this.sync();
    return res.guestPass;
  },
  getCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    } catch {
      return [];
    }
  },
  setCart(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  },
  async placeOrder(payload) {
    const res = await apiFetch("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await this.sync();
    return res.order;
  },
  async updateOrderStatus(orderId, status) {
    const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await this.sync();
    return res.order;
  },
  async refundOrder(orderId) {
    const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, { method: "POST" });
    await this.sync();
    return res.order;
  },
  async submitFeedback(payload) {
    const res = await apiFetch("/api/member/feedback", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await this.sync();
    return res.feedback;
  },
  async toggleFeedback(id) {
    const res = await apiFetch(`/api/admin/feedbacks/${encodeURIComponent(id)}/toggle`, { method: "POST" });
    await this.sync();
    return res;
  },
  async deleteFeedback(id) {
    await apiFetch(`/api/admin/feedbacks/${encodeURIComponent(id)}`, { method: "DELETE" });
    await this.sync();
  },
  async logWorkout(userId, workoutPlanId, durationMin) {
    const res = await apiFetch(`/api/member/workouts/${encodeURIComponent(workoutPlanId)}/log`, {
      method: "POST",
      body: JSON.stringify({ durationMin }),
    });
    await this.sync();
    return res.record;
  },
  async awardBadge(userId, badgeId) {
    const res = await apiFetch("/api/admin/badges/award", {
      method: "POST",
      body: JSON.stringify({ userId, badgeId }),
    });
    await this.sync();
    return res.userBadge;
  },
  async addFriend(userId, friendId) {
    const res = await apiFetch("/api/member/friends", {
      method: "POST",
      body: JSON.stringify({ friendId }),
    });
    await this.sync();
    return res.friendship;
  },
  async removeFriend(friendshipId) {
    await apiFetch(`/api/member/friends/${encodeURIComponent(friendshipId)}`, { method: "DELETE" });
    await this.sync();
  },

  // Members, Staff, Instructors, Notes, CSV, Enquiries, Generic Collection CRUD
  async upsertMember(record) {
    const path = record.id ? `/api/admin/members/${encodeURIComponent(record.id)}` : "/api/admin/members";
    const res = await apiFetch(path, { method: record.id ? "PUT" : "POST", body: JSON.stringify(record) });
    await this.sync();
    return res.user;
  },
  async deleteMember(id) {
    await apiFetch(`/api/admin/members/${encodeURIComponent(id)}`, { method: "DELETE" });
    await this.sync();
  },
  async upsertStaff(record) {
    const path = record.id ? `/api/admin/staff/${encodeURIComponent(record.id)}` : "/api/admin/staff";
    const res = await apiFetch(path, { method: record.id ? "PUT" : "POST", body: JSON.stringify(record) });
    await this.sync();
    return res.user;
  },
  async deleteStaff(id) {
    await apiFetch(`/api/admin/staff/${encodeURIComponent(id)}`, { method: "DELETE" });
    await this.sync();
  },
  async updateInstructor(id, record) {
    const res = await apiFetch(`/api/admin/instructors/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(record),
    });
    await this.sync();
    return res.user;
  },
  async addMemberNote(memberId, _author, text) {
    const res = await apiFetch(`/api/admin/members/${encodeURIComponent(memberId)}/notes`, {
      method: "POST",
      body: JSON.stringify({ text }),
    });
    await this.sync();
    return res.notes;
  },
  async importMembersCsv(rows) {
    const res = await apiFetch("/api/admin/members/import", {
      method: "POST",
      body: JSON.stringify({ rows }),
    });
    await this.sync();
    return res.imported;
  },
  async upsert(collection, record) {
    if (collection === "users") {
      if (record.id && record.classRates !== undefined && !record.email) {
        return this.updateInstructor(record.id, record);
      }
      if (!record.role || record.role === "member") return this.upsertMember(record);
      return this.upsertStaff(record);
    }
    const path = record.id
      ? `/api/admin/collections/${encodeURIComponent(collection)}/${encodeURIComponent(record.id)}`
      : `/api/admin/collections/${encodeURIComponent(collection)}`;
    const res = await apiFetch(path, { method: record.id ? "PUT" : "POST", body: JSON.stringify(record) });
    await this.sync();
    return res.item;
  },
  async remove(collection, id) {
    if (collection === "users") return this.deleteMember(id);
    if (collection === "feedbacks") return this.deleteFeedback(id);
    await apiFetch(`/api/admin/collections/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, { method: "DELETE" });
    await this.sync();
  },
  async addEnquiry({ userId, senderName, senderEmail, subject, text }) {
    const path = getToken() && userId ? "/api/enquiries" : "/api/public/enquiry";
    const res = await apiFetch(path, {
      method: "POST",
      body: JSON.stringify({ senderName, senderEmail, subject, text }),
    });
    if (getToken()) await this.sync();
    return res.enquiry;
  },
  async replyEnquiry(enquiryId, _author, _role, text, status) {
    const res = await apiFetch(`/api/admin/enquiries/${encodeURIComponent(enquiryId)}/reply`, {
      method: "POST",
      body: JSON.stringify({ text, status }),
    });
    await this.sync();
    return res.enquiry;
  },

  // White-Label Theme Studio, Multi-Tenant SaaS & Web Setup Wizard
  getWhiteLabel() {
    return _cache.state.whiteLabel || { brandName: _cache.state.settings?.gymName || "XTREME", shortMark: "X", theme: {} };
  },
  async runInstaller(payload) {
    const res = await apiFetch("/api/install/run", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.token) setToken(res.token);
    _cache.state.whiteLabel = res.whiteLabel;
    await this.sync();
    return res;
  },
  async registerTenant(payload) {
    return apiFetch("/api/tenants/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async fetchSaasOverview() {
    return apiFetch("/api/saas/overview");
  },
  async saveWhiteLabel(payload) {
    const res = await apiFetch("/api/saas/whitelabel", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    _cache.state.whiteLabel = res.whiteLabel;
    await this.sync();
    return res;
  },
  async resetWhiteLabel(preset) {
    const res = await apiFetch("/api/saas/whitelabel/reset", {
      method: "POST",
      body: JSON.stringify({ preset }),
    });
    _cache.state.whiteLabel = res.whiteLabel;
    await this.sync();
    return res;
  },
  async createTenant(payload) {
    return apiFetch("/api/saas/tenants", { method: "POST", body: JSON.stringify(payload) });
  },
  async updateTenant(id, payload) {
    return apiFetch(`/api/saas/tenants/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) });
  },
  async deleteTenant(id) {
    return apiFetch(`/api/saas/tenants/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async createSaasPlan(payload) {
    return apiFetch("/api/saas/plans", { method: "POST", body: JSON.stringify(payload) });
  },
  async deleteSaasPlan(id) {
    return apiFetch(`/api/saas/plans/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
