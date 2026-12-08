import { db, ROLE_META, ALL_PERMISSIONS } from "../store.js";
import { esc, money, fmtDate, fmtDateTime, toast, openModal, renderBarChartSvg, exportCsv, parseCsvText, printHtml } from "../utils.js";
import { renderAdminCommerce } from "./admin_commerce.js";

const ADMIN_COMMERCE_SECTIONS = new Set([
  "plans", "coupons", "taxes", "payment-methods",
  "products", "orders", "cms",
  "workouts", "diets", "badges",
  "questionnaires", "notifications", "reports",
  "addons", "settings",
]);

export function renderAdmin(container, user, section, nav) {
  if (ADMIN_COMMERCE_SECTIONS.has(section)) {
    return renderAdminCommerce(container, user, section, nav);
  }

  const state = db.getState();
  const sym = state.settings.currencySymbol;
  const members = state.users.filter((u) => u.role === "member");
  const staff = state.users.filter((u) => u.role !== "member");

  if (section === "members" || section === "leads") {
    const isLeads = section === "leads";
    let filter = "";
    let statusFilter = "All";

    const draw = () => {
      const fresh = db.getState();
      const list = fresh.users
        .filter((u) => u.role === "member")
        .filter((u) => (isLeads ? u.isEnquiryLead || u.status === "Pending" : true))
        .filter((u) => statusFilter === "All" || u.status === statusFilter)
        .filter((u) => `${u.firstName} ${u.lastName} ${u.email} ${u.memberCode}`.toLowerCase().includes(filter.toLowerCase()));

      container.innerHTML = `
        <div class="row space-between" style="margin-bottom:16px;">
          <div>
            <h1 style="margin:0;">${isLeads ? "Member Enquiries / Leads" : "Members"} (${list.length})</h1>
            <p class="muted small" style="margin:4px 0 0;">${isLeads ? "Prospective signups and follow-up pipeline" : "Full member directory, RAG flags, PAR-Q & impersonation"}</p>
          </div>
          <div class="row">
            <input class="input" id="mem-search" style="width:210px;" placeholder="Search name, email, code..." value="${esc(filter)}" />
            <select id="mem-status" style="width:130px;">
              <option ${statusFilter === "All" ? "selected" : ""}>All</option>
              <option ${statusFilter === "Active" ? "selected" : ""}>Active</option>
              <option ${statusFilter === "Pending" ? "selected" : ""}>Pending</option>
              <option ${statusFilter === "Suspended" ? "selected" : ""}>Suspended</option>
            </select>
            ${db.hasPermission(user, "members:create") ? `<button class="btn btn-sm" id="import-csv-btn">Import CSV</button>` : ""}
            <button class="btn btn-sm" id="export-csv-btn">Export CSV</button>
            ${db.hasPermission(user, "members:create") ? `<button class="btn btn-primary" id="add-member-btn">+ New Member</button>` : ""}
          </div>
        </div>
        <div class="card table-wrap">
          <table>
            <thead><tr><th>Member</th><th>Contact</th><th>Code / RFID</th><th>Plan</th><th>RAG</th><th>PAR-Q</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${list
                .map((m) => {
                  const p = fresh.plans.find((pl) => pl.id === m.planId);
                  const ragClass = m.rag === "Red" ? "badge-danger" : m.rag === "Amber" ? "badge-warn" : "badge-ok";
                  return `
                    <tr>
                      <td><strong>${esc(m.firstName)} ${esc(m.lastName)}</strong><div class="small muted">Joined ${esc(fmtDate(m.createdAt))}</div></td>
                      <td class="small">${esc(m.email)}<div class="muted">${esc(m.phone || "")}</div></td>
                      <td class="small"><code>${esc(m.memberCode)}</code><div class="muted">${esc(m.rfidCard || "No RFID")}</div></td>
                      <td>${esc(p ? p.name : "None")}</td>
                      <td><span class="badge ${ragClass}">${esc(m.rag || "Green")}</span></td>
                      <td>${m.parqCompleted ? `<span class="badge badge-ok">Done</span>` : `<span class="badge badge-warn">Pending</span>`}</td>
                      <td><span class="badge ${m.subStatus === "active" ? "badge-ok" : "badge-warn"}">${esc(m.status)} (${esc(m.subStatus)})</span></td>
                      <td class="row">
                        <button class="btn btn-sm view-mem" data-id="${esc(m.id)}">Manage</button>
                        <button class="btn btn-sm btn-ok quick-checkin" data-code="${esc(m.memberCode)}">Check In</button>
                        ${db.hasPermission(user, "members:impersonate") ? `<button class="btn btn-sm login-as" data-id="${esc(m.id)}">Login As</button>` : ""}
                      </td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      document.getElementById("mem-search")?.addEventListener("input", (e) => {
        filter = e.target.value;
        draw();
        const inp = document.getElementById("mem-search");
        inp?.focus();
        inp?.setSelectionRange(filter.length, filter.length);
      });
      document.getElementById("mem-status")?.addEventListener("change", (e) => { statusFilter = e.target.value; draw(); });
      document.getElementById("export-csv-btn")?.addEventListener("click", () => {
        exportCsv("xtreme-members.csv", list.map((m) => ({
          firstName: m.firstName, lastName: m.lastName, email: m.email, phone: m.phone,
          memberCode: m.memberCode, status: m.status, subStatus: m.subStatus, rag: m.rag || "Green",
        })));
      });

      document.getElementById("import-csv-btn")?.addEventListener("click", () => {
        openModal(
          "Import Members CSV",
          `<form id="csv-form">
            <p class="small muted">Paste CSV with headers: <code>firstName,lastName,email,phone</code></p>
            <textarea class="input" name="csv" rows="6" placeholder="firstName,lastName,email,phone&#10;Jane,Doe,jane@example.com,+15550191"></textarea>
            <button type="submit" class="btn btn-primary btn-block" style="margin-top:10px;">Import Members</button>
          </form>`,
          ({ close }) => {
            document.getElementById("csv-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              try {
                const rows = parseCsvText(new FormData(e.target).get("csv"));
                const count = await db.importMembersCsv(rows);
                close();
                toast(`Imported ${count} member(s)`);
                draw();
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      });

      document.getElementById("add-member-btn")?.addEventListener("click", () => {
        openModal(
          "Create Member",
          `<form id="new-mem-form">
            <div class="grid grid-2">
              <div class="field"><label>First Name</label><input class="input" name="firstName" required /></div>
              <div class="field"><label>Last Name</label><input class="input" name="lastName" required /></div>
            </div>
            <div class="field"><label>Email</label><input class="input" type="email" name="email" required /></div>
            <div class="grid grid-2">
              <div class="field"><label>Phone</label><input class="input" name="phone" /></div>
              <div class="field"><label>RFID Card</label><input class="input" name="rfidCard" placeholder="RF-100200" /></div>
            </div>
            <div class="field"><label>Assign Plan</label>
              <select name="planId">
                <option value="">No Plan (Pending Lead)</option>
                ${fresh.plans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${money(p.price, sym)})</option>`).join("")}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Save Member</button>
          </form>`,
          ({ close }) => {
            document.getElementById("new-mem-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                const created = await db.upsertMember({
                  role: "member",
                  firstName: fd.get("firstName"),
                  lastName: fd.get("lastName"),
                  email: fd.get("email"),
                  phone: fd.get("phone"),
                  rfidCard: fd.get("rfidCard"),
                  rag: "Green",
                  passcode: "xtreme123",
                  status: "Pending",
                  isEnquiryLead: !fd.get("planId"),
                  subStatus: "none",
                  requestParq: true,
                });
                if (fd.get("planId")) await db.subscribeMember(created.id, fd.get("planId"), "Cash");
                close();
                toast("Member added");
                draw();
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      });

      container.querySelectorAll(".view-mem").forEach((b) =>
        b.addEventListener("click", () => {
          const mid = b.dataset.id;
          const m = db.getState().users.find((u) => u.id === mid);
          if (!m) return;
          openModal(
            `Manage: ${m.firstName} ${m.lastName}`,
            `<form id="edit-mem-form">
              <div class="grid grid-2">
                <div class="field"><label>First Name</label><input class="input" name="firstName" value="${esc(m.firstName)}" required /></div>
                <div class="field"><label>Last Name</label><input class="input" name="lastName" value="${esc(m.lastName)}" required /></div>
              </div>
              <div class="grid grid-2">
                <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(m.phone || "")}" /></div>
                <div class="field"><label>Status</label>
                  <select name="status"><option ${m.status === "Active" ? "selected" : ""}>Active</option><option ${m.status === "Pending" ? "selected" : ""}>Pending</option><option ${m.status === "Suspended" ? "selected" : ""}>Suspended</option></select>
                </div>
              </div>
              <div class="grid grid-2">
                <div class="field"><label>RAG Flag</label>
                  <select name="rag"><option ${m.rag === "Green" ? "selected" : ""}>Green</option><option ${m.rag === "Amber" ? "selected" : ""}>Amber</option><option ${m.rag === "Red" ? "selected" : ""}>Red</option></select>
                </div>
                <div class="field"><label>RFID Card</label><input class="input" name="rfidCard" value="${esc(m.rfidCard || "")}" /></div>
              </div>
              <div class="field"><label>Activate / Switch Plan</label>
                <select name="planId">
                  <option value="">Keep Current</option>
                  ${fresh.plans.map((p) => `<option value="${esc(p.id)}" ${p.id === m.planId ? "selected" : ""}>${esc(p.name)} (${money(p.price, sym)})</option>`).join("")}
                </select>
              </div>
              <div class="row" style="margin-bottom:12px;">
                <label class="row small"><input type="checkbox" name="requestParq" ${m.requestParq ? "checked" : ""} /> Request PAR-Q Form</label>
              </div>
              <div class="row">
                ${db.hasPermission(user, "members:edit") ? `<button type="submit" class="btn btn-primary" style="flex:1;">Update Member</button><button type="button" class="btn btn-danger" id="del-mem-btn">Delete</button>` : `<span class="small muted">Profile updates require member edit permission.</span>`}
              </div>
            </form>
            <hr style="border-color:var(--border);margin:14px 0;">
            <form id="note-form" class="row">
              <input class="input" name="note" placeholder="Add staff note..." style="flex:1;" required />
              <button type="submit" class="btn btn-sm">Add Note</button>
            </form>
            <div style="margin-top:10px;max-height:140px;overflow-y:auto;">
              ${(m.notes || []).map((n) => `<div class="small" style="padding:6px 0;border-bottom:1px solid var(--border);"><strong>${esc(n.author)}</strong> (${esc(fmtDateTime(n.at))}): ${esc(n.text)}</div>`).join("") || `<p class="small muted">No notes yet.</p>`}
            </div>`,
            ({ close }) => {
              document.getElementById("edit-mem-form")?.addEventListener("submit", async (e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                try {
                  await db.upsertMember({
                    id: m.id,
                    firstName: fd.get("firstName"),
                    lastName: fd.get("lastName"),
                    phone: fd.get("phone"),
                    status: fd.get("status"),
                    rag: fd.get("rag"),
                    rfidCard: fd.get("rfidCard"),
                    requestParq: fd.get("requestParq") === "on",
                  });
                  if (fd.get("planId") && fd.get("planId") !== m.planId) {
                    await db.subscribeMember(m.id, fd.get("planId"), "Cash");
                  }
                  close();
                  toast("Member updated");
                  draw();
                } catch (err) { toast(err.message, "error"); }
              });
              document.getElementById("del-mem-btn")?.addEventListener("click", async () => {
                try {
                  await db.deleteMember(m.id);
                  close();
                  toast("Member deleted", "warn");
                  draw();
                } catch (err) { toast(err.message, "error"); }
              });
              document.getElementById("note-form")?.addEventListener("submit", async (e) => {
                e.preventDefault();
                try {
                  await db.addMemberNote(m.id, `${user.firstName} ${user.lastName}`, new FormData(e.target).get("note"));
                  close();
                  toast("Note added");
                  draw();
                } catch (err) { toast(err.message, "error"); }
              });
            }
          );
        })
      );

      container.querySelectorAll(".quick-checkin").forEach((b) =>
        b.addEventListener("click", async () => {
          try {
            const res = await db.checkInByCode(b.dataset.code, "Member Desk");
            toast(res.allowed ? `Checked in: ${res.record.reason}` : `Denied: ${res.record.reason}`, res.allowed ? "success" : "error");
          } catch (err) { toast(err.message, "error"); }
        })
      );

      container.querySelectorAll(".login-as").forEach((b) =>
        b.addEventListener("click", async () => {
          try {
            await db.loginAs(b.dataset.id);
            toast("Viewing portal as member");
            nav("/member");
          } catch (err) { toast(err.message, "error"); }
        })
      );
    };
    draw();
    return;
  }

  if (section === "checkin") {
    if (!db.hasPermission(user, "checkins:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Gate scanner requires check-in management permissions.</p></div>`;
      return;
    }
    let lastResult = null;
    const draw = () => {
      const fresh = db.getState();
      container.innerHTML = `
        <h1 style="margin-top:0;">GateCloud Access & QR / RFID Scanner</h1>
        <div class="grid grid-2" style="margin-bottom:20px;">
          <div class="card">
            <div class="card-header"><h3>Scan QR Code / RFID / Email</h3></div>
            <form id="scan-form">
              <div class="field"><label>Member Code, RFID (e.g. RF-884102), or Email</label><input class="input" id="scan-code" placeholder="4337697146 or RF-884102" required /></div>
              <div class="field"><label>Door / Gate Controller</label>
                <select id="scan-gate">${fresh.gateClouds.map((g) => `<option>${esc(g.doorName)}</option>`).join("")}<option>Front Desk Scanner</option></select>
              </div>
              <button type="submit" class="btn btn-primary btn-block">Trigger Gate Scan</button>
            </form>
            <div class="row" style="margin-top:12px;">
              <button class="btn btn-sm sample-scan" data-code="4337697146">Active QR (4337697146)</button>
              <button class="btn btn-sm sample-scan" data-code="RF-884102">RFID (RF-884102)</button>
              <button class="btn btn-sm sample-scan" data-code="4112233445">Pending (4112233445)</button>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><h3>Door Controller Response</h3></div>
            ${
              lastResult
                ? `<div style="padding:14px;border-radius:10px;border:1px solid ${lastResult.allowed ? "var(--ok)" : "var(--danger)"};background:${lastResult.allowed ? "rgba(34,197,94,0.1)" : "rgba(239,68,68,0.1)"};">
                    <h2 style="margin:0 0 6px;">${lastResult.allowed ? "ACCESS GRANTED" : "ACCESS DENIED"}</h2>
                    <div>${esc(lastResult.user ? `${lastResult.user.firstName} ${lastResult.user.lastName}` : "Unknown Pass")}</div>
                    <div class="small muted">${esc(lastResult.record.reason)} &bull; ${esc(lastResult.record.gate)} (${esc(lastResult.record.method)})</div>
                  </div>`
                : `<p class="muted">Scan a QR code or RFID card to test real-time turnstile access.</p>`
            }
            <hr style="border-color:var(--border);margin:14px 0;">
            <div class="row space-between" style="margin-bottom:8px;">
              <h4 style="margin:0;">Connected GateCloud Controllers</h4>
              ${db.hasPermission(user, "gatecloud:manage") ? `<button class="btn btn-sm" id="add-gc-btn">+ Door</button>` : ""}
            </div>
            ${fresh.gateClouds.map((g) => `<div class="row space-between small" style="padding:5px 0;border-bottom:1px solid var(--border);">
              <span>#${esc(g.doorNumber)} ${esc(g.doorName)} &bull; <code>${esc(g.webhookToken)}</code></span>
              <span class="row">
                ${db.hasPermission(user, "gatecloud:manage") ? `<button class="btn btn-sm ${g.status === "Online" ? "btn-ok" : "btn-warn"} toggle-gc" data-id="${esc(g.id)}">${esc(g.status)}</button>` : `<span class="badge">${esc(g.status)}</span>`}
                <button class="btn btn-sm test-wh" data-token="${esc(g.webhookToken)}" title="POST /api/gatecloud/webhook">Webhook</button>
                ${db.hasPermission(user, "gatecloud:manage") ? `<button class="btn btn-sm btn-danger del-gc" data-id="${esc(g.id)}">&times;</button>` : ""}
              </span>
            </div>`).join("")}
          </div>
        </div>
        <div class="card table-wrap">
          <div class="card-header"><h3>Access Gate Logs (${fresh.checkins.length})</h3></div>
          <table>
            <thead><tr><th>Time</th><th>Code</th><th>Member</th><th>Gate</th><th>Method</th><th>Result</th><th>Reason</th></tr></thead>
            <tbody>
              ${fresh.checkins
                .slice(0, 20)
                .map((c) => {
                  const m = fresh.users.find((u) => u.id === c.userId);
                  return `<tr><td class="small muted">${esc(fmtDateTime(c.createdAt))}</td><td><code>${esc(c.memberCode)}</code></td><td>${esc(m ? `${m.firstName} ${m.lastName}` : "Unknown")}</td><td>${esc(c.gate)}</td><td>${esc(c.method)}</td><td>${c.allowed ? `<span class="badge badge-ok">Allowed</span>` : `<span class="badge badge-danger">Denied</span>`}</td><td>${esc(c.reason)}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
      document.getElementById("scan-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          lastResult = await db.checkInByCode(document.getElementById("scan-code").value, document.getElementById("scan-gate").value);
          toast(lastResult.allowed ? "Access Granted" : "Access Denied", lastResult.allowed ? "success" : "error");
          draw();
        } catch (err) { toast(err.message, "error"); }
      });
      container.querySelectorAll(".sample-scan").forEach((b) =>
        b.addEventListener("click", async () => {
          try {
            lastResult = await db.checkInByCode(b.dataset.code, "Main Turnstile");
            toast(lastResult.allowed ? "Access Granted" : "Access Denied", lastResult.allowed ? "success" : "error");
            draw();
          } catch (err) { toast(err.message, "error"); }
        })
      );
      container.querySelectorAll(".test-wh").forEach((b) =>
        b.addEventListener("click", async () => {
          const code = document.getElementById("scan-code")?.value.trim() || "4337697146";
          try {
            lastResult = await db.triggerGateWebhook(b.dataset.token, code);
            toast(`Webhook -> ${lastResult.allowed ? "Granted" : "Denied"}`, lastResult.allowed ? "success" : "error");
            draw();
          } catch (err) { toast(err.message, "error"); }
        })
      );
      container.querySelectorAll(".toggle-gc").forEach((b) =>
        b.addEventListener("click", async () => {
          const gc = fresh.gateClouds.find((x) => x.id === b.dataset.id);
          if (!gc) return;
          try {
            await db.upsert("gateClouds", { id: gc.id, status: gc.status === "Online" ? "Offline" : "Online" });
            toast(`Door ${gc.doorName} set ${gc.status === "Online" ? "Offline" : "Online"}`);
            draw();
          } catch (err) { toast(err.message, "error"); }
        })
      );
      container.querySelectorAll(".del-gc").forEach((b) =>
        b.addEventListener("click", async () => {
          try { await db.remove("gateClouds", b.dataset.id); toast("Door removed", "warn"); draw(); } catch (err) { toast(err.message, "error"); }
        })
      );
      document.getElementById("add-gc-btn")?.addEventListener("click", () => {
        openModal(
          "Register GateCloud Door",
          `<form id="gc-form">
            <div class="grid grid-2"><div class="field"><label>Door #</label><input class="input" name="doorNumber" value="03" required /></div><div class="field"><label>Door Name</label><input class="input" name="doorName" required placeholder="Recovery Door" /></div></div>
            <div class="grid grid-2"><div class="field"><label>Controller</label><input class="input" name="controller" value="XTREME-Gate-C1" required /></div><div class="field"><label>Reader</label><select name="readerType"><option>QR + RFID</option><option>RFID</option><option>QR Scanner</option></select></div></div>
            <button type="submit" class="btn btn-primary btn-block">Register Controller</button>
          </form>`,
          ({ close }) => {
            document.getElementById("gc-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                await db.upsert("gateClouds", {
                  doorNumber: fd.get("doorNumber"), doorName: fd.get("doorName"),
                  controller: fd.get("controller"), readerType: fd.get("readerType"), status: "Online",
                });
                close(); toast("GateCloud door added"); draw();
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      });
    };
    draw();
    return;
  }

  if (section === "classes" || section === "templates" || section === "locations" || section === "feedbacks") {
    const coaches = state.users.filter((u) => u.role === "instructor" || u.isInstructor);
    const canSched = db.hasPermission(user, "schedules:manage");
    const canClasses = db.hasPermission(user, "classes:manage");
    const canTpl = db.hasPermission(user, "templates:manage") || canSched;
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Classes, Timetable Templates & Locations</h1>
        <div class="row">
          <button class="btn btn-sm ${section === "classes" ? "btn-primary" : ""}" data-tab="classes">Schedule</button>
          <button class="btn btn-sm ${section === "templates" ? "btn-primary" : ""}" data-tab="templates">Templates</button>
          <button class="btn btn-sm ${section === "locations" ? "btn-primary" : ""}" data-tab="locations">Locations</button>
          <button class="btn btn-sm ${section === "feedbacks" ? "btn-primary" : ""}" data-tab="feedbacks">Feedback (${state.feedbacks.length})</button>
          ${canClasses ? `<button class="btn btn-sm" id="add-class-btn">+ Class Type</button>` : ""}
          ${canSched ? `<button class="btn btn-primary btn-sm" id="new-session-btn">+ Session</button>` : ""}
        </div>
      </div>

      ${
        section === "templates"
          ? `<div class="grid grid-2">
              ${state.templates
                .map(
                  (t) => `
                  <div class="card">
                    <div class="row space-between">
                      <h3 style="margin:0;">${esc(t.name)}</h3>
                      <div class="row">
                        ${canTpl ? `<button class="btn btn-sm btn-primary apply-tpl" data-id="${esc(t.id)}">Apply to Current Week</button>` : ""}
                        ${canTpl ? `<button class="btn btn-sm btn-danger del-tpl" data-id="${esc(t.id)}">&times;</button>` : ""}
                      </div>
                    </div>
                    <p class="small muted">${t.slots.length} weekly class slots</p>
                    ${t.slots
                      .map((sl) => {
                        const cls = state.classes.find((c) => c.id === sl.classId);
                        return `<div class="small" style="padding:5px 0;border-bottom:1px solid var(--border);"><strong>${esc(sl.day)} ${esc(sl.time)}</strong> — ${esc(cls?.name || "")} (${esc(sl.location)})</div>`;
                      })
                      .join("")}
                  </div>`
                )
                .join("")}
            </div>`
          : section === "locations"
          ? `<div class="card">
              <div class="card-header"><h3>Studios & Locations</h3>${canClasses ? `<button class="btn btn-sm btn-primary" id="add-loc-btn">+ Location</button>` : ""}</div>
              <table>
                <thead><tr><th>Location</th><th>Capacity</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>${state.locations.map((l) => `<tr><td><strong>${esc(l.label)}</strong></td><td>${l.capacity}</td><td><span class="badge badge-ok">Active</span></td><td>${canClasses ? `<button class="btn btn-sm btn-danger del-loc" data-id="${esc(l.id)}">Delete</button>` : `<span class="small muted">Read-only</span>`}</td></tr>`).join("")}</tbody>
              </table>
            </div>`
          : section === "feedbacks"
          ? `<div class="card table-wrap">
              <div class="card-header"><h3>Class Feedback Moderation</h3></div>
              <table>
                <thead><tr><th>Class</th><th>Member</th><th>Ratings (C/I/D)</th><th>Avg</th><th>Comment</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  ${state.feedbacks
                    .map((f) => {
                      const ses = state.sessions.find((s) => s.id === f.sessionId);
                      const cls = state.classes.find((c) => c.id === ses?.classId);
                      const mem = state.users.find((u) => u.id === f.userId);
                      return `<tr><td>${esc(cls?.name || "")}</td><td>${esc(mem ? `${mem.firstName} ${mem.lastName}` : "")}</td><td>${f.classRating}/${f.instructorRating}/${f.difficultyRating}</td><td><span class="badge badge-accent">${f.rating}</span></td><td>${esc(f.comment)}</td><td>${f.approved ? `<span class="badge badge-ok">Approved</span>` : `<span class="badge badge-warn">Hidden</span>`}</td><td class="row">${canSched || canClasses ? `<button class="btn btn-sm toggle-fb" data-id="${esc(f.id)}">${f.approved ? "Hide" : "Approve"}</button><button class="btn btn-sm btn-danger del-fb" data-id="${esc(f.id)}">Delete</button>` : `<span class="small muted">View only</span>`}</td></tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
          : `<div class="card table-wrap">
              <div class="card-header"><h3>Weekly Class Sessions (${state.sessions.length})</h3></div>
              <table>
                <thead><tr><th>Class</th><th>Coach</th><th>Location</th><th>Start</th><th>Booked / Standby</th><th>Sign-Off</th><th>Actions</th></tr></thead>
                <tbody>
                  ${state.sessions
                    .slice()
                    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt))
                    .map((s) => {
                      const cls = state.classes.find((c) => c.id === s.classId);
                      const coach = state.users.find((u) => u.id === s.instructorId);
                      const cnt = state.bookings.filter((b) => b.sessionId === s.id && b.status === "booked").length;
                      const stby = state.bookings.filter((b) => b.sessionId === s.id && b.status === "standby").length;
                      return `<tr><td><strong>${esc(cls?.name || "")}</strong></td><td>${esc(coach ? `${coach.firstName} ${coach.lastName}` : "")}</td><td>${esc(s.location)}</td><td>${esc(fmtDateTime(s.startAt))}</td><td>${cnt}/${s.capacity} ${stby ? `<span class="badge badge-warn">+${stby} standby</span>` : ""}</td><td>${s.signedOff ? `<span class="badge badge-ok">Signed</span>` : `<span class="badge">Open</span>`}</td><td class="row"><button class="btn btn-sm print-roster" data-id="${esc(s.id)}">Print Roster</button>${canSched ? `<button class="btn btn-sm btn-danger del-ses" data-id="${esc(s.id)}">Delete</button>` : ""}</td></tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>
            <div class="card table-wrap" style="margin-top:16px;">
              <div class="card-header"><h3>Class Catalog (${state.classes.length})</h3></div>
              <table>
                <thead><tr><th>Name</th><th>Category</th><th>Duration</th><th>Capacity</th><th>Action</th></tr></thead>
                <tbody>${state.classes.map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(c.category)}</td><td>${c.durationMin}m</td><td>${c.capacity}</td><td>${canClasses ? `<button class="btn btn-sm btn-danger del-cls" data-id="${esc(c.id)}">Delete</button>` : `<span class="small muted">Read-only</span>`}</td></tr>`).join("")}</tbody>
              </table>
            </div>`
      }
    `;

    container.querySelectorAll("[data-tab]").forEach((b) =>
      b.addEventListener("click", () => nav(`/admin/${b.dataset.tab}`))
    );
    container.querySelectorAll(".apply-tpl").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const cnt = await db.applyTemplateToWeek(b.dataset.id);
          toast(`Applied template: ${cnt} new session(s) added to this week`);
          nav("/admin/classes");
        } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-tpl").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("templates", b.dataset.id); toast("Template removed", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-loc").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("locations", b.dataset.id); toast("Location deleted", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-ses").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("sessions", b.dataset.id); toast("Session cancelled", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-cls").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("classes", b.dataset.id); toast("Class removed", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".toggle-fb").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await db.toggleFeedback(b.dataset.id);
          toast("Feedback status updated");
          renderAdmin(container, user, section, nav);
        } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-fb").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.deleteFeedback(b.dataset.id); toast("Feedback deleted", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".print-roster").forEach((b) =>
      b.addEventListener("click", () => {
        const ses = state.sessions.find((s) => s.id === b.dataset.id);
        const cls = state.classes.find((c) => c.id === ses?.classId);
        const bks = state.bookings.filter((bk) => bk.sessionId === ses.id && bk.status !== "cancelled");
        printHtml(
          `Class Roster: ${cls?.name || "Class"} (${fmtDateTime(ses?.startAt)})`,
          `<table><tr><th>Member</th><th>Spot/Addon</th><th>Status</th><th>Attendance</th></tr>
          ${bks.map((bk) => {
            const m = state.users.find((u) => u.id === bk.userId);
            return `<tr><td>${esc(m ? `${m.firstName} ${m.lastName}` : "")}</td><td>${esc(bk.addon || "—")}</td><td>${esc(bk.status)}</td><td>${bk.attended === true ? "Attended" : bk.attended === false ? "No-Show" : "Pending"}</td></tr>`;
          }).join("")}</table>`
        );
      })
    );
    document.getElementById("add-class-btn")?.addEventListener("click", () => {
      openModal(
        "Create Class Type",
        `<form id="cls-form">
          <div class="field"><label>Class Name</label><input class="input" name="name" required /></div>
          <div class="grid grid-2"><div class="field"><label>Category</label><input class="input" name="category" value="Conditioning" required /></div><div class="field"><label>Duration (min)</label><input class="input" type="number" name="durationMin" value="45" required /></div></div>
          <div class="field"><label>Default Capacity</label><input class="input" type="number" name="capacity" value="20" required /></div>
          <div class="field"><label>Description</label><input class="input" name="description" /></div>
          <button type="submit" class="btn btn-primary btn-block">Create Class</button>
        </form>`,
        ({ close }) => {
          document.getElementById("cls-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("classes", {
                name: fd.get("name"), category: fd.get("category"), durationMin: Number(fd.get("durationMin")),
                capacity: Number(fd.get("capacity")), description: fd.get("description"), addons: [], active: true,
              });
              close(); toast("Class type created"); renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    document.getElementById("add-loc-btn")?.addEventListener("click", () => {
      openModal(
        "Add Location",
        `<form id="loc-form"><div class="field"><label>Studio Name</label><input class="input" name="label" required /></div><div class="field"><label>Capacity</label><input class="input" type="number" name="capacity" value="20" required /></div><button type="submit" class="btn btn-primary btn-block">Save</button></form>`,
        ({ close }) => {
          document.getElementById("loc-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("locations", { label: fd.get("label"), capacity: Number(fd.get("capacity")), active: true });
              close();
              toast("Location added");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    document.getElementById("new-session-btn")?.addEventListener("click", () => {
      openModal(
        "Schedule New Session",
        `<form id="ses-form">
          <div class="field"><label>Class Type</label><select name="classId">${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div>
          <div class="field"><label>Instructor</label><select name="instructorId">${coaches.map((c) => `<option value="${esc(c.id)}">${esc(c.firstName)} ${esc(c.lastName)}</option>`).join("")}</select></div>
          <div class="field"><label>Location</label><select name="location">${state.locations.map((l) => `<option>${esc(l.label)}</option>`).join("")}</select></div>
          <div class="field"><label>Date & Time</label><input class="input" type="datetime-local" name="startAt" value="${new Date(Date.now() + 864e5).toISOString().slice(0, 16)}" required /></div>
          <div class="field"><label>Capacity</label><input class="input" type="number" name="capacity" value="18" min="1" required /></div>
          <button type="submit" class="btn btn-primary btn-block">Create Session</button>
        </form>`,
        ({ close }) => {
          document.getElementById("ses-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("sessions", {
                classId: fd.get("classId"),
                instructorId: fd.get("instructorId"),
                location: fd.get("location"),
                startAt: new Date(fd.get("startAt")).toISOString(),
                capacity: Number(fd.get("capacity")),
                signedOff: false,
              });
              close();
              toast("Class session scheduled");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    return;
  }

  if (section === "instructors") {
    if (!db.hasPermission(user, "instructors:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Instructor payroll & compliance requires instructor management permissions.</p></div>`;
      return;
    }
    const coaches = state.users.filter((u) => u.role === "instructor" || u.isInstructor);
    container.innerHTML = `
      <h1 style="margin-top:0;">Instructors & Coaching Payroll</h1>
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Instructor</th><th>Specialty</th><th>Sessions</th><th>Signed Off</th><th>Compliance</th><th>Est. Class Pay</th><th>Action</th></tr></thead>
          <tbody>
            ${coaches
              .map((c) => {
                const ses = state.sessions.filter((s) => s.instructorId === c.id);
                const signed = ses.filter((s) => s.signedOff);
                const estPay = ses.reduce((sum, s) => sum + Number(c.classRates?.[s.classId] || 40), 0);
                return `<tr><td><strong>${esc(c.firstName)} ${esc(c.lastName)}</strong><div class="small muted">${esc(c.email)}</div></td><td>${esc(c.specialty || "General")}</td><td>${ses.length}</td><td>${signed.length}</td><td><span class="badge ${c.insuranceValid && c.qualificationValid ? "badge-ok" : "badge-warn"}">${c.insuranceValid ? "Insured" : "Missing"} / ${c.qualificationValid ? "Qualified" : "Pending"}</span></td><td><strong>${money(estPay, sym)}</strong></td><td><button class="btn btn-sm edit-coach" data-id="${esc(c.id)}">Edit</button></td></tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
    container.querySelectorAll(".edit-coach").forEach((b) =>
      b.addEventListener("click", () => {
        const c = coaches.find((x) => x.id === b.dataset.id);
        if (!c) return;
        openModal(
          `Edit Coach: ${c.firstName} ${c.lastName}`,
          `<form id="coach-form">
            <div class="field"><label>Specialty</label><input class="input" name="specialty" value="${esc(c.specialty || "")}" /></div>
            <div class="field"><label>Hours / Week</label><input class="input" type="number" name="hoursPerWeek" value="${c.hoursPerWeek || 20}" /></div>
            <div class="row" style="margin-bottom:12px;">
              <label class="row small"><input type="checkbox" name="insuranceValid" ${c.insuranceValid ? "checked" : ""} /> Insurance Valid</label>
              <label class="row small"><input type="checkbox" name="qualificationValid" ${c.qualificationValid ? "checked" : ""} /> Qualification Valid</label>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Save Coach Profile</button>
          </form>`,
          ({ close }) => {
            document.getElementById("coach-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                await db.updateInstructor(c.id, {
                  specialty: fd.get("specialty"), hoursPerWeek: Number(fd.get("hoursPerWeek")),
                  insuranceValid: fd.get("insuranceValid") === "on", qualificationValid: fd.get("qualificationValid") === "on",
                });
                close(); toast("Coach updated"); renderAdmin(container, user, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    return;
  }

  if (section === "enquiries" || section === "tasks" || section === "announcements") {
    if (!db.hasPermission(user, "enquiries:manage") && !db.hasPermission(user, "tasks:manage") && !db.hasPermission(user, "announcements:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Support & tasks require enquiry/task permissions.</p></div>`;
      return;
    }
    const canEnq = db.hasPermission(user, "enquiries:manage");
    const canTsk = db.hasPermission(user, "tasks:manage");
    container.innerHTML = `
      <h1 style="margin-top:0;">Enquiries, Tasks & Announcements</h1>
      <div class="grid grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div class="card-header"><h3>Support Enquiries (${state.enquiries.length})</h3></div>
          ${canEnq ? state.enquiries
            .map(
              (e) => `
              <div style="padding:12px 0;border-bottom:1px solid var(--border);">
                <div class="row space-between"><strong>${esc(e.subject)}</strong><span class="badge">${esc(e.status)}</span></div>
                <div class="small muted">${esc(e.senderName)} (${esc(e.senderEmail)})</div>
                ${e.messages.map((m) => `<p class="small" style="margin:6px 0;"><strong>${esc(m.author)}:</strong> ${esc(m.text)}</p>`).join("")}
                <button class="btn btn-sm reply-enq" data-id="${esc(e.id)}">Reply / Resolve</button>
              </div>`
            )
            .join("") : `<p class="small muted">Enquiry handling restricted.</p>`}
        </div>
        <div class="card">
          <div class="card-header"><h3>Club Tasks (${state.tasks.length})</h3>${canTsk ? `<button class="btn btn-sm btn-primary" id="add-task-btn">+ Task</button>` : ""}</div>
          ${state.tasks
            .map(
              (t) => `
              <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
                <div><strong>${esc(t.title)}</strong><div class="small muted">${esc(t.priority)} &bull; ${esc(t.status)}</div></div>
                <div class="row">
                  <button class="btn btn-sm toggle-tsk" data-id="${esc(t.id)}">${t.status === "Done" ? "Reopen" : "Complete"}</button>
                  <button class="btn btn-sm btn-danger del-tsk" data-id="${esc(t.id)}">&times;</button>
                </div>
              </div>`
            )
            .join("")}
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Club Announcements</h3>${db.hasPermission(user, "announcements:manage") ? `<button class="btn btn-sm btn-primary" id="add-ann-btn">+ Post</button>` : ""}</div>
        ${state.announcements.map((a) => `<div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);"><div><strong>${esc(a.title)}</strong><p class="small muted" style="margin:4px 0 0;">${esc(a.body)}</p></div>${db.hasPermission(user, "announcements:manage") ? `<button class="btn btn-sm btn-danger del-ann" data-id="${esc(a.id)}">&times;</button>` : ""}</div>`).join("")}
      </div>
    `;
    container.querySelectorAll(".reply-enq").forEach((b) =>
      b.addEventListener("click", () => {
        openModal(
          "Reply to Enquiry",
          `<form id="rep-form"><div class="field"><label>Reply</label><textarea class="input" name="text" rows="3" required></textarea></div><div class="field"><label>Status</label><select name="status"><option>Open</option><option>Resolved</option></select></div><button type="submit" class="btn btn-primary btn-block">Send Reply</button></form>`,
          ({ close }) => {
            document.getElementById("rep-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                await db.replyEnquiry(b.dataset.id, `${user.firstName} ${user.lastName}`, user.role, fd.get("text"), fd.get("status"));
                close();
                toast("Reply sent");
                renderAdmin(container, user, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    document.getElementById("add-task-btn")?.addEventListener("click", () => {
      openModal(
        "New Task",
        `<form id="tsk-form"><div class="field"><label>Title</label><input class="input" name="title" required /></div><div class="field"><label>Priority</label><select name="priority"><option>Low</option><option selected>Medium</option><option>High</option></select></div><button type="submit" class="btn btn-primary btn-block">Create Task</button></form>`,
        ({ close }) => {
          document.getElementById("tsk-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("tasks", { title: fd.get("title"), priority: fd.get("priority"), status: "Open", assigneeId: user.id });
              close();
              toast("Task added");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    document.getElementById("add-ann-btn")?.addEventListener("click", () => {
      openModal(
        "New Announcement",
        `<form id="ann-form"><div class="field"><label>Title</label><input class="input" name="title" required /></div><div class="field"><label>Message</label><textarea class="input" name="body" rows="3" required></textarea></div><button type="submit" class="btn btn-primary btn-block">Publish</button></form>`,
        ({ close }) => {
          document.getElementById("ann-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("announcements", { title: fd.get("title"), body: fd.get("body"), active: true });
              close();
              toast("Announcement published");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    container.querySelectorAll(".toggle-tsk").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const cur = state.tasks.find((t) => t.id === b.dataset.id);
          await db.upsert("tasks", { id: cur.id, status: cur.status === "Done" ? "Open" : "Done" });
          toast("Task updated");
          renderAdmin(container, user, section, nav);
        } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-tsk").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("tasks", b.dataset.id); toast("Task deleted", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-ann").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("announcements", b.dataset.id); toast("Announcement deleted", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    return;
  }

  if (section === "staff") {
    if (!db.hasPermission(user, "staff:manage")) {
      container.innerHTML = `<div class="card"><h2>Restricted</h2><p class="muted">Staff & RBAC management requires admin permissions.</p></div>`;
      return;
    }
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Staff & RBAC Permission Groups</h1>
        <div class="row">
          <button class="btn" id="add-group-btn">+ New RBAC Group</button>
          <button class="btn btn-primary" id="add-staff-btn">+ Add Staff / Coach</button>
        </div>
      </div>
      <div class="card table-wrap" style="margin-bottom:20px;">
        <div class="card-header"><h3>Staff Directory (${staff.length})</h3></div>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Group</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${staff
              .map((s) => {
                const grp = state.groups.find((g) => g.id === s.groupId);
                return `<tr><td><strong>${esc(s.firstName)} ${esc(s.lastName)}</strong></td><td>${esc(s.email)}</td><td><span class="badge badge-accent">${esc(ROLE_META[s.role]?.label || s.role)}</span></td><td>${esc(grp?.name || "—")}</td><td><span class="badge ${s.status === "Active" ? "badge-ok" : "badge-warn"}">${esc(s.status)}</span></td><td class="row"><button class="btn btn-sm edit-staff" data-id="${esc(s.id)}">Edit</button>${!s.isSuperAdmin && s.id !== user.id ? `<button class="btn btn-sm btn-danger del-staff" data-id="${esc(s.id)}">Remove</button>` : `<span class="muted small">Protected</span>`}</td></tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
      <div class="grid grid-2">
        ${state.groups
          .map(
            (g) => `
            <div class="card">
              <div class="row space-between"><h3 style="margin:0;">Group: ${esc(g.name)}</h3><div class="row"><span class="badge">${g.permissions.includes("*") ? "All Permissions" : `${g.permissions.length} scopes`}</span>${g.id !== "grp_admin" ? `<button class="btn btn-sm btn-danger del-grp" data-id="${esc(g.id)}">&times;</button>` : ""}</div></div>
              <p class="small muted">${esc(g.description)}</p>
              <div class="small muted">${esc(g.permissions.join(", "))}</div>
            </div>`
          )
          .join("")}
      </div>
    `;
    container.querySelectorAll(".edit-staff").forEach((b) =>
      b.addEventListener("click", () => {
        const s = staff.find((x) => x.id === b.dataset.id);
        if (!s) return;
        openModal(
          `Edit Staff: ${s.firstName} ${s.lastName}`,
          `<form id="edit-staff-form">
            <div class="grid grid-2">
              <div class="field"><label>Role</label><select name="role"><option value="staff" ${s.role === "staff" ? "selected" : ""}>Sales & Front Desk</option><option value="pos" ${s.role === "pos" ? "selected" : ""}>POS Cashier</option><option value="instructor" ${s.role === "instructor" ? "selected" : ""}>Instructor / Coach</option><option value="admin" ${s.role === "admin" ? "selected" : ""}>Super Admin</option></select></div>
              <div class="field"><label>RBAC Group</label><select name="groupId">${state.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === s.groupId ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select></div>
            </div>
            <div class="field"><label>Status</label><select name="status"><option ${s.status === "Active" ? "selected" : ""}>Active</option><option ${s.status === "Inactive" ? "selected" : ""}>Inactive</option></select></div>
            <button type="submit" class="btn btn-primary btn-block">Save Staff</button>
          </form>`,
          ({ close }) => {
            document.getElementById("edit-staff-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const role = fd.get("role");
              try {
                await db.upsertStaff({ id: s.id, role, groupId: fd.get("groupId"), status: fd.get("status"), isSuperAdmin: role === "admin", isInstructor: role === "instructor" });
                close(); toast("Staff updated"); renderAdmin(container, user, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    container.querySelectorAll(".del-staff").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.deleteStaff(b.dataset.id); toast("Staff account removed", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".del-grp").forEach((b) =>
      b.addEventListener("click", async () => {
        try { await db.remove("groups", b.dataset.id); toast("Group removed", "warn"); renderAdmin(container, user, section, nav); } catch (err) { toast(err.message, "error"); }
      })
    );
    document.getElementById("add-group-btn")?.addEventListener("click", () => {
      openModal(
        "Create Permission Group",
        `<form id="grp-form">
          <div class="field"><label>Group Name</label><input class="input" name="name" required /></div>
          <div class="field"><label>Description</label><input class="input" name="description" /></div>
          <div class="field"><label>Permissions</label>
            <div class="grid grid-2" style="max-height:180px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:8px;">
              ${ALL_PERMISSIONS.map((p) => `<label class="row small"><input type="checkbox" name="perms" value="${esc(p)}" /> ${esc(p)}</label>`).join("")}
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Create Group</button>
        </form>`,
        ({ close }) => {
          document.getElementById("grp-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await db.upsert("groups", {
                name: fd.get("name"),
                description: fd.get("description"),
                permissions: fd.getAll("perms"),
              });
              close();
              toast("RBAC group created");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    document.getElementById("add-staff-btn")?.addEventListener("click", () => {
      openModal(
        "Create Staff Account",
        `<form id="staff-form">
          <div class="grid grid-2">
            <div class="field"><label>First Name</label><input class="input" name="firstName" required /></div>
            <div class="field"><label>Last Name</label><input class="input" name="lastName" required /></div>
          </div>
          <div class="field"><label>Email</label><input class="input" type="email" name="email" required /></div>
          <div class="grid grid-2">
            <div class="field"><label>Portal Role</label><select name="role"><option value="staff">Sales & Front Desk</option><option value="pos">POS Cashier</option><option value="instructor">Instructor / Coach</option><option value="admin">Super Admin</option></select></div>
            <div class="field"><label>RBAC Group</label><select name="groupId">${state.groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select></div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Create Account (Pass: xtreme123)</button>
        </form>`,
        ({ close }) => {
          document.getElementById("staff-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const role = fd.get("role");
            try {
              await db.upsertStaff({
                role,
                groupId: fd.get("groupId"),
                isSuperAdmin: role === "admin",
                isInstructor: role === "instructor",
                firstName: fd.get("firstName"),
                lastName: fd.get("lastName"),
                email: fd.get("email"),
                passcode: "xtreme123",
                status: "Active",
              });
              close();
              toast("Staff account created");
              renderAdmin(container, user, section, nav);
            } catch (err) { toast(err.message, "error"); }
          });
        }
      );
    });
    return;
  }

  // Default: Admin / Staff Dashboard
  const activeSubs = members.filter((m) => m.subStatus === "active").length;
  const paidOrders = state.orders.filter((o) => o.status === "Paid");
  const totalRev = paidOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const retentionPct = members.length ? Math.round((activeSubs / members.length) * 100) : 0;
  const classChart = state.classes.map((c) => {
    const sesIds = state.sessions.filter((s) => s.classId === c.id).map((s) => s.id);
    const count = state.bookings.filter((b) => sesIds.includes(b.sessionId) && b.status === "booked").length;
    return { label: c.name.split(" ")[0], value: count };
  });

  container.innerHTML = `
    <div class="row space-between" style="margin-bottom:16px;">
      <div>
        <h1 style="margin:0;">${esc(ROLE_META[user.role]?.label)} Dashboard</h1>
        <p class="muted small" style="margin:4px 0 0;">Signed in as ${esc(user.firstName)} ${esc(user.lastName)} (${esc(user.email)})</p>
      </div>
      <div class="row">
        <button class="btn" id="dash-checkin">Gate Scanner</button>
        ${db.hasPermission(user, "pos:operate") ? `<button class="btn btn-primary" id="dash-pos">Launch POS</button>` : ""}
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:20px;">
      <div class="kpi"><div class="kpi-label">Active Members</div><div class="kpi-value">${activeSubs}</div><div class="kpi-sub">${retentionPct}% active retention</div></div>
      <div class="kpi"><div class="kpi-label">Total Revenue</div><div class="kpi-value">${money(totalRev, sym)}</div><div class="kpi-sub">${paidOrders.length} paid orders</div></div>
      <div class="kpi"><div class="kpi-label">Gate Check-Ins</div><div class="kpi-value">${state.checkins.filter((c) => c.allowed).length}</div><div class="kpi-sub">${state.checkins.filter((c) => !c.allowed).length} denied</div></div>
      <div class="kpi"><div class="kpi-label">Open Enquiries</div><div class="kpi-value">${state.enquiries.filter((e) => e.status === "Open").length}</div><div class="kpi-sub">${state.tasks.filter((t) => t.status !== "Done").length} pending tasks</div></div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h3>Bookings by Class</h3></div>
        ${renderBarChartSvg(classChart)}
      </div>
      <div class="card">
        <div class="card-header"><h3>Recent Gate Activity</h3></div>
        ${state.checkins
          .slice(0, 5)
          .map((c) => {
            const m = state.users.find((u) => u.id === c.userId);
            return `
              <div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);">
                <div><strong>${esc(m ? `${m.firstName} ${m.lastName}` : c.memberCode)}</strong><div class="small muted">${esc(c.gate)} &bull; ${esc(fmtDateTime(c.createdAt))}</div></div>
                <span class="badge ${c.allowed ? "badge-ok" : "badge-danger"}">${c.allowed ? "Allowed" : "Denied"}</span>
              </div>`;
          })
          .join("")}
      </div>
    </div>
  `;
  document.getElementById("dash-checkin")?.addEventListener("click", () => nav("/admin/checkin"));
  document.getElementById("dash-pos")?.addEventListener("click", () => nav("/pos"));
}
