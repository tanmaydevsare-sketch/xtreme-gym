// Reads SQLite rows into role-scoped JSON payloads for the frontend
const { sqlite, jparse } = require("./db");
const { mapUser, hasPermission } = require("./auth");

function readSettings() {
  const s = sqlite.prepare("SELECT * FROM settings WHERE id = 'default'").get();
  if (!s) return { addons: {} };
  return {
    settings: {
      gymName: s.gym_name,
      tagline: s.tagline,
      email: s.email,
      phone: s.phone,
      address: s.address,
      currencySymbol: s.currency_symbol,
      taxRate: Number(s.tax_rate),
      shopEnabled: Boolean(s.shop_enabled),
      openingHours: s.opening_hours,
      requireParq: Boolean(s.require_parq),
    },
    addons: jparse(s.addons_json, {}),
  };
}

function mapCollectionRow(table, r) {
  switch (table) {
    case "groups":
      return { id: r.id, name: r.name, description: r.description, permissions: jparse(r.permissions_json, []), createdAt: r.created_at };
    case "plans":
      return { id: r.id, name: r.name, price: Number(r.price), interval: r.interval, classCredits: Number(r.class_credits), guestPasses: Number(r.guest_passes), active: Boolean(r.active), features: jparse(r.features_json, []), description: r.description };
    case "coupons":
      return { id: r.id, code: r.code, type: r.type, value: Number(r.value), maxUses: Number(r.max_uses), usedCount: Number(r.used_count), active: Boolean(r.active), expiresAt: r.expires_at };
    case "taxes":
      return { id: r.id, country: r.country, label: r.label, rate: Number(r.rate), active: Boolean(r.active) };
    case "payment_methods":
      return { id: r.id, provider: r.provider, name: r.name, active: Boolean(r.active), mode: r.mode };
    case "locations":
      return { id: r.id, label: r.label, capacity: Number(r.capacity), active: Boolean(r.active) };
    case "classes":
      return { id: r.id, name: r.name, category: r.category, durationMin: Number(r.duration_min), capacity: Number(r.capacity), addons: jparse(r.addons_json, []), description: r.description, active: Boolean(r.active) };
    case "templates":
      return { id: r.id, name: r.name, active: Boolean(r.active), slots: jparse(r.slots_json, []) };
    case "class_sessions":
      return { id: r.id, classId: r.class_id, instructorId: r.instructor_id, location: r.location, startAt: r.start_at, capacity: Number(r.capacity), signedOff: Boolean(r.signed_off) };
    case "bookings":
      return { id: r.id, sessionId: r.session_id, userId: r.user_id, addon: r.addon || "", status: r.status, attended: r.attended === null ? null : Boolean(r.attended), createdAt: r.created_at };
    case "feedbacks":
      return { id: r.id, sessionId: r.session_id, userId: r.user_id, classRating: Number(r.class_rating), instructorRating: Number(r.instructor_rating), difficultyRating: Number(r.difficulty_rating), rating: Number(r.rating), comment: r.comment, approved: Boolean(r.approved), createdAt: r.created_at };
    case "questionnaires":
      return { id: r.id, name: r.name, isDefault: Boolean(r.is_default), active: Boolean(r.active), questions: jparse(r.questions_json, []) };
    case "parq_submissions":
      return { id: r.id, userId: r.user_id, questionnaireId: r.questionnaire_id, answers: jparse(r.answers_json, {}), submittedAt: r.submitted_at };
    case "gate_clouds":
      return { id: r.id, doorNumber: r.door_number, doorName: r.door_name, controller: r.controller, readerType: r.reader_type, status: r.status, webhookToken: r.webhook_token };
    case "checkins":
      return { id: r.id, userId: r.user_id, memberCode: r.member_code, method: r.method, gate: r.gate, allowed: Boolean(r.allowed), reason: r.reason, createdAt: r.created_at };
    case "guest_passes":
      return { id: r.id, userId: r.user_id, guestName: r.guest_name, guestEmail: r.guest_email, code: r.code, status: r.status, visitDate: r.visit_date, createdAt: r.created_at };
    case "products":
      return { id: r.id, sku: r.sku, name: r.name, category: r.category, vendor: r.vendor, variant: r.variant, price: Number(r.price), stock: Number(r.stock), location: r.location };
    case "orders":
      return { id: r.id, userId: r.user_id, customerName: r.customer_name, source: r.source, paymentMethod: r.payment_method, status: r.status, items: jparse(r.items_json, []), subtotal: Number(r.subtotal), discount: Number(r.discount), tax: Number(r.tax), total: Number(r.total), createdAt: r.created_at };
    case "equipments":
      return { id: r.id, name: r.name, zone: r.zone };
    case "exercises":
      return { id: r.id, name: r.name, muscleGroup: r.muscle_group, difficulty: r.difficulty, equipmentId: r.equipment_id, sets: Number(r.sets), reps: r.reps, restSec: Number(r.rest_sec), instructions: r.instructions };
    case "workout_plans":
      return { id: r.id, name: r.name, goal: r.goal, level: r.level, durationWeeks: Number(r.duration_weeks), assignedUserIds: jparse(r.assigned_user_ids_json, []), exerciseIds: jparse(r.exercise_ids_json, []), description: r.description };
    case "workout_histories":
      return { id: r.id, userId: r.user_id, workoutPlanId: r.workout_plan_id, durationMin: Number(r.duration_min), caloriesEst: Number(r.calories_est), completedAt: r.completed_at };
    case "diet_menus":
      return { id: r.id, name: r.name, goal: r.goal, calories: Number(r.calories), proteinG: Number(r.protein_g), carbsG: Number(r.carbs_g), fatsG: Number(r.fats_g), assignedUserIds: jparse(r.assigned_user_ids_json, []), meals: jparse(r.meals_json, []) };
    case "badges":
      return { id: r.id, name: r.name, icon: r.icon, criteria: r.criteria, points: Number(r.points) };
    case "user_badges":
      return { id: r.id, userId: r.user_id, badgeId: r.badge_id, awardedAt: r.awarded_at };
    case "friendships":
      return { id: r.id, userId: r.user_id, friendId: r.friend_id, status: r.status, createdAt: r.created_at };
    case "pages":
      return { id: r.id, slug: r.slug, title: r.title, active: Boolean(r.active), content: r.content };
    case "blogs":
      return { id: r.id, slug: r.slug, title: r.title, tag: r.tag, active: Boolean(r.active), author: r.author, body: r.body, publishedAt: r.published_at };
    case "notification_templates":
      return { id: r.id, keyName: r.key_name, name: r.name, channel: r.channel, active: Boolean(r.active), subject: r.subject, body: r.body };
    case "notification_logs":
      return { id: r.id, templateKey: r.template_key, recipient: r.recipient, channel: r.channel, subject: r.subject, body: r.body, status: r.status, createdAt: r.created_at };
    case "announcements":
      return { id: r.id, title: r.title, body: r.body, active: Boolean(r.active), createdAt: r.created_at };
    case "enquiries":
      return { id: r.id, userId: r.user_id, senderName: r.sender_name, senderEmail: r.sender_email, subject: r.subject, status: r.status, messages: jparse(r.messages_json, []), createdAt: r.created_at };
    case "tasks":
      return { id: r.id, title: r.title, assigneeId: r.assignee_id, status: r.status, priority: r.priority, dueAt: r.due_at, createdAt: r.created_at };
    case "audit_logs":
      return { id: r.id, actorId: r.actor_id, action: r.action, entity: r.entity, entityId: r.entity_id, details: r.details, createdAt: r.created_at };
    default:
      return r;
  }
}

