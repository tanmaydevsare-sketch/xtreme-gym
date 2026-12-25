import { db, ROLE_META } from "./store.js";
import { esc, toast } from "./utils.js";
import { applyWhiteLabelTheme, renderBrandMark } from "./theme.js";
import { renderPublicHome, renderPublicBlogs, renderPublicPage, renderLogin, renderSignup } from "./views/public.js";
import { renderAdmin } from "./views/admin.js";
import { renderPos } from "./views/pos.js";
import { renderInstructor } from "./views/instructor.js";
import { renderMember } from "./views/member.js";
import { renderSaas } from "./views/saas.js";
import { renderInstallWizard } from "./views/install.js";

const rootEl = document.getElementById("app");

function navigate(path) {
  window.history.pushState({}, "", path);
  render();
}

function getMenusForUser(user) {
  if (user.role === "member") {
    const items = [
      { label: "Dashboard & Pass", path: "/member", section: "dashboard" },
      { label: "Book a Class", path: "/member/bookable", section: "bookable" },
      { label: "My Booked Classes", path: "/member/booked", section: "booked" },
      { label: "Workout Plans", path: "/member/workouts", section: "workouts", addon: "workoutplan" },
      { label: "Diet Menus", path: "/member/diets", section: "diets", addon: "dietmenu" },
      { label: "Achievements", path: "/member/badges", section: "badges", addon: "achievement" },
      { label: "Friends", path: "/member/friends", section: "friends", addon: "friends" },
      { label: "Guest Passes", path: "/member/guest-passes", section: "guest-passes" },
      { label: "Pro Shop", path: "/member/shop", section: "shop", addon: "shop" },
      { label: "Check-in History", path: "/member/checkins", section: "checkins" },
      { label: "Subscription & Billing", path: "/member/subscription", section: "subscription" },
      { label: "Messages", path: "/member/messages", section: "messages" },
      { label: "My Account & PAR-Q", path: "/member/account", section: "account" },
    ];
    return items.filter((i) => !i.addon || db.hasAddon(i.addon));
  }
  if (user.role === "instructor") {
    return [
      { label: "My Classes & Roster", path: "/instructor", section: "coach-dashboard" },
      { label: "Class Feedback", path: "/instructor/feedback", section: "coach-feedback" },
      { label: "Tasks & Notices", path: "/instructor/tasks", section: "coach-tasks" },
    ];
  }
  if (user.role === "pos") {
    return [
      { label: "POS Register", path: "/pos", section: "pos" },
      { label: "Orders", path: "/pos/orders", section: "pos-orders" },
    ];
  }

  const items = [
    { label: "Dashboard", path: "/admin", section: "dashboard", perm: "dashboard:view" },
    { label: "Enquiry Leads", path: "/admin/leads", section: "leads", perm: "members:enquiry" },
    { label: "Members", path: "/admin/members", section: "members", perm: "members:list" },
    { label: "Gate Check-In", path: "/admin/checkin", section: "checkin", perm: "checkins:manage" },
    { label: "Classes & Templates", path: "/admin/classes", section: "classes", perm: "classes:view" },
    { label: "Instructors", path: "/admin/instructors", section: "instructors", perm: "instructors:manage" },
    { label: "Plans & Coupons", path: "/admin/plans", section: "plans", perm: "plans:view" },
    { label: "Enquiries & Tasks", path: "/admin/enquiries", section: "enquiries", perm: "enquiries:manage" },
    { label: "Shop & Inventory", path: "/admin/products", section: "products", perm: "orders:manage", addon: "shop" },
    { label: "POS Terminal", path: "/pos", section: "pos", perm: "pos:operate", addon: "shop" },
    { label: "Workouts, Diet & Badges", path: "/admin/workouts", section: "workouts", perm: "fitness:manage" },
    { label: "Pages & Blog", path: "/admin/cms", section: "cms", perm: "cms:manage" },
    { label: "PAR-Q & Notifications", path: "/admin/questionnaires", section: "questionnaires", perm: "settings:manage" },
    { label: "Reports", path: "/admin/reports", section: "reports", perm: "reports:view" },
    { label: "Staff & RBAC", path: "/admin/staff", section: "staff", perm: "staff:manage" },
    { label: "White-Label & SaaS", path: "/saas", section: "saas", perm: "settings:manage" },
    { label: "Settings & Addons", path: "/admin/settings", section: "settings", perm: "settings:manage" },
  ];
  return items.filter((item) => db.hasPermission(user, item.perm) && (!item.addon || db.hasAddon(item.addon)));
}

