// SQLite Database layer using Node.js built-in node:sqlite
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");

const dbPath = process.env.XTREME_DB_PATH || path.join(__dirname, "..", "data", "xtreme.sqlite");
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
const sqlite = new DatabaseSync(dbPath);

sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA foreign_keys = ON;");

function initSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      gym_name TEXT NOT NULL,
      tagline TEXT,
      email TEXT,
      phone TEXT,
      address TEXT,
      currency_symbol TEXT DEFAULT '$',
      tax_rate REAL DEFAULT 10,
      shop_enabled INTEGER DEFAULT 1,
      opening_hours TEXT,
      require_parq INTEGER DEFAULT 1,
      addons_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      permissions_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      group_id TEXT,
      is_super_admin INTEGER DEFAULT 0,
      is_instructor INTEGER DEFAULT 0,
      is_pt INTEGER DEFAULT 0,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      gender TEXT,
      dob TEXT,
      rag TEXT DEFAULT 'Green',
      address_json TEXT,
      status TEXT DEFAULT 'Active',
      is_enquiry_lead INTEGER DEFAULT 0,
      plan_id TEXT,
      sub_status TEXT DEFAULT 'none',
      auto_renew INTEGER DEFAULT 0,
      sub_starts_at TEXT,
      sub_ends_at TEXT,
      classes_used INTEGER DEFAULT 0,
      guest_passes_used INTEGER DEFAULT 0,
      usage_reset_at TEXT,
      request_parq INTEGER DEFAULT 0,
      parq_completed INTEGER DEFAULT 0,
      parq_submitted_at TEXT,
      rfid_card TEXT,
      specialty TEXT,
      hours_per_week REAL DEFAULT 0,
      weekly_rent REAL DEFAULT 0,
      class_rates_json TEXT,
      insurance_valid INTEGER DEFAULT 1,
      qualification_valid INTEGER DEFAULT 1,
      notes_json TEXT,
      member_code TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      impersonator_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      interval TEXT DEFAULT 'month',
      class_credits INTEGER DEFAULT 0,
      guest_passes INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      features_json TEXT,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      value REAL NOT NULL,
      max_uses INTEGER DEFAULT 100,
      used_count INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS taxes (
      id TEXT PRIMARY KEY,
      country TEXT NOT NULL,
      label TEXT NOT NULL,
      rate REAL NOT NULL,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      mode TEXT DEFAULT 'Test',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      capacity INTEGER DEFAULT 20,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT,
      duration_min INTEGER DEFAULT 45,
      capacity INTEGER DEFAULT 20,
      addons_json TEXT,
      description TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      slots_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS class_sessions (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      instructor_id TEXT,
      location TEXT,
      start_at TEXT NOT NULL,
      capacity INTEGER DEFAULT 20,
      signed_off INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      addon TEXT,
      status TEXT NOT NULL,
      attended INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedbacks (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      class_rating INTEGER NOT NULL,
      instructor_rating INTEGER NOT NULL,
      difficulty_rating INTEGER NOT NULL,
      rating REAL NOT NULL,
      comment TEXT,
      approved INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questionnaires (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      questions_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parq_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      questionnaire_id TEXT NOT NULL,
      answers_json TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gate_clouds (
      id TEXT PRIMARY KEY,
      door_number TEXT NOT NULL,
      door_name TEXT NOT NULL,
      controller TEXT NOT NULL,
      reader_type TEXT NOT NULL,
      status TEXT DEFAULT 'Online',
      webhook_token TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      member_code TEXT,
      method TEXT,
      gate TEXT,
      allowed INTEGER NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guest_passes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      guest_name TEXT NOT NULL,
      guest_email TEXT,
      code TEXT NOT NULL,
      status TEXT DEFAULT 'Active',
      visit_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT,
      vendor TEXT,
      variant TEXT,
      price REAL NOT NULL,
      stock INTEGER DEFAULT 0,
      location TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      customer_name TEXT NOT NULL,
      source TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL DEFAULT 0,
      tax REAL DEFAULT 0,
      total REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS equipments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      zone TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exercises (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      muscle_group TEXT,
      difficulty TEXT,
      equipment_id TEXT,
      sets INTEGER DEFAULT 3,
      reps TEXT DEFAULT '10',
      rest_sec INTEGER DEFAULT 60,
      instructions TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      goal TEXT,
      level TEXT,
      duration_weeks INTEGER DEFAULT 4,
      assigned_user_ids_json TEXT,
      exercise_ids_json TEXT,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_histories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      workout_plan_id TEXT NOT NULL,
      duration_min INTEGER DEFAULT 30,
      calories_est INTEGER DEFAULT 250,
      completed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS diet_menus (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      goal TEXT,
      calories INTEGER DEFAULT 2000,
      protein_g INTEGER DEFAULT 150,
      carbs_g INTEGER DEFAULT 200,
      fats_g INTEGER DEFAULT 65,
      assigned_user_ids_json TEXT,
      meals_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT DEFAULT '🏆',
      criteria TEXT,
      points INTEGER DEFAULT 50,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      badge_id TEXT NOT NULL,
      awarded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      friend_id TEXT NOT NULL,
      status TEXT DEFAULT 'accepted',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      content TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blogs (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      tag TEXT,
      active INTEGER DEFAULT 1,
      author TEXT,
      body TEXT,
      published_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_templates (
      id TEXT PRIMARY KEY,
      key_name TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      channel TEXT DEFAULT 'Email / Push',
      active INTEGER DEFAULT 1,
      subject TEXT,
      body TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      template_key TEXT,
      recipient TEXT NOT NULL,
      channel TEXT,
      subject TEXT,
      body TEXT,
      status TEXT DEFAULT 'Logged',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      status TEXT DEFAULT 'Open',
      messages_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      assignee_id TEXT,
      status TEXT DEFAULT 'Open',
      priority TEXT DEFAULT 'Medium',
      due_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      action TEXT NOT NULL,
      entity TEXT,
      entity_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_bookings_session ON bookings(session_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS idx_checkins_user ON checkins(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

    CREATE TABLE IF NOT EXISTS saas_config (
      id TEXT PRIMARY KEY,
      installed INTEGER DEFAULT 1,
      whitelabel_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saas_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      interval TEXT DEFAULT 'month',
      max_members INTEGER DEFAULT 250,
      max_locations INTEGER DEFAULT 1,
      white_label_enabled INTEGER DEFAULT 0,
      custom_domain_enabled INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      features_json TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      owner_name TEXT,
      owner_email TEXT NOT NULL,
      saas_plan_id TEXT,
      status TEXT DEFAULT 'Active',
      custom_domain TEXT,
      whitelabel_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function withTx(fn) {
  sqlite.exec("BEGIN IMMEDIATE;");
  try {
    const res = fn();
    sqlite.exec("COMMIT;");
    return res;
  } catch (err) {
    try { sqlite.exec("ROLLBACK;"); } catch {}
    throw err;
  }
}

const jparse = (txt, fallback = null) => {
  try { return txt ? JSON.parse(txt) : fallback; } catch { return fallback; }
};

initSchema();

module.exports = { sqlite, dbPath, initSchema, withTx, jparse };