const all = (table, orderBy = "") =>
  sqlite.prepare(`SELECT * FROM ${table} ${orderBy}`).all().map((r) => mapCollectionRow(table, r));

function getPublicBootstrap() {
  const { settings, addons } = readSettings();
  const coaches = sqlite
    .prepare("SELECT id, first_name, last_name, specialty, role FROM users WHERE role = 'instructor' OR is_instructor = 1")
    .all()
    .map((u) => ({ id: u.id, firstName: u.first_name, lastName: u.last_name, specialty: u.specialty, role: u.role }));

  return {
    settings,
    addons,
    plans: all("plans", "ORDER BY price ASC").filter((p) => p.active),
    classes: all("classes").filter((c) => c.active),
    locations: all("locations").filter((l) => l.active),
    sessions: all("class_sessions", "ORDER BY start_at ASC"),
    bookings: sqlite.prepare("SELECT id, session_id, status FROM bookings WHERE status != 'cancelled'").all().map((b) => ({
      id: b.id, sessionId: b.session_id, status: b.status,
    })),
    users: coaches,
    announcements: all("announcements", "ORDER BY created_at DESC").filter((a) => a.active),
    pages: all("pages").filter((p) => p.active),
    blogs: all("blogs", "ORDER BY published_at DESC").filter((b) => b.active),
  };
}

