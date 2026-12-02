// Scheduled background lifecycle jobs: auto-renewal, expiration & monthly usage resets
const { sqlite, withTx } = require("./db");
const { uid, dispatchNotification, writeAudit } = require("./auth");

function runScheduledJobs() {
  const now = new Date();
  const nowIso = now.toISOString();
  const summary = { renewed: 0, expired: 0, usagesReset: 0, tokensPurged: 0, ranAt: nowIso };

  withTx(() => {
    // 1. Purge expired auth & reset tokens
    const purged = sqlite.prepare("DELETE FROM auth_tokens WHERE expires_at < ?").run(nowIso);
    summary.tokensPurged = Number(purged.changes || 0);

    const settings = sqlite.prepare("SELECT tax_rate FROM settings WHERE id = 'default'").get();
    const taxRate = Number(settings?.tax_rate ?? 10);

    // 2. Process subscriptions whose sub_ends_at has elapsed
    const dueMembers = sqlite
      .prepare("SELECT * FROM users WHERE role = 'member' AND sub_status = 'active' AND sub_ends_at IS NOT NULL AND sub_ends_at < ?")
      .all(nowIso);

    for (const m of dueMembers) {
      if (m.auto_renew && m.plan_id) {
        const plan = sqlite.prepare("SELECT * FROM plans WHERE id = ?").get(m.plan_id);
        if (plan) {
          const nextEnd = new Date(now.getTime() + 30 * 864e5).toISOString();
          sqlite
            .prepare("UPDATE users SET sub_starts_at = ?, sub_ends_at = ?, classes_used = 0, guest_passes_used = 0, usage_reset_at = ? WHERE id = ?")
            .run(nowIso, nextEnd, nextEnd, m.id);

          if (Number(plan.price) > 0) {
            const tax = +(Number(plan.price) * (taxRate / 100)).toFixed(2);
            const total = +(Number(plan.price) + tax).toFixed(2);
            sqlite
              .prepare("INSERT INTO orders (id, user_id, customer_name, source, payment_method, status, items_json, subtotal, discount, tax, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
              .run(
                uid("ord"),
                m.id,
                `${m.first_name} ${m.last_name}`,
                "Auto-Renewal",
                "Card",
                "Paid",
                JSON.stringify([{ productId: plan.id, name: `${plan.name} (Auto-Renew)`, price: Number(plan.price), qty: 1 }]),
                Number(plan.price),
                0,
                tax,
                total,
                nowIso
              );
          }
          dispatchNotification("subscription_renewed", m.email, { planName: plan.name, firstName: m.first_name });
          writeAudit(null, "auto_renew", "user", m.id, `Renewed ${plan.name}`);
          summary.renewed += 1;
          continue;
        }
      }
      // Otherwise mark expired
      sqlite.prepare("UPDATE users SET sub_status = 'expired', status = 'Pending' WHERE id = ?").run(m.id);
      writeAudit(null, "expire_subscription", "user", m.id, "Subscription ended without auto-renew");
      summary.expired += 1;
    }

    // 3. Reset monthly usages if usage_reset_at elapsed on active subscriptions
    const resetRes = sqlite
      .prepare("UPDATE users SET classes_used = 0, guest_passes_used = 0, usage_reset_at = ? WHERE role = 'member' AND sub_status = 'active' AND usage_reset_at IS NOT NULL AND usage_reset_at < ?")
      .run(new Date(now.getTime() + 30 * 864e5).toISOString(), nowIso);
    summary.usagesReset = Number(resetRes.changes || 0);
  });

  return summary;
}

function startScheduler(intervalMs = 60_000) {
  runScheduledJobs();
  const timer = setInterval(() => {
    try { runScheduledJobs(); } catch (err) { console.error("Scheduler error:", err); }
  }, intervalMs);
  timer.unref();
  return timer;
}

module.exports = { runScheduledJobs, startScheduler };
