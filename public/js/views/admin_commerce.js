import { db } from "../store.js";
import { esc, money, fmtDateTime, toast, openModal, renderBarChartSvg, exportCsv, slugify } from "../utils.js";

export function renderAdminCommerce(container, user, section, nav) {
  const state = db.getState();
  const sym = state.settings.currencySymbol;
  const members = state.users.filter((u) => u.role === "member");

  if (section === "plans" || section === "coupons" || section === "taxes" || section === "payment-methods") {
    const canPlans = db.hasPermission(user, "plans:manage");
    const canCoupons = db.hasPermission(user, "coupons:manage");
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Plans, Coupons, Taxes & Payment Gateways</h1>
        <div class="row">
          ${canPlans ? `<button class="btn btn-sm btn-primary" id="add-plan-btn">+ Plan</button>` : ""}
          ${canCoupons ? `<button class="btn btn-sm" id="add-cpn-btn">+ Coupon</button>` : ""}
          ${canPlans ? `<button class="btn btn-sm" id="add-tax-btn">+ Tax</button>` : ""}
        </div>
      </div>
      <div class="grid grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header"><h3>Membership Plans (${state.plans.length})</h3></div>
          ${state.plans.map((p) => `
            <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div><strong>${esc(p.name)}</strong><div class="small muted">${p.classCredits < 0 ? "Unlimited" : p.classCredits} classes &bull; ${p.guestPasses} guest passes &bull; ${money(p.price, sym)}/${esc(p.interval)}</div></div>
              ${canPlans ? `<div class="row"><button class="btn btn-sm edit-plan" data-id="${esc(p.id)}">Edit</button><button class="btn btn-sm btn-danger del-item" data-col="plans" data-id="${esc(p.id)}">&times;</button></div>` : `<span class="badge">View only</span>`}
            </div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Promo Coupons (${state.coupons.length})</h3></div>
          ${state.coupons.length === 0
            ? `<p class="small muted">${canCoupons ? "No coupons created." : "Coupon management restricted to Admins."}</p>`
            : state.coupons.map((c) => `
              <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
                <div><code>${esc(c.code)}</code> <span class="badge">${c.type === "percent" ? `${c.value}% off` : money(c.value, sym) + " off"}</span><div class="small muted">Used ${c.usedCount}/${c.maxUses}</div></div>
                ${canCoupons ? `<div class="row"><button class="btn btn-sm toggle-cpn" data-id="${esc(c.id)}">${c.active ? "Disable" : "Enable"}</button><button class="btn btn-sm btn-danger del-item" data-col="coupons" data-id="${esc(c.id)}">&times;</button></div>` : ""}
              </div>`).join("")}
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>Payment Gateways</h3></div>
          ${state.paymentMethods.map((pm) => `
            <div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);">
              <div><strong>${esc(pm.name)}</strong><div class="small muted">${esc(pm.mode)}</div></div>
              ${canPlans ? `<button class="btn btn-sm toggle-pm" data-id="${esc(pm.id)}">${pm.active ? "Active" : "Disabled"}</button>` : `<span class="badge">${pm.active ? "Active" : "Disabled"}</span>`}
            </div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Tax Rules</h3></div>
          ${state.taxes.map((t) => `
            <div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);">
              <span><strong>${esc(t.country)}</strong> (${esc(t.label)}) — <span class="badge">${t.rate}%</span></span>
              ${canPlans ? `<button class="btn btn-sm btn-danger del-item" data-col="taxes" data-id="${esc(t.id)}">&times;</button>` : ""}
            </div>`).join("")}
        </div>
      </div>
    `;

    const openPlanModal = (plan = null) => {
      openModal(plan ? `Edit Plan: ${plan.name}` : "Create Membership Plan", `<form id="pl-form">
        <div class="field"><label>Name</label><input class="input" name="name" value="${esc(plan?.name || "")}" required /></div>
        <div class="grid grid-2"><div class="field"><label>Price</label><input class="input" type="number" step="0.01" name="price" value="${plan?.price ?? ""}" required /></div><div class="field"><label>Class Credits (-1 = Unlimited)</label><input class="input" type="number" name="classCredits" value="${plan?.classCredits ?? 12}" required /></div></div>
        <div class="field"><label>Guest Passes</label><input class="input" type="number" name="guestPasses" value="${plan?.guestPasses ?? 2}" required /></div>
        <div class="field"><label>Description</label><input class="input" name="description" value="${esc(plan?.description || "")}" required /></div>
        <button type="submit" class="btn btn-primary btn-block">Save Plan</button>
      </form>`, ({ close }) => {
        document.getElementById("pl-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("plans", {
              id: plan?.id, name: fd.get("name"), price: Number(fd.get("price")), interval: "month",
              classCredits: Number(fd.get("classCredits")), guestPasses: Number(fd.get("guestPasses")),
              active: true, features: plan?.features || [], description: fd.get("description"),
            });
            close(); toast(plan ? "Plan updated" : "Plan created"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    };

    document.getElementById("add-plan-btn")?.addEventListener("click", () => openPlanModal(null));
    container.querySelectorAll(".edit-plan").forEach((b) => b.addEventListener("click", () => {
      openPlanModal(state.plans.find((p) => p.id === b.dataset.id));
    }));
    document.getElementById("add-cpn-btn")?.addEventListener("click", () => {
      openModal("Create Promo Coupon", `<form id="cp-form">
        <div class="field"><label>Code</label><input class="input" name="code" required placeholder="SUMMER25" /></div>
        <div class="grid grid-2"><div class="field"><label>Type</label><select name="type"><option value="percent">Percent %</option><option value="fixed">Fixed $</option></select></div><div class="field"><label>Value</label><input class="input" type="number" name="value" value="15" required /></div></div>
        <button type="submit" class="btn btn-primary btn-block">Create Coupon</button>
      </form>`, ({ close }) => {
        document.getElementById("cp-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("coupons", {
              code: String(fd.get("code")).toUpperCase(), type: fd.get("type"), value: Number(fd.get("value")),
              maxUses: 100, usedCount: 0, active: true,
            });
            close(); toast("Coupon created"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    document.getElementById("add-tax-btn")?.addEventListener("click", () => {
      openModal("Add Tax Rule", `<form id="tax-form">
        <div class="field"><label>Country</label><input class="input" name="country" required placeholder="Canada" /></div>
        <div class="grid grid-2"><div class="field"><label>Label</label><input class="input" name="label" value="GST" required /></div><div class="field"><label>Rate (%)</label><input class="input" type="number" step="0.1" name="rate" value="5" required /></div></div>
        <button type="submit" class="btn btn-primary btn-block">Save Tax</button>
      </form>`, ({ close }) => {
        document.getElementById("tax-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("taxes", { country: fd.get("country"), label: fd.get("label"), rate: Number(fd.get("rate")), active: true });
            close(); toast("Tax rule added"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    container.querySelectorAll(".toggle-cpn").forEach((b) => b.addEventListener("click", async () => {
      try {
        const c = state.coupons.find((x) => x.id === b.dataset.id);
        await db.upsert("coupons", { id: c.id, active: !c.active });
        renderAdminCommerce(container, user, section, nav);
      } catch (err) { toast(err.message, "error"); }
    }));
    container.querySelectorAll(".toggle-pm").forEach((b) => b.addEventListener("click", async () => {
      try {
        const pm = state.paymentMethods.find((x) => x.id === b.dataset.id);
        await db.upsert("paymentMethods", { id: pm.id, active: !pm.active });
        renderAdminCommerce(container, user, section, nav);
      } catch (err) { toast(err.message, "error"); }
    }));
    container.querySelectorAll(".del-item").forEach((b) => b.addEventListener("click", async () => {
      try { await db.remove(b.dataset.col, b.dataset.id); toast("Deleted", "warn"); renderAdminCommerce(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
    }));
    return;
  }

  if (section === "products" || section === "orders") {
    if (!db.hasPermission(user, "orders:manage") && !db.hasPermission(user, "products:manage") && !db.hasPermission(user, "products:view")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Shop & inventory access requires product/order permissions.</p></div>`;
      return;
    }
    const canProd = db.hasPermission(user, "products:manage");
    const canOrd = db.hasPermission(user, "orders:manage");
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Shop Inventory, Variants & Orders</h1>
        <div class="row">
          ${canProd ? `<button class="btn btn-primary" id="add-prod-btn">+ Product</button>` : ""}
          ${db.hasPermission(user, "pos:operate") ? `<button class="btn" id="open-pos-btn">Open POS Terminal</button>` : ""}
        </div>
      </div>
      <div class="grid" style="gap:18px;">
        <div class="card table-wrap">
          <div class="card-header"><h3>Products (${state.products.length})</h3></div>
          <table>
            <thead><tr><th>Product / Variant</th><th>SKU</th><th>Location</th><th>Price</th><th>Stock</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.products.map((p) => `<tr><td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.category)} &bull; ${esc(p.variant || "Default")}</div></td><td><code>${esc(p.sku)}</code></td><td class="small">${esc(p.location || "Main")}</td><td>${money(p.price, sym)}</td><td>${p.stock}</td><td class="row">${canProd ? `<button class="btn btn-sm edit-prod" data-id="${esc(p.id)}">Edit</button><button class="btn btn-sm btn-danger del-prod" data-id="${esc(p.id)}">&times;</button>` : `<span class="small muted">Read-only</span>`}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="card table-wrap">
          <div class="card-header"><h3>Orders (${state.orders.length})</h3></div>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Source</th><th>Method</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${state.orders.map((o) => `<tr><td>${esc(o.id)}</td><td>${esc(o.customerName)}</td><td><span class="badge">${esc(o.source)}</span></td><td>${esc(o.paymentMethod)}</td><td><strong>${money(o.total, sym)}</strong></td><td><span class="badge ${o.status === "Paid" ? "badge-ok" : "badge-warn"}">${esc(o.status)}</span></td><td>${canOrd && o.status === "Paid" ? `<button class="btn btn-sm btn-warn refund-ord" data-id="${esc(o.id)}">Refund</button>` : `<span class="muted small">—</span>`}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const openProdModal = (prod = null) => {
      openModal(prod ? `Edit: ${prod.name}` : "Add Product", `<form id="prod-form">
        <div class="field"><label>Name</label><input class="input" name="name" value="${esc(prod?.name || "")}" required /></div>
        <div class="grid grid-2"><div class="field"><label>SKU</label><input class="input" name="sku" value="${esc(prod?.sku || "")}" required /></div><div class="field"><label>Variant</label><input class="input" name="variant" value="${esc(prod?.variant || "Standard")}" /></div></div>
        <div class="grid grid-2"><div class="field"><label>Category</label><input class="input" name="category" value="${esc(prod?.category || state.categories[0] || "Supplements")}" required /></div><div class="field"><label>Shop Location</label><select name="location">${state.shopLocations.map((l) => `<option ${l === prod?.location ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div></div>
        <div class="grid grid-2"><div class="field"><label>Price</label><input class="input" type="number" step="0.01" name="price" value="${prod?.price ?? ""}" required /></div><div class="field"><label>Stock</label><input class="input" type="number" name="stock" value="${prod?.stock ?? 25}" required /></div></div>
        <button type="submit" class="btn btn-primary btn-block">Save Product</button>
      </form>`, ({ close }) => {
        document.getElementById("prod-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("products", {
              id: prod?.id, name: fd.get("name"), sku: fd.get("sku"), variant: fd.get("variant"),
              category: fd.get("category"), location: fd.get("location"),
              price: Number(fd.get("price")), stock: Number(fd.get("stock")),
            });
            close(); toast(prod ? "Product updated" : "Product added"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    };

    document.getElementById("open-pos-btn")?.addEventListener("click", () => nav("/pos"));
    document.getElementById("add-prod-btn")?.addEventListener("click", () => openProdModal(null));
    container.querySelectorAll(".edit-prod").forEach((b) => b.addEventListener("click", () => {
      openProdModal(state.products.find((p) => p.id === b.dataset.id));
    }));
    container.querySelectorAll(".del-prod").forEach((b) => b.addEventListener("click", async () => {
      try { await db.remove("products", b.dataset.id); toast("Product deleted", "warn"); renderAdminCommerce(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
    }));
    container.querySelectorAll(".refund-ord").forEach((b) => b.addEventListener("click", async () => {
      try { await db.refundOrder(b.dataset.id); toast("Order refunded & stock restored"); renderAdminCommerce(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
    }));
    return;
  }

  if (section === "cms") {
    if (!db.hasPermission(user, "cms:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">CMS management requires content management permissions.</p></div>`;
      return;
    }
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Website Pages & Blog Posts</h1>
        <div class="row">
          <button class="btn btn-sm" id="add-page-btn">+ CMS Page</button>
          <button class="btn btn-sm btn-primary" id="add-blog-btn">+ Blog Post</button>
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>CMS Pages (${state.pages.length})</h3></div>
          ${state.pages.map((p) => `<div style="padding:10px 0;border-bottom:1px solid var(--border);"><div class="row space-between"><span><strong>${esc(p.title)}</strong> <code class="small">/pages/${esc(p.slug)}</code></span><div class="row"><button class="btn btn-sm edit-pg" data-id="${esc(p.id)}">Edit</button><button class="btn btn-sm btn-danger del-cms" data-col="pages" data-id="${esc(p.id)}">&times;</button></div></div><p class="small muted" style="margin:4px 0 0;">${esc(p.content)}</p></div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Blog Articles (${state.blogs.length})</h3></div>
          ${state.blogs.map((b) => `<div style="padding:10px 0;border-bottom:1px solid var(--border);"><div class="row space-between"><span><strong>${esc(b.title)}</strong> <span class="badge">${esc(b.tag)}</span></span><div class="row"><button class="btn btn-sm edit-blg" data-id="${esc(b.id)}">Edit</button><button class="btn btn-sm btn-danger del-cms" data-col="blogs" data-id="${esc(b.id)}">&times;</button></div></div><p class="small muted" style="margin:4px 0 0;">${esc(b.body.slice(0, 120))}...</p></div>`).join("")}
        </div>
      </div>
    `;
    const openPageModal = (pg = null) => {
      openModal(pg ? `Edit Page: ${pg.title}` : "Create CMS Page", `<form id="pg-form"><div class="field"><label>Title</label><input class="input" name="title" value="${esc(pg?.title || "")}" required /></div><div class="field"><label>Content</label><textarea class="input" name="content" rows="4" required>${esc(pg?.content || "")}</textarea></div><button type="submit" class="btn btn-primary btn-block">Save Page</button></form>`, ({ close }) => {
        document.getElementById("pg-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("pages", { id: pg?.id, title: fd.get("title"), slug: pg?.slug || slugify(fd.get("title")), content: fd.get("content"), active: true });
            close(); toast("Page saved"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    };
    const openBlogModal = (blg = null) => {
      openModal(blg ? `Edit Post: ${blg.title}` : "Publish Blog Post", `<form id="bl-form"><div class="field"><label>Title</label><input class="input" name="title" value="${esc(blg?.title || "")}" required /></div><div class="field"><label>Tag</label><input class="input" name="tag" value="${esc(blg?.tag || "Training")}" required /></div><div class="field"><label>Body</label><textarea class="input" name="body" rows="4" required>${esc(blg?.body || "")}</textarea></div><button type="submit" class="btn btn-primary btn-block">Save Article</button></form>`, ({ close }) => {
        document.getElementById("bl-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("blogs", {
              id: blg?.id, title: fd.get("title"), slug: blg?.slug || slugify(fd.get("title")), tag: fd.get("tag"),
              author: blg?.author || `${user.firstName} ${user.lastName}`, body: fd.get("body"), active: true, publishedAt: blg?.publishedAt || new Date().toISOString(),
            });
            close(); toast("Blog post saved"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    };
    document.getElementById("add-page-btn")?.addEventListener("click", () => openPageModal(null));
    document.getElementById("add-blog-btn")?.addEventListener("click", () => openBlogModal(null));
    container.querySelectorAll(".edit-pg").forEach((b) => b.addEventListener("click", () => openPageModal(state.pages.find((p) => p.id === b.dataset.id))));
    container.querySelectorAll(".edit-blg").forEach((b) => b.addEventListener("click", () => openBlogModal(state.blogs.find((x) => x.id === b.dataset.id))));
    container.querySelectorAll(".del-cms").forEach((b) => b.addEventListener("click", async () => {
      try { await db.remove(b.dataset.col, b.dataset.id); toast("Deleted", "warn"); renderAdminCommerce(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
    }));
    return;
  }

  if (section === "workouts" || section === "diets" || section === "badges") {
    if (!db.hasPermission(user, "fitness:manage") && !db.hasPermission(user, "badges:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Fitness programs and badges require fitness permissions.</p></div>`;
      return;
    }
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Fitness Programs, Diet Menus & Achievements</h1>
        <div class="row">
          <button class="btn btn-sm btn-primary" id="add-wp-btn">+ Workout Plan</button>
          <button class="btn btn-sm" id="add-dm-btn">+ Diet Menu</button>
          <button class="btn btn-sm" id="add-ex-btn">+ Exercise</button>
          <button class="btn btn-sm" id="award-bdg-btn">Award Badge</button>
        </div>
      </div>
      <div class="grid grid-3" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header"><h3>Workout Plans (${state.workoutPlans.length})</h3></div>
          ${state.workoutPlans.map((w) => `<div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);"><div><strong>${esc(w.name)}</strong><div class="small muted">${esc(w.goal)} &bull; ${esc(w.level)} &bull; ${w.exerciseIds.length} exercises</div></div><button class="btn btn-sm btn-danger del-fit" data-col="workoutPlans" data-id="${esc(w.id)}">&times;</button></div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Diet Menus (${state.dietMenus.length})</h3></div>
          ${state.dietMenus.map((d) => `<div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);"><div><strong>${esc(d.name)}</strong><div class="small muted">${d.calories} kcal &bull; P:${d.proteinG}g C:${d.carbsG}g F:${d.fatsG}g</div></div><button class="btn btn-sm btn-danger del-fit" data-col="dietMenus" data-id="${esc(d.id)}">&times;</button></div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Achievement Badges (${state.badges.length})</h3></div>
          ${state.badges.map((b) => `<div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);"><span>${esc(b.icon)} <strong>${esc(b.name)}</strong></span><span class="badge">${b.points} pts</span></div>`).join("")}
        </div>
      </div>
      <div class="card table-wrap">
        <div class="card-header"><h3>Exercise & Equipment Library (${state.exercises.length} exercises / ${state.equipments.length} equipment)</h3></div>
        <table>
          <thead><tr><th>Exercise</th><th>Muscle Group</th><th>Difficulty</th><th>Prescription</th><th>Equipment</th><th>Action</th></tr></thead>
          <tbody>
            ${state.exercises.map((ex) => {
              const eq = state.equipments.find((e) => e.id === ex.equipmentId);
              return `<tr><td><strong>${esc(ex.name)}</strong></td><td>${esc(ex.muscleGroup)}</td><td><span class="badge">${esc(ex.difficulty)}</span></td><td>${ex.sets} x ${esc(ex.reps)} (${ex.restSec}s rest)</td><td>${esc(eq?.name || "Bodyweight")}</td><td><button class="btn btn-sm btn-danger del-fit" data-col="exercises" data-id="${esc(ex.id)}">&times;</button></td></tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById("add-wp-btn")?.addEventListener("click", () => {
      openModal("Create Workout Plan", `<form id="wp-form">
        <div class="field"><label>Plan Title</label><input class="input" name="name" required /></div>
        <div class="grid grid-2"><div class="field"><label>Goal</label><input class="input" name="goal" value="Hypertrophy" required /></div><div class="field"><label>Level</label><select name="level"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></div></div>
        <div class="field"><label>Assign to All Active Members</label><input type="checkbox" name="assignAll" checked /></div>
        <button type="submit" class="btn btn-primary btn-block">Create Workout Plan</button>
      </form>`, ({ close }) => {
        document.getElementById("wp-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("workoutPlans", {
              name: fd.get("name"), goal: fd.get("goal"), level: fd.get("level"), durationWeeks: 6,
              assignedUserIds: fd.get("assignAll") ? members.map((m) => m.id) : [],
              exerciseIds: state.exercises.slice(0, 3).map((x) => x.id),
              description: "Custom coach-designed training block.",
            });
            close(); toast("Workout plan created"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    document.getElementById("add-dm-btn")?.addEventListener("click", () => {
      openModal("Create Diet Menu", `<form id="dm-form">
        <div class="field"><label>Menu Title</label><input class="input" name="name" required /></div>
        <div class="grid grid-2"><div class="field"><label>Calories</label><input class="input" type="number" name="calories" value="2000" required /></div><div class="field"><label>Protein (g)</label><input class="input" type="number" name="proteinG" value="160" required /></div></div>
        <button type="submit" class="btn btn-primary btn-block">Create Diet Menu</button>
      </form>`, ({ close }) => {
        document.getElementById("dm-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("dietMenus", {
              name: fd.get("name"), goal: "Balanced", calories: Number(fd.get("calories")),
              proteinG: Number(fd.get("proteinG")), carbsG: 200, fatsG: 65,
              assignedUserIds: members.map((m) => m.id),
              meals: [{ slot: "Daily Plan", items: "Balanced whole foods meeting macro targets." }],
            });
            close(); toast("Diet menu created"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    document.getElementById("add-ex-btn")?.addEventListener("click", () => {
      openModal("Add Exercise", `<form id="ex-form">
        <div class="field"><label>Exercise Name</label><input class="input" name="name" required /></div>
        <div class="grid grid-2"><div class="field"><label>Muscle Group</label><input class="input" name="muscleGroup" value="Full Body" required /></div><div class="field"><label>Difficulty</label><select name="difficulty"><option>Beginner</option><option selected>Intermediate</option><option>Advanced</option></select></div></div>
        <div class="grid grid-2"><div class="field"><label>Sets</label><input class="input" type="number" name="sets" value="3" required /></div><div class="field"><label>Reps</label><input class="input" name="reps" value="10-12" required /></div></div>
        <button type="submit" class="btn btn-primary btn-block">Save Exercise</button>
      </form>`, ({ close }) => {
        document.getElementById("ex-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("exercises", {
              name: fd.get("name"), muscleGroup: fd.get("muscleGroup"), difficulty: fd.get("difficulty"),
              sets: Number(fd.get("sets")), reps: fd.get("reps"), restSec: 60, instructions: "",
            });
            close(); toast("Exercise added"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    document.getElementById("award-bdg-btn")?.addEventListener("click", () => {
      openModal("Award Badge to Member", `<form id="bdg-form">
        <div class="field"><label>Member</label><select name="userId">${members.map((m) => `<option value="${esc(m.id)}">${esc(m.firstName)} ${esc(m.lastName)}</option>`).join("")}</select></div>
        <div class="field"><label>Badge</label><select name="badgeId">${state.badges.map((b) => `<option value="${esc(b.id)}">${esc(b.icon)} ${esc(b.name)}</option>`).join("")}</select></div>
        <button type="submit" class="btn btn-primary btn-block">Award Badge</button>
      </form>`, ({ close }) => {
        document.getElementById("bdg-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.awardBadge(fd.get("userId"), fd.get("badgeId"));
            close(); toast("Badge awarded!"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "warn"); }
        });
      });
    });
    container.querySelectorAll(".del-fit").forEach((b) => b.addEventListener("click", async () => {
      try { await db.remove(b.dataset.col, b.dataset.id); toast("Deleted", "warn"); renderAdminCommerce(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
    }));
    return;
  }

  if (section === "questionnaires" || section === "notifications") {
    if (!db.hasPermission(user, "settings:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Questionnaires and notifications require settings permissions.</p></div>`;
      return;
    }
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">PAR-Q Questionnaires & Notification Outbox</h1>
        <button class="btn btn-sm btn-primary" id="add-ntf-btn">+ Notification Template</button>
      </div>
      <div class="grid grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header"><h3>Health Questionnaires (${state.questionnaires.length})</h3></div>
          ${state.questionnaires.map((q) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div class="row space-between"><strong>${esc(q.name)}</strong><span class="badge badge-ok">${q.isDefault ? "Default" : "Active"}</span></div>
              <div class="small muted">${q.questions.length} questions &bull; ${state.parqSubmissions.length} member submissions</div>
            </div>`).join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Notification Templates (${state.notificationTemplates.length})</h3></div>
          ${state.notificationTemplates.map((n) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div class="row space-between"><strong>${esc(n.name)}</strong><span class="badge">${esc(n.channel)}</span></div>
              <div class="small muted">${esc(n.subject)}: ${esc(n.body)}</div>
            </div>`).join("")}
        </div>
      </div>
      <div class="card table-wrap">
        <div class="card-header"><h3>Notification Dispatch Outbox (${state.notificationLogs.length})</h3></div>
        <table>
          <thead><tr><th>Time</th><th>Template</th><th>Recipient</th><th>Subject</th><th>Message</th><th>Status</th></tr></thead>
          <tbody>
            ${state.notificationLogs.length === 0
              ? `<tr><td colspan="6" class="muted">No notifications queued yet (signups, bookings, renewals, or password resets log here).</td></tr>`
              : state.notificationLogs.slice(0, 20).map((n) => `<tr><td class="small muted">${esc(fmtDateTime(n.createdAt))}</td><td><code>${esc(n.templateKey)}</code></td><td>${esc(n.recipient)}</td><td>${esc(n.subject)}</td><td class="small muted">${esc(n.body)}</td><td><span class="badge badge-ok">${esc(n.status)}</span></td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById("add-ntf-btn")?.addEventListener("click", () => {
      openModal("Create Notification Template", `<form id="ntf-form">
        <div class="grid grid-2"><div class="field"><label>Key</label><input class="input" name="keyName" required placeholder="trial_followup" /></div><div class="field"><label>Name</label><input class="input" name="name" required /></div></div>
        <div class="field"><label>Subject</label><input class="input" name="subject" required /></div>
        <div class="field"><label>Body</label><textarea class="input" name="body" rows="3" required></textarea></div>
        <button type="submit" class="btn btn-primary btn-block">Save Template</button>
      </form>`, ({ close }) => {
        document.getElementById("ntf-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await db.upsert("notificationTemplates", {
              keyName: fd.get("keyName"), name: fd.get("name"), channel: "Email / Push",
              subject: fd.get("subject"), body: fd.get("body"), active: true,
            });
            close(); toast("Template created"); renderAdminCommerce(container, user, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      });
    });
    return;
  }

  if (section === "reports") {
    if (!db.hasPermission(user, "reports:view")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Reports & analytics require admin reporting permissions.</p></div>`;
      return;
    }
    let range = "monthly";
    let repData = null;

    const drawReports = async () => {
      if (!repData) {
        try { repData = await db.fetchReports(range); } catch {}
      }
      const fresh = db.getState();
      const revBySource = {};
      fresh.orders.filter((o) => o.status === "Paid").forEach((o) => { revBySource[o.source] = (revBySource[o.source] || 0) + Number(o.total || 0); });
      const chartData = Object.entries(revBySource).map(([label, value]) => ({ label, value: Math.round(value) }));
      const attendanceRate = fresh.bookings.filter((b) => b.attended !== null).length
        ? Math.round((fresh.bookings.filter((b) => b.attended === true).length / fresh.bookings.filter((b) => b.attended !== null).length) * 100)
        : 100;

      container.innerHTML = `
        <div class="row space-between" style="margin-bottom:16px;">
          <h1 style="margin:0;">Daily, Monthly & Yearly Reports</h1>
          <div class="row">
            ${["daily", "monthly", "yearly"].map((r) => `<button class="btn btn-sm rep-range ${range === r ? "btn-primary" : ""}" data-r="${r}">${r.toUpperCase()}</button>`).join("")}
            <button class="btn btn-sm" id="run-jobs-btn">Run Lifecycle Jobs</button>
            <button class="btn btn-sm" id="export-orders">Export CSV</button>
          </div>
        </div>
        <div class="grid grid-4" style="margin-bottom:18px;">
          <div class="kpi"><div class="kpi-label">${range.toUpperCase()} Revenue</div><div class="kpi-value">${money(repData?.revenue ?? 0, sym)}</div><div class="kpi-sub">${repData?.orderCount ?? 0} orders</div></div>
          <div class="kpi"><div class="kpi-label">New Members (${range})</div><div class="kpi-value">${repData?.newMembers ?? 0}</div><div class="kpi-sub">${repData?.activeSubs ?? 0} active total</div></div>
          <div class="kpi"><div class="kpi-label">Check-Ins (${range})</div><div class="kpi-value">${repData?.checkinsAllowed ?? 0}</div><div class="kpi-sub">${attendanceRate}% class attendance</div></div>
          <div class="kpi"><div class="kpi-label">Bookings (${range})</div><div class="kpi-value">${repData?.bookingsCount ?? 0}</div></div>
        </div>
        <div class="grid grid-2">
          <div class="card">
            <div class="card-header"><h3>All-Time Revenue by Source (${sym})</h3></div>
            ${renderBarChartSvg(chartData)}
          </div>
          <div class="card table-wrap">
            <div class="card-header"><h3>System Audit Log (${fresh.auditLogs.length})</h3></div>
            <table>
              <thead><tr><th>Time</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
              <tbody>
                ${fresh.auditLogs.slice(0, 12).map((a) => `<tr><td class="small muted">${esc(fmtDateTime(a.createdAt))}</td><td><code>${esc(a.action)}</code></td><td>${esc(a.entity)}</td><td class="small">${esc(a.details)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">No audit events recorded yet.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
      container.querySelectorAll(".rep-range").forEach((b) => b.addEventListener("click", async () => {
        range = b.dataset.r;
        repData = await db.fetchReports(range);
        drawReports();
      }));
      document.getElementById("run-jobs-btn")?.addEventListener("click", async () => {
        try {
          const sum = await db.runScheduledJobs();
          toast(`Jobs ran: ${sum.renewed} renewed, ${sum.expired} expired, ${sum.tokensPurged} tokens purged`);
          repData = await db.fetchReports(range);
          drawReports();
        } catch (err) { toast(err.message, "error"); }
      });
      document.getElementById("export-orders")?.addEventListener("click", () => {
        exportCsv("xtreme-orders.csv", fresh.orders.map((o) => ({ id: o.id, customer: o.customerName, source: o.source, method: o.paymentMethod, status: o.status, total: o.total, date: o.createdAt })));
      });
    };
    drawReports();
    return;
  }

  if (section === "addons" || section === "settings") {
    if (!db.hasPermission(user, "settings:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Settings and addons require admin configuration permissions.</p></div>`;
      return;
    }
    const s = state.settings;
    const addonList = [
      ["shop", "Pro Shop & POS", "Product catalog, multi-location inventory, and cashier POS"],
      ["workoutplan", "Workout Plans & Player", "Exercise library, assigned routines, and live workout timer"],
      ["dietmenu", "Diet Menus & Macros", "Meal schedules and calorie/macro breakdown for members"],
      ["achievement", "Achievements & Badges", "Gamified member badges and points progression"],
      ["friends", "Friends & Social", "Member buddy connections and shared class visibility"],
      ["schedulefeedback", "Class Feedback", "Post-class multi-metric ratings and moderation"],
      ["autorenewal", "Auto-Renewal Billing", "Automatic renewal controls in member billing"],
    ];

    container.innerHTML = `
      <h1 style="margin-top:0;">Settings & Modular Addon Manager</h1>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>Gym Configuration</h3></div>
          <form id="settings-form">
            <div class="field"><label>Brand / Gym Name</label><input class="input" name="gymName" value="${esc(s.gymName)}" required /></div>
            <div class="field"><label>Tagline</label><input class="input" name="tagline" value="${esc(s.tagline)}" /></div>
            <div class="grid grid-2"><div class="field"><label>Email</label><input class="input" name="email" value="${esc(s.email)}" /></div><div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(s.phone)}" /></div></div>
            <div class="grid grid-2"><div class="field"><label>Currency Symbol</label><input class="input" name="currencySymbol" value="${esc(s.currencySymbol)}" /></div><div class="field"><label>Tax Rate (%)</label><input class="input" type="number" name="taxRate" value="${s.taxRate}" /></div></div>
            <div class="field"><label>Opening Hours</label><input class="input" name="openingHours" value="${esc(s.openingHours)}" /></div>
            <button type="submit" class="btn btn-primary btn-block">Save Settings</button>
          </form>
          <hr style="border-color:var(--border);margin:14px 0;">
          <p class="small muted">Data Driver: <strong>${esc(db.backendMode())}</strong></p>
          <button class="btn btn-danger btn-sm" id="reset-demo-btn">Reset SQLite Database to Seed</button>
        </div>

        <div class="card">
          <div class="card-header"><h3>Feature Addons (Live Toggle)</h3></div>
          ${addonList.map(([key, title, desc]) => `
            <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div><strong>${esc(title)}</strong><div class="small muted">${esc(desc)}</div></div>
              <button class="btn btn-sm ${state.addons[key] ? "btn-ok" : ""} toggle-addon" data-key="${esc(key)}">${state.addons[key] ? "Enabled" : "Disabled"}</button>
            </div>`).join("")}
        </div>
      </div>
    `;
    document.getElementById("settings-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await db.updateSettings({
          gymName: fd.get("gymName"), tagline: fd.get("tagline"), email: fd.get("email"), phone: fd.get("phone"),
          currencySymbol: fd.get("currencySymbol"), taxRate: Number(fd.get("taxRate")), openingHours: fd.get("openingHours"),
        });
        toast("Settings saved");
        renderAdminCommerce(container, user, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    container.querySelectorAll(".toggle-addon").forEach((b) => b.addEventListener("click", async () => {
      try {
        const enabled = await db.toggleAddon(b.dataset.key);
        toast(`${b.dataset.key} ${enabled ? "enabled" : "disabled"}`);
        nav("/admin/addons");
      } catch (err) { toast(err.message, "error"); }
    }));
    document.getElementById("reset-demo-btn")?.addEventListener("click", async () => {
      try {
        await db.resetDemo();
        toast("SQLite database reset to seed", "warn");
        nav("/login");
      } catch (err) { toast(err.message, "error"); }
    });
  }
}
