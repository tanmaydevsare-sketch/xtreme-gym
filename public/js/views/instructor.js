import { db } from "../store.js";
import { esc, money, fmtDateTime, toast, openModal } from "../utils.js";

export function renderInstructor(container, user, section) {
  const state = db.getState();
  const sym = state.settings.currencySymbol;
  const mySessions = state.sessions
    .filter((s) => s.instructorId === user.id)
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  const upcoming = mySessions.filter((s) => new Date(s.startAt) >= new Date());
  const mySessionIds = new Set(mySessions.map((s) => s.id));
  const myFeedbacks = state.feedbacks.filter((f) => mySessionIds.has(f.sessionId));

  if (section === "coach-feedback") {
    container.innerHTML = `
      <h1 style="margin-top:0;">Class Feedback</h1>
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Session</th><th>Member</th><th>Class / Coach / Diff</th><th>Avg</th><th>Comment</th><th>Date</th></tr></thead>
          <tbody>
            ${
              myFeedbacks.length === 0
                ? `<tr><td colspan="6" class="muted">No member reviews yet.</td></tr>`
                : myFeedbacks
                    .map((f) => {
                      const ses = state.sessions.find((s) => s.id === f.sessionId);
                      const cls = state.classes.find((c) => c.id === ses?.classId);
                      const mem = state.users.find((u) => u.id === f.userId);
                      return `<tr>
                        <td><strong>${esc(cls?.name || "Class")}</strong></td>
                        <td>${esc(mem ? `${mem.firstName} ${mem.lastName}` : "Member")}</td>
                        <td>${f.classRating || f.rating} / ${f.instructorRating || f.rating} / ${f.difficultyRating || f.rating}</td>
                        <td><span class="badge badge-accent">${f.rating} / 5</span></td>
                        <td>${esc(f.comment)}</td>
                        <td class="small muted">${esc(fmtDateTime(f.createdAt))}</td>
                      </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  if (section === "coach-tasks") {
    const tasks = state.tasks;
    container.innerHTML = `
      <h1 style="margin-top:0;">Club Tasks & Notices</h1>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>Tasks</h3></div>
          ${tasks
            .map(
              (t) => `
              <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
                <div>
                  <strong>${esc(t.title)}</strong>
                  <div class="small muted">Priority: ${esc(t.priority)} &bull; Status: ${esc(t.status)}</div>
                </div>
                <button class="btn btn-sm toggle-task" data-id="${esc(t.id)}">${t.status === "Done" ? "Reopen" : "Complete"}</button>
              </div>`
            )
            .join("")}
        </div>
        <div class="card">
          <div class="card-header"><h3>Announcements</h3></div>
          ${state.announcements
            .map(
              (a) => `
              <div style="padding:10px 0;border-bottom:1px solid var(--border);">
                <strong>${esc(a.title)}</strong>
                <p class="small muted" style="margin:4px 0 0;">${esc(a.body)}</p>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;
    container.querySelectorAll(".toggle-task").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const cur = state.tasks.find((x) => x.id === b.dataset.id);
          await db.upsert("tasks", { id: cur.id, status: cur.status === "Done" ? "Open" : "Done" });
          toast("Task updated");
          renderInstructor(container, db.currentUser() || user, section);
        } catch (err) {
          toast(err.message, "error");
        }
      })
    );
    return;
  }

  const avgRating = myFeedbacks.length
    ? (myFeedbacks.reduce((s, f) => s + Number(f.rating || 0), 0) / myFeedbacks.length).toFixed(1)
    : "—";
  const totalEstPay = mySessions
    .filter((s) => s.signedOff)
    .reduce((sum, s) => sum + Number(user.classRates?.[s.classId] || 40), 0);

  container.innerHTML = `
    <div class="row space-between" style="margin-bottom:16px;">
      <div>
        <h1 style="margin:0;">Coach Portal — ${esc(user.firstName)} ${esc(user.lastName)}</h1>
        <p class="muted small" style="margin:4px 0 0;">Specialty: ${esc(user.specialty || "General Fitness")} &bull; ${user.hoursPerWeek || 20} hrs/wk</p>
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:20px;">
      <div class="kpi"><div class="kpi-label">Assigned Sessions</div><div class="kpi-value">${mySessions.length}</div></div>
      <div class="kpi"><div class="kpi-label">Upcoming</div><div class="kpi-value">${upcoming.length}</div></div>
      <div class="kpi"><div class="kpi-label">Signed-Off Pay</div><div class="kpi-value">${money(totalEstPay, sym)}</div><div class="kpi-sub">${mySessions.filter((s) => s.signedOff).length} classes signed</div></div>
      <div class="kpi"><div class="kpi-label">Avg Rating</div><div class="kpi-value">${avgRating}</div></div>
    </div>

    <div class="card table-wrap">
      <div class="card-header">
        <h2>My Class Schedule & Attendance</h2>
        <span class="muted small">Open Roster to mark attendance, check standby spots, and sign off</span>
      </div>
      <table>
        <thead><tr><th>Class</th><th>Location</th><th>Start Time</th><th>Rate</th><th>Bookings</th><th>Sign-Off</th><th>Actions</th></tr></thead>
        <tbody>
          ${mySessions
            .map((s) => {
              const cls = state.classes.find((c) => c.id === s.classId);
              const bks = state.bookings.filter((b) => b.sessionId === s.id && b.status !== "cancelled");
              const rate = user.classRates?.[s.classId] || 40;
              return `
                <tr>
                  <td><strong>${esc(cls?.name || "Class")}</strong></td>
                  <td>${esc(s.location)}</td>
                  <td>${esc(fmtDateTime(s.startAt))}</td>
                  <td>${money(rate, sym)}</td>
                  <td>${bks.length} / ${s.capacity}</td>
                  <td>${s.signedOff ? `<span class="badge badge-ok">Signed Off</span>` : `<span class="badge badge-warn">Open</span>`}</td>
                  <td class="row">
                    <button class="btn btn-sm btn-primary view-roster" data-id="${esc(s.id)}">Roster (${bks.length})</button>
                    <button class="btn btn-sm toggle-signoff" data-id="${esc(s.id)}">${s.signedOff ? "Reopen" : "Sign Off"}</button>
                  </td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  container.querySelectorAll(".toggle-signoff").forEach((btn) =>
    btn.addEventListener("click", async () => {
      try {
        await db.signOffSession(btn.dataset.id);
        toast("Session sign-off updated");
        renderInstructor(container, db.currentUser() || user, section);
      } catch (err) {
        toast(err.message, "error");
      }
    })
  );

  container.querySelectorAll(".view-roster").forEach((btn) =>
    btn.addEventListener("click", () => {
      const sesId = btn.dataset.id;
      const openRoster = () => {
        const fresh = db.getState();
        const ses = fresh.sessions.find((s) => s.id === sesId);
        const cls = fresh.classes.find((c) => c.id === ses?.classId);
        const bks = fresh.bookings.filter((b) => b.sessionId === sesId && b.status !== "cancelled");
        const rows = bks.length
          ? bks
              .map((b) => {
                const mem = fresh.users.find((u) => u.id === b.userId);
                return `
                  <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
                    <div>
                      <strong>${esc(mem ? `${mem.firstName} ${mem.lastName}` : "Member")}</strong>
                      <div class="small muted">${esc(mem?.memberCode || "")} &bull; ${esc(b.status)} ${b.addon ? `&bull; ${esc(b.addon)}` : ""}</div>
                    </div>
                    <div class="row">
                      <button class="btn btn-sm ${b.attended === true ? "btn-ok" : ""} mark-att" data-bid="${esc(b.id)}" data-val="1">Attended</button>
                      <button class="btn btn-sm ${b.attended === false ? "btn-danger" : ""} mark-att" data-bid="${esc(b.id)}" data-val="0">No-Show</button>
                    </div>
                  </div>`;
              })
              .join("")
          : `<p class="muted">No members booked in this session yet.</p>`;

        openModal(`Roster: ${cls?.name || "Class"}`, rows, ({ root }) => {
          root.querySelectorAll(".mark-att").forEach((ab) =>
            ab.addEventListener("click", async () => {
              try {
                await db.markAttendance(ab.dataset.bid, ab.dataset.val === "1");
                toast("Attendance saved");
                openRoster();
                renderInstructor(container, db.currentUser() || user, section);
              } catch (err) {
                toast(err.message, "error");
              }
            })
          );
        });
      };
      openRoster();
    })
  );
}