function getStateForUser(authCtx) {
  const { settings, addons } = readSettings();
  const user = authCtx.userRow;
  const isStaffLike = user.role !== "member";

  if (!isStaffLike) {
    // Member receives only safe public catalogs + own records + member directory (first/last/email) for Friends
    const publicPeers = sqlite
      .prepare("SELECT id, first_name, last_name, role, specialty, is_instructor, member_code FROM users")
      .all()
      .map((u) => ({
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        role: u.role,
        specialty: u.specialty,
        isInstructor: Boolean(u.is_instructor),
        memberCode: u.id === user.id ? u.member_code : "",
      }));

    // Replace self in users array with full mapped profile
    const users = publicPeers.map((p) => (p.id === user.id ? authCtx.user : p));

    return {
      settings,
      addons,
      plans: all("plans", "ORDER BY price ASC"),
      coupons: [],
      taxes: all("taxes"),
      paymentMethods: all("payment_methods"),
      groups: [],
      users,
      locations: all("locations"),
      classes: all("classes"),
      templates: [],
      sessions: all("class_sessions", "ORDER BY start_at ASC"),
      bookings: sqlite.prepare("SELECT id, session_id, user_id, addon, status, attended, created_at FROM bookings WHERE status != 'cancelled'").all().map((b) => ({
        id: b.id, sessionId: b.session_id, userId: b.user_id, addon: b.addon || "", status: b.status, attended: b.attended === null ? null : Boolean(b.attended), createdAt: b.created_at,
      })),
      feedbacks: all("feedbacks", "ORDER BY created_at DESC").filter((f) => f.approved || f.userId === user.id),
      questionnaires: all("questionnaires"),
      parqSubmissions: all("parq_submissions", "ORDER BY submitted_at DESC").filter((s) => s.userId === user.id),
      gateClouds: [],
      checkins: all("checkins", "ORDER BY created_at DESC").filter((c) => c.userId === user.id),
      guestPasses: all("guest_passes", "ORDER BY created_at DESC").filter((g) => g.userId === user.id),
      categories: [...new Set(all("products").map((p) => p.category).filter(Boolean))],
      shopLocations: ["Main Reception Desk", "Supplements Bar"],
      products: all("products"),
      orders: all("orders", "ORDER BY created_at DESC").filter((o) => o.userId === user.id),
      equipments: all("equipments"),
      exercises: all("exercises"),
      workoutPlans: all("workout_plans"),
      workoutHistories: all("workout_histories", "ORDER BY completed_at DESC").filter((w) => w.userId === user.id),
      dietMenus: all("diet_menus"),
      badges: all("badges"),
      userBadges: all("user_badges").filter((ub) => ub.userId === user.id),
      friendships: all("friendships").filter((f) => f.userId === user.id || f.friendId === user.id),
      pages: all("pages").filter((p) => p.active),
      blogs: all("blogs", "ORDER BY published_at DESC").filter((b) => b.active),
      notificationTemplates: [],
      notificationLogs: [],
      announcements: all("announcements", "ORDER BY created_at DESC").filter((a) => a.active),
      enquiries: all("enquiries", "ORDER BY created_at DESC").filter((e) => e.userId === user.id),
      tasks: [],
      auditLogs: [],
    };
  }

  // Staff / POS / Instructor / Admin state filtered by server RBAC permissions
  const canSeeLogs = hasPermission(user, "settings:manage") || hasPermission(user, "reports:view");
  const canSeeStaff = hasPermission(user, "staff:manage") || hasPermission(user, "instructors:manage");

  const users = sqlite
    .prepare("SELECT * FROM users ORDER BY created_at DESC")
    .all()
    .filter((u) => u.role === "member" || u.role === "instructor" || u.id === user.id || canSeeStaff)
    .map(mapUser);

  return {
    settings,
    addons,
    plans: all("plans", "ORDER BY price ASC"),
    coupons: hasPermission(user, "coupons:manage") || hasPermission(user, "pos:operate") ? all("coupons") : [],
    taxes: all("taxes"),
    paymentMethods: all("payment_methods"),
    groups: all("groups"),
    users,
    locations: all("locations"),
    classes: all("classes"),
    templates: all("templates"),
    sessions: all("class_sessions", "ORDER BY start_at ASC"),
    bookings: all("bookings", "ORDER BY created_at DESC"),
    feedbacks: all("feedbacks", "ORDER BY created_at DESC"),
    questionnaires: all("questionnaires"),
    parqSubmissions: all("parq_submissions", "ORDER BY submitted_at DESC"),
    gateClouds: all("gate_clouds"),
    checkins: all("checkins", "ORDER BY created_at DESC"),
    guestPasses: all("guest_passes", "ORDER BY created_at DESC"),
    categories: [...new Set(all("products").map((p) => p.category).filter(Boolean))],
    shopLocations: ["Main Reception Desk", "Supplements Bar"],
    products: all("products"),
    orders: hasPermission(user, "orders:manage") || hasPermission(user, "reports:view") || hasPermission(user, "pos:operate") ? all("orders", "ORDER BY created_at DESC") : [],
    equipments: all("equipments"),
    exercises: all("exercises"),
    workoutPlans: all("workout_plans"),
    workoutHistories: all("workout_histories", "ORDER BY completed_at DESC"),
    dietMenus: all("diet_menus"),
    badges: all("badges"),
    userBadges: all("user_badges"),
    friendships: all("friendships"),
    pages: all("pages"),
    blogs: all("blogs", "ORDER BY published_at DESC"),
    notificationTemplates: hasPermission(user, "settings:manage") ? all("notification_templates") : [],
    notificationLogs: canSeeLogs ? all("notification_logs", "ORDER BY created_at DESC LIMIT 50") : [],
    announcements: all("announcements", "ORDER BY created_at DESC"),
    enquiries: hasPermission(user, "enquiries:manage") ? all("enquiries", "ORDER BY created_at DESC") : [],
    tasks: all("tasks", "ORDER BY created_at DESC"),
    auditLogs: canSeeLogs ? all("audit_logs", "ORDER BY created_at DESC LIMIT 60") : [],
  };
}

module.exports = { readSettings, mapCollectionRow, getPublicBootstrap, getStateForUser };