function renderShell(user, menus, activeSection, renderBody) {
  const settings = db.getSettings();
  const wl = db.getWhiteLabel();
  const roleLabel = ROLE_META[user.role]?.label || user.role;
  const imp = db.impersonator();

  rootEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="app-sidebar">
        <a class="brand" href="/" data-link="/">
          ${renderBrandMark(wl)}
          <span>${esc(wl.brandName || settings.gymName)}</span>
        </a>
        <div class="small muted" style="padding:0 4px;">
          <span class="badge badge-accent">${esc(roleLabel)}</span>
        </div>
        <nav class="nav-list">
          ${menus
            .map(
              (m) => `
              <button class="nav-item ${m.section === activeSection ? "active" : ""}" data-nav="${esc(m.path)}">
                <span>${esc(m.label)}</span>
              </button>`
            )
            .join("")}
        </nav>
        <div style="border-top:1px solid var(--border);padding-top:12px;">
          <div class="small"><strong>${esc(user.firstName)} ${esc(user.lastName)}</strong></div>
          <div class="small muted" style="margin-bottom:10px;word-break:break-all;">${esc(user.email)}</div>
          <div class="row">
            <button class="btn btn-sm" id="view-site-btn">Public Site</button>
            <button class="btn btn-sm btn-danger" id="logout-btn">Logout</button>
          </div>
        </div>
      </aside>
      <div class="main-col">
        <header class="topbar">
          <div class="row">
            <button class="btn btn-sm mobile-only" id="drawer-toggle">Menu</button>
            <strong class="small muted">${esc(settings.gymName)} &bull; ${esc(db.backendMode())}</strong>
            ${imp ? `<button class="btn btn-sm btn-warn" id="exit-imp-btn">Impersonating Member &bull; Return to Admin</button>` : ""}
          </div>
          <div class="row">
            <span class="badge">${esc(roleLabel)}</span>
            <button class="btn btn-sm" id="switch-role-btn">Switch Role</button>
          </div>
        </header>
        <main class="content" id="view-container"></main>
      </div>
    </div>
  `;

  document.getElementById("drawer-toggle")?.addEventListener("click", () => {
    document.getElementById("app-sidebar")?.classList.toggle("open");
  });
  rootEl.querySelectorAll("[data-nav]").forEach((btn) =>
    btn.addEventListener("click", () => navigate(btn.dataset.nav))
  );
  document.getElementById("view-site-btn")?.addEventListener("click", () => navigate("/"));
  document.getElementById("exit-imp-btn")?.addEventListener("click", async () => {
    try {
      await db.exitImpersonation();
      toast("Returned to Admin session");
      navigate("/admin/members");
    } catch (err) {
      toast(err.message, "error");
    }
  });
  document.getElementById("switch-role-btn")?.addEventListener("click", async () => {
    await db.logout();
    navigate("/login");
  });
  document.getElementById("logout-btn")?.addEventListener("click", async () => {
    await db.logout();
    toast("Signed out");
    navigate("/login");
  });

  renderBody(document.getElementById("view-container"));
}

function render() {
  applyWhiteLabelTheme(db.getWhiteLabel());
  const url = new URL(window.location.href);
  const path = url.pathname;
  const query = url.searchParams;
  const user = db.currentUser();

  if (path === "/install") return renderInstallWizard(rootEl, navigate);
  if (path === "/" || path === "/home") return renderPublicHome(rootEl, navigate);
  if (path === "/blogs") return renderPublicBlogs(rootEl, null);
  if (path.startsWith("/blogs/")) return renderPublicBlogs(rootEl, path.slice("/blogs/".length));
  if (path.startsWith("/pages/")) return renderPublicPage(rootEl, path.slice("/pages/".length));
  if (path === "/login") return renderLogin(rootEl, navigate);
  if (path === "/signup") return renderSignup(rootEl, navigate, query);

  if (!user) return navigate("/login");
  if (path === "/portal") return navigate(ROLE_META[user.role]?.portal || "/member");

  const menus = getMenusForUser(user);

  if (path.startsWith("/saas")) {
    return renderShell(user, menus, "saas", (c) => renderSaas(c, user, navigate));
  }

  if (path.startsWith("/pos")) {
    if (!db.hasPermission(user, "pos:operate")) {
      toast("Access restricted to POS/Admin roles", "warn");
      return navigate("/portal");
    }
    const section = path === "/pos/orders" ? "pos-orders" : "pos";
    return renderShell(user, menus, section, (c) => renderPos(c, user, section));
  }

  if (path.startsWith("/instructor")) {
    if (user.role !== "instructor" && user.role !== "admin") return navigate("/portal");
    const map = { "/instructor": "coach-dashboard", "/instructor/feedback": "coach-feedback", "/instructor/tasks": "coach-tasks" };
    const section = map[path] || "coach-dashboard";
    return renderShell(user, menus, section, (c) => renderInstructor(c, user, section));
  }

  if (path.startsWith("/member")) {
    if (user.role !== "member") return navigate("/portal");
    const map = {
      "/member": "dashboard",
      "/member/bookable": "bookable",
      "/member/booked": "booked",
      "/member/workouts": "workouts",
      "/member/diets": "diets",
      "/member/badges": "badges",
      "/member/friends": "friends",
      "/member/guest-passes": "guest-passes",
      "/member/shop": "shop",
      "/member/checkins": "checkins",
      "/member/subscription": "subscription",
      "/member/billing": "billing",
      "/member/messages": "messages",
      "/member/account": "account",
    };
    const section = map[path] || "dashboard";
    return renderShell(user, menus, section, (c) => renderMember(c, user, section, navigate));
  }

  if (path.startsWith("/admin")) {
    if (user.role !== "admin" && user.role !== "staff") return navigate("/portal");
    const map = {
      "/admin": "dashboard",
      "/admin/leads": "leads",
      "/admin/members": "members",
      "/admin/checkin": "checkin",
      "/admin/classes": "classes",
      "/admin/templates": "templates",
      "/admin/locations": "locations",
      "/admin/feedbacks": "feedbacks",
      "/admin/instructors": "instructors",
      "/admin/plans": "plans",
      "/admin/coupons": "coupons",
      "/admin/taxes": "taxes",
      "/admin/payment-methods": "payment-methods",
      "/admin/enquiries": "enquiries",
      "/admin/tasks": "tasks",
      "/admin/announcements": "announcements",
      "/admin/products": "products",
      "/admin/orders": "orders",
      "/admin/workouts": "workouts",
      "/admin/diets": "diets",
      "/admin/badges": "badges",
      "/admin/cms": "cms",
      "/admin/questionnaires": "questionnaires",
      "/admin/notifications": "notifications",
      "/admin/reports": "reports",
      "/admin/staff": "staff",
      "/admin/addons": "addons",
      "/admin/settings": "settings",
    };
    const section = map[path] || "dashboard";
    return renderShell(user, menus, section, (c) => renderAdmin(c, user, section, navigate));
  }

  navigate("/portal");
}

document.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-link]");
  if (link) {
    e.preventDefault();
    navigate(link.getAttribute("data-link"));
  }
});

window.addEventListener("popstate", render);
db.init()
  .then(() => render())
  .catch((err) => {
    rootEl.innerHTML = `<div class="container"><div class="card"><h2>Backend Connection Error</h2><p class="muted">${esc(err.message)}</p></div></div>`;
  });
