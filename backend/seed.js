// Idempotent SQLite initial seed & demo reset
const { sqlite, withTx } = require("./db");
const { hashPassword } = require("./auth");
const { seedSaasDefaults } = require("./routes_saas");

function offsetDate(days, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function seedDatabase(forceReset = false) {
  if (!forceReset) {
    const existing = sqlite.prepare("SELECT COUNT(*) AS cnt FROM users").get();
    if (existing.cnt > 0) {
      seedSaasDefaults(false);
      return false;
    }
  }

  return withTx(() => {
    if (forceReset) {
      const tables = [
        "auth_tokens", "password_resets", "audit_logs", "notification_logs",
        "enquiries", "tasks", "announcements", "notification_templates", "blogs", "pages",
        "friendships", "user_badges", "badges", "diet_menus", "workout_histories",
        "workout_plans", "exercises", "equipments", "orders", "products",
        "guest_passes", "checkins", "gate_clouds", "parq_submissions", "questionnaires",
        "feedbacks", "bookings", "class_sessions", "templates", "classes", "locations",
        "payment_methods", "taxes", "coupons", "plans", "users", "groups", "settings",
      ];
      tables.forEach((t) => sqlite.exec(`DELETE FROM ${t};`));
    }

    const nowIso = new Date().toISOString();
    const futureEnd = new Date(Date.now() + 30 * 864e5).toISOString();
    const defaultPwHash = hashPassword("xtreme123");

    // Settings
    sqlite
      .prepare(
        `INSERT INTO settings (id, gym_name, tagline, email, phone, address, currency_symbol, tax_rate, shop_enabled, opening_hours, require_parq, addons_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        "default",
        "XTREME",
        "High-Performance Gym & Fitness Management",
        "hello@xtreme-gym.local",
        "+1-555-0199",
        "100 Ironworks Blvd, Suite 200",
        "$",
        10,
        1,
        "Mon-Fri 05:30-22:00 | Sat-Sun 07:00-20:00",
        1,
        JSON.stringify({
          shop: true,
          workoutplan: true,
          dietmenu: true,
          achievement: true,
          friends: true,
          schedulefeedback: true,
          autorenewal: true,
        })
      );

    // RBAC Groups
    const groups = [
      ["grp_admin", "Admin", "Full administrative access across all modules", ["*"]],
      [
        "grp_sales",
        "Sales",
        "Front-desk, member leads, check-in gate, and enquiries",
        [
          "dashboard:view", "members:list", "members:create", "members:enquiry",
          "checkins:manage", "classes:view", "schedules:view", "plans:view",
          "announcements:view", "enquiries:manage", "tasks:manage",
        ],
      ],
      ["grp_pos", "POS Cashier", "Point of Sale register, orders, and product lookup", ["dashboard:view", "pos:operate", "orders:manage", "products:view", "members:list"]],
      ["grp_instructor", "Instructor", "Coach portal, session attendance, and workout/diet tools", ["schedules:view", "classes:view", "tasks:manage", "announcements:view"]],
    ];
    const insGrp = sqlite.prepare("INSERT INTO groups (id, name, description, permissions_json, created_at) VALUES (?, ?, ?, ?, ?)");
    groups.forEach(([id, name, desc, perms]) => insGrp.run(id, name, desc, JSON.stringify(perms), nowIso));

    // Plans
    const insPlan = sqlite.prepare(
      "INSERT INTO plans (id, name, price, interval, class_credits, guest_passes, active, features_json, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    insPlan.run("plan_free", "Starter Free", 0, "month", 2, 0, 1, JSON.stringify(["2 classes / month", "Digital QR Pass", "Club announcements"]), "2 classes/month, gym tour & digital pass", nowIso);
    insPlan.run("plan_basic", "Basic Fit", 29, "month", 10, 2, 1, JSON.stringify(["10 classes / month", "2 Guest Passes", "Workout & Diet Access"]), "10 classes/month, 2 guest passes, locker access", nowIso);
    insPlan.run("plan_pro", "XTREME Pro", 59, "month", -1, 6, 1, JSON.stringify(["Unlimited classes", "6 Guest Passes", "Priority spot booking", "Full Workout + Diet Plans"]), "Unlimited classes, 6 guest passes, priority booking", nowIso);

    // Coupons
    const insCpn = sqlite.prepare("INSERT INTO coupons (id, code, type, value, max_uses, used_count, active, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insCpn.run("cpn_welcome", "XTREME20", "percent", 20, 100, 4, 1, offsetDate(90, 23, 59), nowIso);
    insCpn.run("cpn_save10", "SAVE10", "fixed", 10, 50, 1, 1, offsetDate(60, 23, 59), nowIso);

    // Taxes & Payment Methods
    const insTax = sqlite.prepare("INSERT INTO taxes (id, country, label, rate, active, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insTax.run("tax_us", "United States", "Sales Tax", 8.5, 1, nowIso);
    insTax.run("tax_uk", "United Kingdom", "VAT", 20, 0, nowIso);
    insTax.run("tax_row", "Rest of World", "Standard Tax", 10, 1, nowIso);

    const insPm = sqlite.prepare("INSERT INTO payment_methods (id, provider, name, active, mode, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insPm.run("pm_card", "card", "Credit / Debit Card (Stripe Ready)", 1, "Test", nowIso);
    insPm.run("pm_paypal", "paypal", "PayPal Express", 1, "Sandbox", nowIso);
    insPm.run("pm_dd", "direct_debit", "Direct Debit (GoCardless Ready)", 0, "Sandbox", nowIso);
    insPm.run("pm_cash", "cash", "Cash / Front Desk", 1, "Live", nowIso);

    // Users
    const insUser = sqlite.prepare(`
      INSERT INTO users (
        id, role, group_id, is_super_admin, is_instructor, is_pt,
        first_name, last_name, email, password_hash, phone, gender, dob, rag,
        address_json, status, is_enquiry_lead, plan_id, sub_status, auto_renew,
        sub_starts_at, sub_ends_at, classes_used, guest_passes_used, usage_reset_at,
        request_parq, parq_completed, parq_submitted_at, rfid_card, specialty,
        hours_per_week, weekly_rent, class_rates_json, insurance_valid, qualification_valid,
        notes_json, member_code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const addr = (line1) => JSON.stringify({ line1, city: "Austin", state: "TX", postalCode: "78701", country: "United States" });

    insUser.run("u_admin", "admin", "grp_admin", 1, 0, 0, "Ava", "Sterling", "admin@xtreme.local", defaultPwHash, "+1-555-0100", "female", "1990-05-14", "Green", addr("100 Ironworks Blvd"), "Active", 0, null, "none", 0, null, null, 0, 0, null, 0, 0, null, "", "", 0, 0, "{}", 1, 1, "[]", "9000000001", nowIso);
    insUser.run("u_staff", "staff", "grp_sales", 0, 0, 0, "Sam", "Rivera", "staff@xtreme.local", defaultPwHash, "+1-555-0102", "male", "1993-02-10", "Green", addr("102 Ironworks Blvd"), "Active", 0, null, "none", 0, null, null, 0, 0, null, 0, 0, null, "", "", 0, 0, "{}", 1, 1, "[]", "9000000002", nowIso);
    insUser.run("u_pos", "pos", "grp_pos", 0, 0, 0, "Pat", "Chen", "pos@xtreme.local", defaultPwHash, "+1-555-0103", "female", "1994-07-19", "Green", addr("103 Ironworks Blvd"), "Active", 0, null, "none", 0, null, null, 0, 0, null, 0, 0, null, "", "", 0, 0, "{}", 1, 1, "[]", "9000000003", nowIso);
    insUser.run("u_coach1", "instructor", "grp_instructor", 0, 1, 1, "Jordan", "Blake", "coach@xtreme.local", defaultPwHash, "+1-555-0104", "male", "1989-11-21", "Green", addr("104 Ironworks Blvd"), "Active", 0, null, "none", 0, null, null, 0, 0, null, 0, 0, null, "", "HIIT & Olympic Lifting", 24, 0, JSON.stringify({ cls_hiit: 45, cls_strength: 50, cls_box: 45 }), 1, 1, "[]", "9000000004", nowIso);
    insUser.run("u_coach2", "instructor", "grp_instructor", 0, 1, 1, "Riley", "Vance", "trainer@xtreme.local", defaultPwHash, "+1-555-0105", "female", "1991-04-04", "Green", addr("105 Ironworks Blvd"), "Active", 0, null, "none", 0, null, null, 0, 0, null, 0, 0, null, "", "Indoor Cycling & Mobility", 18, 0, JSON.stringify({ cls_spin: 40, cls_yoga: 40 }), 1, 1, "[]", "9000000005", nowIso);

    insUser.run("u_member1", "member", null, 0, 0, 0, "Maya", "Lin", "member@xtreme.local", defaultPwHash, "+1-555-0201", "female", "1995-08-22", "Green", addr("42 Oak Ridge Dr"), "Active", 0, "plan_pro", "active", 1, offsetDate(-30, 9), futureEnd, 1, 1, futureEnd, 0, 1, offsetDate(-40, 10), "RF-884102", "", 0, 0, "{}", 1, 1, JSON.stringify([{ id: "nt_1", author: "Ava Sterling", text: "Completed initial strength assessment.", at: offsetDate(-35, 11) }]), "4337697146", offsetDate(-45, 9));
    insUser.run("u_member2", "member", null, 0, 0, 0, "Marcus", "Cole", "marcus@xtreme.local", defaultPwHash, "+1-555-0202", "male", "1992-03-11", "Green", addr("88 Congress Ave"), "Active", 0, "plan_basic", "active", 1, offsetDate(-20, 11), futureEnd, 2, 0, futureEnd, 0, 1, offsetDate(-19, 12), "RF-884109", "", 0, 0, "{}", 1, 1, "[]", "4881203499", offsetDate(-20, 11));
    insUser.run("u_pending", "member", null, 0, 0, 0, "Leo", "Prospect", "pending@xtreme.local", defaultPwHash, "+1-555-0203", "male", "1997-11-02", "Amber", addr("15 Pine St"), "Pending", 1, null, "none", 0, null, null, 0, 0, null, 1, 0, null, "", "", 0, 0, "{}", 1, 1, JSON.stringify([{ id: "nt_2", author: "Sam Rivera", text: "Requested club tour & Pro trial.", at: offsetDate(-1, 14) }]), "4112233445", offsetDate(-2, 15));

    // Locations & Classes
    const insLoc = sqlite.prepare("INSERT INTO locations (id, label, capacity, active, created_at) VALUES (?, ?, ?, ?, ?)");
    insLoc.run("loc_turf", "Main Turf Arena", 25, 1, nowIso);
    insLoc.run("loc_cycle", "Studio A (Cycle)", 18, 1, nowIso);
    insLoc.run("loc_mind", "Studio B (Mind & Body)", 16, 1, nowIso);
    insLoc.run("loc_str", "Strength Zone", 14, 1, nowIso);

    const insCls = sqlite.prepare("INSERT INTO classes (id, name, category, duration_min, capacity, addons_json, description, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insCls.run("cls_hiit", "XTREME HIIT Burn", "Conditioning", 45, 20, JSON.stringify(["Turf Pod A", "Turf Pod B", "Assault Bike #1", "Assault Bike #2", "Rower #1"]), "High-intensity intervals for power and endurance.", 1, nowIso);
    insCls.run("cls_strength", "Barbell Strength", "Strength", 60, 14, JSON.stringify(["Rack #1", "Rack #2", "Rack #3", "Rack #4", "Platform A"]), "Progressive compound lifts with coach form cues.", 1, nowIso);
    insCls.run("cls_spin", "Velocity Cycle", "Cardio", 45, 18, JSON.stringify(["Bike #1", "Bike #2", "Bike #3", "Bike #4", "Bike #5", "Bike #6"]), "Rhythm-driven indoor cycling hills and sprints.", 1, nowIso);
    insCls.run("cls_yoga", "Athletic Mobility & Yoga", "Recovery", 50, 16, JSON.stringify(["Mat Front Row", "Mat Window", "Mat Center"]), "Deep mobility and breathwork for active recovery.", 1, nowIso);
    insCls.run("cls_box", "Combat Conditioning", "Boxing", 55, 16, JSON.stringify(["Heavy Bag #1", "Heavy Bag #2", "Heavy Bag #3", "Speed Bag"]), "Heavy bag rounds and core conditioning.", 1, nowIso);

    // Timetable Templates
    const insTpl = sqlite.prepare("INSERT INTO templates (id, name, active, slots_json, created_at) VALUES (?, ?, ?, ?, ?)");
    insTpl.run("tpl_general", "General Weekly Timetable", 1, JSON.stringify([
      { day: "Monday", time: "07:00", classId: "cls_strength", instructorId: "u_coach1", location: "Strength Zone", capacity: 14 },
      { day: "Tuesday", time: "18:00", classId: "cls_spin", instructorId: "u_coach2", location: "Studio A (Cycle)", capacity: 18 },
      { day: "Wednesday", time: "19:00", classId: "cls_hiit", instructorId: "u_coach1", location: "Main Turf Arena", capacity: 20 },
      { day: "Thursday", time: "08:30", classId: "cls_yoga", instructorId: "u_coach2", location: "Studio B (Mind & Body)", capacity: 16 },
      { day: "Friday", time: "17:30", classId: "cls_box", instructorId: "u_coach1", location: "Main Turf Arena", capacity: 16 },
      { day: "Saturday", time: "09:00", classId: "cls_hiit", instructorId: "u_coach1", location: "Main Turf Arena", capacity: 20 },
    ]), nowIso);
    insTpl.run("tpl_weekend", "Peak Conditioning Block", 1, JSON.stringify([
      { day: "Monday", time: "17:30", classId: "cls_hiit", instructorId: "u_coach1", location: "Main Turf Arena", capacity: 20 },
      { day: "Wednesday", time: "07:00", classId: "cls_strength", instructorId: "u_coach1", location: "Strength Zone", capacity: 14 },
      { day: "Saturday", time: "10:00", classId: "cls_spin", instructorId: "u_coach2", location: "Studio A (Cycle)", capacity: 18 },
    ]), nowIso);

    // Sessions & Bookings
    const insSes = sqlite.prepare("INSERT INTO class_sessions (id, class_id, instructor_id, location, start_at, capacity, signed_off, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    insSes.run("ses_1", "cls_hiit", "u_coach1", "Main Turf Arena", offsetDate(0, 19, 0), 20, 0, nowIso);
    insSes.run("ses_2", "cls_strength", "u_coach1", "Strength Zone", offsetDate(1, 7, 30), 14, 0, nowIso);
    insSes.run("ses_3", "cls_spin", "u_coach2", "Studio A (Cycle)", offsetDate(1, 18, 0), 18, 0, nowIso);
    insSes.run("ses_4", "cls_yoga", "u_coach2", "Studio B (Mind & Body)", offsetDate(2, 8, 30), 16, 0, nowIso);
    insSes.run("ses_5", "cls_box", "u_coach1", "Main Turf Arena", offsetDate(2, 17, 30), 16, 0, nowIso);
    insSes.run("ses_6", "cls_hiit", "u_coach1", "Main Turf Arena", offsetDate(3, 9, 0), 20, 0, nowIso);
    insSes.run("ses_7", "cls_spin", "u_coach2", "Studio A (Cycle)", offsetDate(4, 18, 30), 18, 0, nowIso);
    insSes.run("ses_past", "cls_strength", "u_coach1", "Strength Zone", offsetDate(-2, 18, 0), 14, 1, nowIso);

    const insBk = sqlite.prepare("INSERT INTO bookings (id, session_id, user_id, addon, status, attended, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    insBk.run("bk_1", "ses_2", "u_member1", "Rack #1", "booked", null, offsetDate(-1, 10));
    insBk.run("bk_2", "ses_2", "u_member2", "Rack #2", "booked", null, offsetDate(-1, 12));
    insBk.run("bk_3", "ses_past", "u_member1", "Rack #1", "booked", 1, offsetDate(-4, 9));
    insBk.run("bk_4", "ses_past", "u_member2", "Platform A", "booked", 1, offsetDate(-4, 11));

    sqlite
      .prepare("INSERT INTO feedbacks (id, session_id, user_id, class_rating, instructor_rating, difficulty_rating, rating, comment, approved, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run("fb_1", "ses_past", "u_member2", 5, 5, 4, 4.6, "Great coaching on squat depth and pacing!", 1, offsetDate(-1, 16));

    // Questionnaires & PAR-Q
    sqlite
      .prepare("INSERT INTO questionnaires (id, name, is_default, active, questions_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("q_parq_default", "Standard PAR-Q Health Screening", 1, 1, JSON.stringify([
        { id: "q1", label: "Has your doctor ever said you have a heart condition?", type: "yesno" },
        { id: "q2", label: "Do you feel pain in your chest during physical activity?", type: "yesno" },
        { id: "q3", label: "Do you have any bone or joint issues worsened by exercise?", type: "yesno" },
        { id: "q4", label: "Emergency Contact Name & Phone", type: "text" },
        { id: "q5", label: "Allergies or medical notes", type: "text" },
      ]), nowIso);

    sqlite
      .prepare("INSERT INTO parq_submissions (id, user_id, questionnaire_id, answers_json, submitted_at) VALUES (?, ?, ?, ?, ?)")
      .run("sub_1", "u_member1", "q_parq_default", JSON.stringify({ q1: "No", q2: "No", q3: "No", q4: "Eric Lin (+1-555-0991)", q5: "None" }), offsetDate(-40, 10));

    // GateCloud, Checkins, Guest Passes
    const insGc = sqlite.prepare("INSERT INTO gate_clouds (id, door_number, door_name, controller, reader_type, status, webhook_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    insGc.run("gc_1", "01", "Main Turnstile", "XTREME-Gate-A1", "QR + RFID", "Online", "XTR-GATE-9821", nowIso);
    insGc.run("gc_2", "02", "Studio A Cycle Door", "XTREME-Gate-B2", "RFID", "Online", "XTR-GATE-4410", nowIso);

    const insCk = sqlite.prepare("INSERT INTO checkins (id, user_id, member_code, method, gate, allowed, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    insCk.run("ck_1", "u_member1", "4337697146", "QR Scanner", "Main Turnstile", 1, "Active XTREME Pro", offsetDate(-2, 17, 50));
    insCk.run("ck_2", "u_member2", "4881203499", "Front Desk", "Reception Desk", 1, "Active Basic Fit", offsetDate(-1, 8, 15));
    insCk.run("ck_3", "u_pending", "4112233445", "Main Turnstile", "Main Turnstile", 0, "No active membership", offsetDate(-1, 14, 5));

    sqlite
      .prepare("INSERT INTO guest_passes (id, user_id, guest_name, guest_email, code, status, visit_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run("gp_1", "u_member1", "Taylor Morgan", "taylor@example.com", "GP-7824", "Active", offsetDate(3, 10), offsetDate(-1, 14));

    // Products & Orders
    const insPrd = sqlite.prepare("INSERT INTO products (id, sku, name, category, vendor, variant, price, stock, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insPrd.run("prd_1", "XTR-SHK-01", "Whey Isolate Shake (Choc)", "Supplements", "XTREME Nutrition", "Single Serve", 5.5, 64, "Supplements Bar", nowIso);
    insPrd.run("prd_2", "XTR-BTL-02", "XTREME Insulated Bottle", "Gear", "HydroGear", "Matte Black / 750ml", 18.0, 32, "Main Reception Desk", nowIso);
    insPrd.run("prd_3", "XTR-TEE-03", "XTREME Performance Tee", "Apparel", "XTREME Apparel", "Orange / L", 28.0, 24, "Main Reception Desk", nowIso);
    insPrd.run("prd_4", "XTR-TWL-04", "Microfiber Gym Towel", "Gear", "XTREME Apparel", "Charcoal", 10.0, 45, "Main Reception Desk", nowIso);
    insPrd.run("prd_5", "XTR-PRE-05", "Pre-Workout Ignition (30 srv)", "Supplements", "XTREME Nutrition", "Blue Razz", 34.0, 18, "Supplements Bar", nowIso);
    insPrd.run("prd_6", "XTR-WRP-06", "Lifting Wrist Wraps", "Gear", "IronGrip", "18-inch Black", 16.0, 22, "Main Reception Desk", nowIso);

    const insOrd = sqlite.prepare("INSERT INTO orders (id, user_id, customer_name, source, payment_method, status, items_json, subtotal, discount, tax, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insOrd.run("ord_1001", "u_member1", "Maya Lin", "Member Shop", "Card", "Paid", JSON.stringify([{ productId: "prd_2", name: "XTREME Insulated Bottle", price: 18.0, qty: 1 }]), 18.0, 0, 1.8, 19.8, offsetDate(-3, 13));
    insOrd.run("ord_1002", "u_member2", "Marcus Cole", "POS Terminal", "Cash", "Paid", JSON.stringify([{ productId: "prd_1", name: "Whey Isolate Shake (Choc)", price: 5.5, qty: 2 }]), 11.0, 0, 1.1, 12.1, offsetDate(-1, 18));

    // Equipments, Exercises, Workouts, Diets
    const insEq = sqlite.prepare("INSERT INTO equipments (id, name, zone, created_at) VALUES (?, ?, ?, ?)");
    insEq.run("eq_1", "Competition Barbell + Plates", "Strength Zone", nowIso);
    insEq.run("eq_2", "Kettlebell Set (12–24kg)", "Main Turf Arena", nowIso);
    insEq.run("eq_3", "Concept2 RowErg", "Main Turf Arena", nowIso);
    insEq.run("eq_4", "Pull-Up Rig & Rings", "Main Turf Arena", nowIso);

    const insEx = sqlite.prepare("INSERT INTO exercises (id, name, muscle_group, difficulty, equipment_id, sets, reps, rest_sec, instructions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insEx.run("ex_1", "Back Squat", "Legs", "Intermediate", "eq_1", 4, "8", 90, "Brace core, sit hips back to parallel, drive through mid-foot.", nowIso);
    insEx.run("ex_2", "Kettlebell Swing", "Posterior Chain", "Beginner", "eq_2", 4, "15", 45, "Hinge at hips and snap glutes to float bell to chest height.", nowIso);
    insEx.run("ex_3", "500m Row Sprint", "Full Body", "Intermediate", "eq_3", 3, "500m", 60, "Drive with legs first, finish with strong handle pull to sternum.", nowIso);
    insEx.run("ex_4", "Strict Pull-Ups", "Back & Arms", "Advanced", "eq_4", 3, "8-10", 75, "Start from dead hang, pull chest toward bar without kipping.", nowIso);

    const insWp = sqlite.prepare("INSERT INTO workout_plans (id, name, goal, level, duration_weeks, assigned_user_ids_json, exercise_ids_json, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insWp.run("wp_1", "XTREME 4-Day Athletic Strength", "Strength & Power", "Intermediate", 6, JSON.stringify(["u_member1", "u_member2"]), JSON.stringify(["ex_1", "ex_2", "ex_3", "ex_4"]), "Balanced compound lifting paired with metabolic conditioning finishers.", nowIso);
    insWp.run("wp_2", "Metabolic Fat Burn Starter", "Conditioning", "Beginner", 4, JSON.stringify(["u_member1"]), JSON.stringify(["ex_2", "ex_3"]), "Low-impact high-output circuits ideal for building aerobic capacity.", nowIso);

    sqlite
      .prepare("INSERT INTO workout_histories (id, user_id, workout_plan_id, duration_min, calories_est, completed_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("wh_1", "u_member1", "wp_1", 42, 410, offsetDate(-2, 19));

    const insDm = sqlite.prepare("INSERT INTO diet_menus (id, name, goal, calories, protein_g, carbs_g, fats_g, assigned_user_ids_json, meals_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insDm.run("dm_1", "Lean Performance (2,200 kcal)", "Lean Muscle", 2200, 175, 220, 68, JSON.stringify(["u_member1", "u_member2"]), JSON.stringify([
      { slot: "Breakfast", items: "3 eggs, oats with berries & whey scoop (550 kcal)" },
      { slot: "Lunch", items: "Grilled chicken bowl, jasmine rice, avocado & greens (680 kcal)" },
      { slot: "Pre-Workout", items: "Banana + black coffee or espresso (120 kcal)" },
      { slot: "Dinner", items: "Baked salmon, roasted sweet potato & asparagus (650 kcal)" },
      { slot: "Snack", items: "Greek yogurt + almonds (200 kcal)" },
    ]), nowIso);
    insDm.run("dm_2", "High-Output Shred (1,850 kcal)", "Fat Loss", 1850, 165, 160, 58, JSON.stringify(["u_member1"]), JSON.stringify([
      { slot: "Breakfast", items: "Egg white scramble, turkey bacon & wholegrain toast (420 kcal)" },
      { slot: "Lunch", items: "Tuna poke bowl with edamame & quinoa (560 kcal)" },
      { slot: "Dinner", items: "Lean sirloin, steamed broccoli & baby potatoes (620 kcal)" },
      { slot: "Snack", items: "Casein shake & strawberries (250 kcal)" },
    ]), nowIso);

    // Badges & Friends
    const insBdg = sqlite.prepare("INSERT INTO badges (id, name, icon, criteria, points, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insBdg.run("bdg_first", "First Check-In", "⚡", "Complete your first gym check-in", 50, nowIso);
    insBdg.run("bdg_class5", "Class Regular", "🔥", "Attend classes consistently", 150, nowIso);
    insBdg.run("bdg_workout", "Iron Finisher", "🏋️", "Log a guided workout session", 100, nowIso);
    insBdg.run("bdg_social", "Squad Builder", "🤝", "Connect with a workout partner", 75, nowIso);

    const insUb = sqlite.prepare("INSERT INTO user_badges (id, user_id, badge_id, awarded_at) VALUES (?, ?, ?, ?)");
    insUb.run("ub_1", "u_member1", "bdg_first", offsetDate(-30, 9));
    insUb.run("ub_2", "u_member1", "bdg_workout", offsetDate(-2, 19));
    insUb.run("ub_3", "u_member2", "bdg_first", offsetDate(-15, 11));

    sqlite
      .prepare("INSERT INTO friendships (id, user_id, friend_id, status, created_at) VALUES (?, ?, ?, ?, ?)")
      .run("fr_1", "u_member1", "u_member2", "accepted", offsetDate(-12, 10));

    // CMS Pages, Blogs, Notification Templates, Announcements, Enquiries, Tasks
    const insPg = sqlite.prepare("INSERT INTO pages (id, slug, title, active, content, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    insPg.run("pg_about", "about", "About XTREME", 1, "XTREME Performance Club combines competition-grade strength equipment, coaching-led group conditioning, and recovery zones under one roof.", nowIso);
    insPg.run("pg_hours", "opening-times", "Opening Times & Facilities", 1, "Open Monday–Friday 05:30–22:00 and Weekends 07:00–20:00. Includes Turf Arena, Cycle Studio, Recovery Studio, and Supplements Bar.", nowIso);

    const insBlg = sqlite.prepare("INSERT INTO blogs (id, slug, title, tag, active, author, body, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    insBlg.run("blg_1", "5-tips-for-consistent-strength-gains", "5 Tips for Consistent Strength Gains", "Training", 1, "Jordan Blake", "Track your compound lifts weekly, prioritize sleep and protein intake, keep 1–2 reps in reserve on main sets, and pair heavy sessions with structured mobility work.", offsetDate(-5, 9));
    insBlg.run("blg_2", "fueling-for-morning-hiit", "How to Fuel for Morning HIIT Sessions", "Nutrition", 1, "Riley Vance", "Aim for 20–30g of fast-digesting carbs 30 minutes before class, hydrate with electrolytes, and follow up within 60 minutes with lean protein and complex carbs.", offsetDate(-2, 11));

    const insNtf = sqlite.prepare("INSERT INTO notification_templates (id, key_name, name, channel, active, subject, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    insNtf.run("ntf_welcome", "welcome", "Welcome Member", "Email / Push", 1, "Welcome to XTREME!", "Hi {{firstName}}, your digital pass {{memberCode}} is ready.", nowIso);
    insNtf.run("ntf_booking", "booking_confirmed", "Class Booking Confirmed", "Email / Push", 1, "Spot reserved for {{className}}", "See you at {{startAt}} in {{location}}.", nowIso);
    insNtf.run("ntf_renewal", "subscription_renewed", "Subscription Renewed", "Email", 1, "Membership active", "Your {{planName}} subscription renewed successfully.", nowIso);
    insNtf.run("ntf_reset", "password_reset", "Password Reset", "Email", 1, "Reset your XTREME password", "Hi {{firstName}}, use reset token {{token}} to set a new password.", nowIso);

    const insAnn = sqlite.prepare("INSERT INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)");
    insAnn.run("ann_1", "New Strength Zone Open", "4 new competition squat racks and calibrated plates are now live on the main floor.", 1, offsetDate(-3, 9));
    insAnn.run("ann_2", "Weekend HIIT Challenge", "Join Coach Jordan this Saturday at 9:00 AM for the 45-minute XTREME burn challenge.", 1, offsetDate(-1, 11));

    sqlite
      .prepare("INSERT INTO enquiries (id, user_id, sender_name, sender_email, subject, status, messages_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run("enq_1", "u_member1", "Maya Lin", "member@xtreme.local", "Personal training add-on question", "Open", JSON.stringify([
        { author: "Maya Lin", role: "member", text: "Hi team, can I book 1-on-1 barbell coaching with Jordan?", at: offsetDate(-1, 10) },
      ]), offsetDate(-1, 10));

    const insTsk = sqlite.prepare("INSERT INTO tasks (id, title, assignee_id, status, priority, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    insTsk.run("tsk_1", "Inspect Studio A spin bikes", "u_staff", "Pending", "High", offsetDate(2, 12), offsetDate(-1, 9));
    insTsk.run("tsk_2", "Follow up with Leo Prospect", "u_staff", "Open", "Medium", offsetDate(1, 16), offsetDate(0, 9));

    seedSaasDefaults(forceReset);
    return true;
  });
}

module.exports = { seedDatabase };
