import { db } from "../store.js";
import { esc, money, fmtDate, fmtDateTime, toast, openModal } from "../utils.js";
import { renderBrandMark } from "../theme.js";

function renderNav(settings, currentUser, pages = []) {
  const wl = db.getWhiteLabel();
  return `
    <header class="pub-nav">
      <a class="brand" href="/" data-link="/">
        ${renderBrandMark(wl)}
        <span>${esc(wl.brandName || settings.gymName)}</span>
      </a>
      <nav class="pub-links">
        <a href="/" data-link="/">Home</a>
        <a href="/#plans">Memberships</a>
        <a href="/#schedule">Timetable</a>
        <a href="/#saas-plans">White-Label SaaS</a>
        <a href="/blogs" data-link="/blogs">Blog</a>
        ${pages.slice(0, 1).map((p) => `<a href="/pages/${esc(p.slug)}" data-link="/pages/${esc(p.slug)}">${esc(p.title)}</a>`).join("")}
        <a href="/install" data-link="/install">Setup Wizard</a>
        ${
          currentUser
            ? `<a class="btn btn-primary btn-sm" href="/portal" data-link="/portal">Open ${esc(currentUser.firstName)}'s Portal</a>`
            : `<a class="btn btn-sm" href="/login" data-link="/login">Sign In</a>
               <a class="btn btn-primary btn-sm" href="/signup" data-link="/signup">Join Now</a>`
        }
      </nav>
    </header>
  `;
}

export function renderPublicHome(root, nav) {
  const state = db.getState();
  const wl = db.getWhiteLabel();
  const user = db.currentUser();
  const upcoming = state.sessions
    .filter((s) => new Date(s.startAt) > new Date())
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt))
    .slice(0, 6);
  const saasPlans = state.saasPlans || [];

  root.innerHTML = `
    ${renderNav(state.settings, user, state.pages)}
    <main class="container">
      <section class="hero">
        <div>
          <span class="badge badge-accent">${esc(wl.heroBadge || `${wl.brandName} PERFORMANCE CLUB`)}</span>
          <h1>${esc(wl.heroTitle || "Train Harder. Track Every Class. Own Your Fitness.")}</h1>
          <p>${esc(wl.heroSubtitle || state.settings.tagline)}</p>
          <div class="row">
            <a class="btn btn-primary" href="/signup" data-link="/signup">Start Membership</a>
            <a class="btn" href="/login" data-link="/login">Portal Login (All Roles)</a>
            <button type="button" class="btn" id="launch-tenant-btn">Launch Your Own Gym Brand</button>
          </div>
          <p class="small muted" style="margin-top:14px;">Hours: ${esc(state.settings.openingHours)} &bull; ${esc(state.settings.address)}</p>
        </div>
        <div class="card">
          <div class="card-header">
            <h3>Latest Club News</h3>
            <span class="badge">${state.announcements.length} updates</span>
          </div>
          ${state.announcements
            .filter((a) => a.active !== false)
            .slice(0, 3)
            .map(
              (a) => `
              <div style="padding:10px 0; border-bottom:1px solid var(--border);">
                <strong>${esc(a.title)}</strong>
                <p class="small muted" style="margin:4px 0 0;">${esc(a.body)}</p>
              </div>`
            )
            .join("")}
        </div>
      </section>

      <section id="plans" style="margin-top:34px;">
        <div class="row space-between" style="margin-bottom:14px;">
          <h2 style="margin:0;">Membership Plans</h2>
          <span class="muted small">Use promo code <code>XTREME20</code> for 20% off</span>
        </div>
        <div class="grid grid-3">
          ${state.plans
            .filter((p) => p.active !== false)
            .map(
              (p) => `
              <div class="card">
                <div class="row space-between">
                  <h3 style="margin:0;">${esc(p.name)}</h3>
                  <span class="badge badge-accent">${p.classCredits < 0 ? "Unlimited" : `${p.classCredits} classes`}</span>
                </div>
                <div class="kpi-value" style="margin:12px 0 6px;">${money(p.price, state.settings.currencySymbol)}<span class="small muted">/${esc(p.interval)}</span></div>
                <p class="small muted" style="min-height:40px;">${esc(p.description)}</p>
                <div class="small" style="margin-bottom:14px;">Guest Passes: <strong>${p.guestPasses}</strong> / month</div>
                <a class="btn btn-primary btn-block" href="/signup?plan=${esc(p.id)}" data-link="/signup?plan=${esc(p.id)}">Choose ${esc(p.name)}</a>
              </div>`
            )
            .join("")}
        </div>
      </section>

      <section id="schedule" style="margin-top:34px;">
        <div class="row space-between" style="margin-bottom:14px;">
          <h2 style="margin:0;">Upcoming Class Timetable</h2>
          <a class="btn btn-sm" href="/login" data-link="/login">Sign in to book</a>
        </div>
        <div class="card table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Coach</th><th>Location</th><th>Time</th><th>Spots</th></tr></thead>
            <tbody>
              ${upcoming
                .map((s) => {
                  const cls = state.classes.find((c) => c.id === s.classId);
                  const coach = state.users.find((u) => u.id === s.instructorId);
                  const booked = state.bookings.filter((b) => b.sessionId === s.id && b.status === "booked").length;
                  return `
                    <tr>
                      <td><strong>${esc(cls?.name || "Class")}</strong> <span class="badge">${esc(cls?.category || "")}</span></td>
                      <td>${esc(coach ? `${coach.firstName} ${coach.lastName}` : "TBA")}</td>
                      <td>${esc(s.location)}</td>
                      <td>${esc(fmtDateTime(s.startAt))}</td>
                      <td>${Math.max(0, s.capacity - booked)} / ${s.capacity} open</td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section style="margin-top:34px;">
        <div class="row space-between" style="margin-bottom:14px;">
          <h2 style="margin:0;">Latest Training Articles</h2>
          <a class="btn btn-sm" href="/blogs" data-link="/blogs">All Articles</a>
        </div>
        <div class="grid grid-2">
          ${state.blogs.filter((b) => b.active !== false).slice(0, 2).map((b) => `
            <div class="card">
              <span class="badge">${esc(b.tag)}</span>
              <h3 style="margin:8px 0 4px;">${esc(b.title)}</h3>
              <p class="small muted">${esc(b.body.slice(0, 140))}...</p>
              <a class="small" href="/blogs/${esc(b.slug)}" data-link="/blogs/${esc(b.slug)}">Read article &rarr;</a>
            </div>`).join("")}
        </div>
      </section>

      ${saasPlans.length ? `
      <section id="saas-plans" style="margin-top:34px;">
        <div class="row space-between" style="margin-bottom:14px;">
          <div>
            <h2 style="margin:0;">White-Label Gym SaaS Plans</h2>
            <p class="small muted" style="margin:2px 0 0;">Launch your own branded gym & fitness portal with custom theme, domain & zero platform branding</p>
          </div>
          <a class="btn btn-sm" href="/install" data-link="/install">Try Setup Wizard</a>
        </div>
        <div class="grid grid-3">
          ${saasPlans.map((sp) => `
            <div class="card">
              <div class="row space-between"><strong>${esc(sp.name)}</strong><span class="badge ${sp.whiteLabelEnabled ? "badge-accent" : ""}">${sp.whiteLabelEnabled ? "White-Label" : "Standard"}</span></div>
              <div class="kpi-value" style="margin:10px 0;">${money(sp.price, state.settings.currencySymbol)}<span class="small muted">/${esc(sp.interval)}</span></div>
              <p class="small muted">${esc(sp.description)}</p>
              <ul class="small muted" style="padding-left:18px;margin:0 0 14px;">
                ${(sp.features || []).map((f) => `<li>${esc(f)}</li>`).join("")}
              </ul>
              <button type="button" class="btn btn-primary btn-block pick-saas-plan" data-spid="${esc(sp.id)}">Launch with ${esc(sp.name)}</button>
            </div>`).join("")}
        </div>
      </section>` : ""}

      <section id="contact" style="margin-top:34px;">
        <div class="card">
          <div class="card-header"><h2>Send an Enquiry</h2><span class="muted small">${esc(wl.supportEmail || state.settings.email)} &bull; ${esc(state.settings.phone)}</span></div>
          <form id="public-enquiry-form" class="grid grid-2">
            <div>
              <div class="field"><label>Your Name</label><input class="input" name="name" required placeholder="Alex Morgan" /></div>
              <div class="field"><label>Email</label><input class="input" type="email" name="email" required placeholder="alex@example.com" /></div>
              <div class="field"><label>Subject</label><input class="input" name="subject" required placeholder="Membership tour or PT session" /></div>
            </div>
            <div style="display:flex;flex-direction:column;">
              <div class="field" style="flex:1;"><label>Message</label><textarea class="input" name="text" rows="5" required placeholder="Tell us your goals..."></textarea></div>
              <button type="submit" class="btn btn-primary">Send Enquiry</button>
            </div>
          </form>
        </div>
      </section>

      <footer class="pub-footer small muted">
        <span>&copy; ${new Date().getFullYear()} ${esc(wl.brandName)}. ${esc(wl.copyrightText || "All rights reserved.")}</span>
        <span>${wl.hidePoweredBy ? "" : esc(wl.poweredByText || "")}</span>
      </footer>
    </main>
  `;

  const openTenantModal = (defaultPlanId = "sp_growth") => {
    const presets = state.presets || [];
    openModal(
      "Launch Your White-Label Gym Brand",
      `<form id="tenant-reg-form">
        <div class="grid grid-2">
          <div class="field"><label>Your Gym Name</label><input class="input" name="gymName" required placeholder="Ironhouse Athletics" /></div>
          <div class="field"><label>Workspace Slug</label><input class="input" name="slug" required placeholder="ironhouse" /></div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Owner Name</label><input class="input" name="ownerName" required /></div>
          <div class="field"><label>Owner Email</label><input class="input" type="email" name="ownerEmail" required /></div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>SaaS Tier</label><select name="saasPlanId">${saasPlans.map((p) => `<option value="${esc(p.id)}" ${p.id === defaultPlanId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
          <div class="field"><label>Theme Preset</label><select name="preset">${presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Provision My Branded Gym</button>
      </form>`,
      ({ close }) => {
        document.getElementById("tenant-reg-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const res = await db.registerTenant({
              gymName: fd.get("gymName"),
              slug: fd.get("slug"),
              ownerName: fd.get("ownerName"),
              ownerEmail: fd.get("ownerEmail"),
              saasPlanId: fd.get("saasPlanId"),
              preset: fd.get("preset"),
            });
            close();
            toast(`Workspace '${res.tenant.slug}' provisioned! Opening preview...`);
            window.location.href = res.previewUrl;
          } catch (err) {
            toast(err.message, "error");
          }
        });
      }
    );
  };

  document.getElementById("launch-tenant-btn")?.addEventListener("click", () => openTenantModal("sp_growth"));
  root.querySelectorAll(".pick-saas-plan").forEach((b) =>
    b.addEventListener("click", () => openTenantModal(b.dataset.spid))
  );

  document.getElementById("public-enquiry-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await db.addEnquiry({
        senderName: fd.get("name"),
        senderEmail: fd.get("email"),
        subject: fd.get("subject"),
        text: fd.get("text"),
      });
      e.target.reset();
      toast("Enquiry sent! Our front desk team will reply shortly.");
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

export function renderPublicBlogs(root, slug = null) {
  const state = db.getState();
  const activeBlogs = state.blogs.filter((b) => b.active !== false);
  const article = slug ? activeBlogs.find((b) => b.slug === slug) : null;

  root.innerHTML = `
    ${renderNav(state.settings, db.currentUser(), state.pages)}
    <main class="container">
      ${
        article
          ? `<div class="card">
              <a class="small" href="/blogs" data-link="/blogs">&larr; Back to Blog</a>
              <div style="margin-top:12px;"><span class="badge">${esc(article.tag)}</span></div>
              <h1>${esc(article.title)}</h1>
              <p class="small muted">By ${esc(article.author)} &bull; ${esc(fmtDate(article.publishedAt))}</p>
              <p style="white-space:pre-line;">${esc(article.body)}</p>
            </div>`
          : `<h1>XTREME Training & Nutrition Blog</h1>
             <div class="grid grid-2">
               ${activeBlogs.map((b) => `
                 <div class="card">
                   <span class="badge">${esc(b.tag)}</span>
                   <h3 style="margin:10px 0 4px;">${esc(b.title)}</h3>
                   <p class="small muted">By ${esc(b.author)} &bull; ${esc(fmtDate(b.publishedAt))}</p>
                   <p class="small muted">${esc(b.body.slice(0, 160))}...</p>
                   <a class="btn btn-sm" href="/blogs/${esc(b.slug)}" data-link="/blogs/${esc(b.slug)}">Read Full Post</a>
                 </div>`).join("")}
             </div>`
      }
    </main>
  `;
}

export function renderPublicPage(root, slug) {
  const state = db.getState();
  const page = state.pages.find((p) => p.slug === slug && p.active !== false);
  root.innerHTML = `
    ${renderNav(state.settings, db.currentUser(), state.pages)}
    <main class="container">
      <div class="card">
        ${
          page
            ? `<h1>${esc(page.title)}</h1><p style="white-space:pre-line;">${esc(page.content)}</p>`
            : `<h1>Page Not Found</h1><p class="muted">The requested page does not exist.</p>`
        }
      </div>
    </main>
  `;
}

export function renderLogin(root, nav) {
  const settings = db.getSettings();
  const state = db.getState();
  const presets = [
    { role: "Super Admin", email: "admin@xtreme.local", desc: "Full system control" },
    { role: "Sales / Front Desk", email: "staff@xtreme.local", desc: "Members, check-ins, enquiries" },
    { role: "POS Cashier", email: "pos@xtreme.local", desc: "Shop terminal & orders" },
    { role: "Instructor / Coach", email: "coach@xtreme.local", desc: "Roster & attendance sign-off" },
    { role: "Active Member (Pro)", email: "member@xtreme.local", desc: "Classes, workouts, diet, shop" },
    { role: "Pending Member", email: "pending@xtreme.local", desc: "PAR-Q & plan activation flow" },
  ];

  root.innerHTML = `
    ${renderNav(settings, db.currentUser(), state.pages)}
    <div class="auth-wrap">
      <div class="card">
        <h2 style="margin-top:0;">Sign In to ${esc(settings.gymName)}</h2>
        <p class="small muted">Mode: <strong>${esc(db.backendMode())}</strong></p>
        <form id="login-form">
          <div class="field"><label>Email</label><input class="input" type="email" name="email" id="login-email" required value="admin@xtreme.local" /></div>
          <div class="field"><label>Password</label><input class="input" type="password" name="passcode" id="login-pass" required value="xtreme123" /></div>
          <button type="submit" class="btn btn-primary btn-block">Sign In</button>
        </form>
        <div class="row space-between small muted" style="margin-top:14px;">
          <span>New? <a href="/signup" data-link="/signup">Create account</a></span>
          <button type="button" class="btn btn-sm" id="forgot-pw-btn">Forgot Password?</button>
        </div>
      </div>

      <div class="card" style="margin-top:16px;">
        <div class="card-header">
          <h3>Quick Role Launch (Demo Pass: <code>xtreme123</code>)</h3>
        </div>
        <div class="demo-grid">
          ${presets
            .map(
              (p) => `
              <button type="button" class="btn btn-sm quick-login" data-email="${esc(p.email)}" style="flex-direction:column;align-items:flex-start;padding:10px;">
                <span>${esc(p.role)}</span>
                <span class="muted" style="font-size:0.72rem;font-weight:400;">${esc(p.desc)}</span>
              </button>`
            )
            .join("")}
        </div>
      </div>
    </div>
  `;

  const doLogin = async (email, passcode) => {
    try {
      const user = await db.login(email, passcode);
      toast(`Signed in as ${user.firstName} (${user.role})`);
      nav("/portal");
    } catch (err) {
      toast(err.message, "error");
    }
  };

  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await doLogin(fd.get("email"), fd.get("passcode"));
  });

  document.getElementById("forgot-pw-btn")?.addEventListener("click", () => {
    openModal(
      "Reset Password",
      `<form id="req-rst-form" style="margin-bottom:14px;">
         <div class="field"><label>Account Email</label><input class="input" type="email" name="email" required value="${esc(document.getElementById("login-email")?.value || "")}" /></div>
         <button type="submit" class="btn btn-sm btn-primary">1. Request Reset Token</button>
       </form>
       <div id="rst-token-hint" class="small muted" style="margin-bottom:12px;"></div>
       <form id="do-rst-form">
         <div class="field"><label>Reset Token</label><input class="input" name="token" id="rst-token-inp" required placeholder="RST_..." /></div>
         <div class="field"><label>New Password (4+ chars)</label><input class="input" type="password" name="newPassword" required minlength="4" /></div>
         <button type="submit" class="btn btn-ok btn-block">2. Set New Password</button>
       </form>`,
      ({ root: mroot, close }) => {
        mroot.querySelector("#req-rst-form")?.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          try {
            const res = await db.forgotPassword(new FormData(ev.target).get("email"));
            const hint = mroot.querySelector("#rst-token-hint");
            if (res.demoToken) {
              hint.innerHTML = `Token queued in Notification Outbox: <code>${esc(res.demoToken)}</code>`;
              mroot.querySelector("#rst-token-inp").value = res.demoToken;
            } else {
              hint.textContent = res.message;
            }
            toast("Reset token issued");
          } catch (err) {
            toast(err.message, "error");
          }
        });
        mroot.querySelector("#do-rst-form")?.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.target);
          try {
            await db.resetPassword(fd.get("token"), fd.get("newPassword"));
            close();
            toast("Password updated! Sign in with your new password.");
          } catch (err) {
            toast(err.message, "error");
          }
        });
      }
    );
  });

  root.querySelectorAll(".quick-login").forEach((btn) => {
    btn.addEventListener("click", () => {
      doLogin(btn.dataset.email, "xtreme123");
    });
  });
}

export function renderSignup(root, nav, query) {
  const state = db.getState();
  const prePlan = query.get("plan") || state.plans[0]?.id;

  root.innerHTML = `
    ${renderNav(state.settings, db.currentUser(), state.pages)}
    <div class="auth-wrap">
      <div class="card">
        <h2 style="margin-top:0;">Join ${esc(state.settings.gymName)}</h2>
        <form id="signup-form">
          <div class="grid grid-2">
            <div class="field"><label>First Name</label><input class="input" name="firstName" required /></div>
            <div class="field"><label>Last Name</label><input class="input" name="lastName" required /></div>
          </div>
          <div class="field"><label>Email</label><input class="input" type="email" name="email" required /></div>
          <div class="field"><label>Phone</label><input class="input" name="phone" /></div>
          <div class="field">
            <label>Starting Plan</label>
            <select name="planId">
              ${state.plans
                .map(
                  (p) =>
                    `<option value="${esc(p.id)}" ${p.id === prePlan ? "selected" : ""}>${esc(p.name)} — ${money(p.price, state.settings.currencySymbol)}/mo</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="field"><label>Promo Code (Optional)</label><input class="input" name="couponCode" placeholder="e.g. XTREME20" /></div>
          <div class="field"><label>Password</label><input class="input" type="password" name="passcode" required minlength="6" /></div>
          <button type="submit" class="btn btn-primary btn-block">Create Account</button>
        </form>
        <p class="small muted" style="margin-top:14px;text-align:center;">
          Already have an account? <a href="/login" data-link="/login">Sign in</a>
        </p>
      </div>
    </div>
  `;

  document.getElementById("signup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const user = await db.signup({
        firstName: fd.get("firstName"),
        lastName: fd.get("lastName"),
        email: fd.get("email"),
        phone: fd.get("phone"),
        passcode: fd.get("passcode"),
        planId: fd.get("planId"),
        couponCode: fd.get("couponCode"),
      });
      toast("Welcome to XTREME!");
      nav(user.subStatus === "active" ? "/member" : "/member/subscription");
    } catch (err) {
      toast(err.message, "error");
    }
  });
}
