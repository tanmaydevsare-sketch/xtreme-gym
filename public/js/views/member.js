import { db } from "../store.js";
import { esc, money, fmtDate, fmtDateTime, toast, openModal, renderPassMatrixSvg, printHtml } from "../utils.js";

export function renderMember(container, user, section, nav) {
  const state = db.getState();
  const sym = state.settings.currencySymbol;
  const freshUser = state.users.find((u) => u.id === user.id) || user;
  const plan = state.plans.find((p) => p.id === freshUser.planId);
  const myBookings = state.bookings.filter((b) => b.userId === freshUser.id && b.status !== "cancelled");
  const myPasses = state.guestPasses.filter((g) => g.userId === freshUser.id);
  const myCheckins = state.checkins.filter((c) => c.userId === freshUser.id);
  const myOrders = state.orders.filter((o) => o.userId === freshUser.id);
  const myEnquiries = state.enquiries.filter((e) => e.userId === freshUser.id);
  const myBadgeIds = new Set(state.userBadges.filter((ub) => ub.userId === freshUser.id).map((ub) => ub.badgeId));

  const classesRemain = !plan ? 0 : plan.classCredits < 0 ? "Unlimited" : Math.max(0, plan.classCredits - (freshUser.classesUsed || 0));
  const passesRemain = !plan ? 0 : Math.max(0, plan.guestPasses - (freshUser.guestPassesUsed || 0));

  const openParqModal = () => {
    const q = state.questionnaires.find((x) => x.isDefault) || state.questionnaires[0];
    if (!q) return toast("No active questionnaire configured", "warn");
    openModal(
      q.name,
      `<form id="parq-form">
        ${q.questions
          .map((item) =>
            item.type === "yesno"
              ? `<div class="field"><label>${esc(item.label)}</label><select name="${esc(item.id)}"><option>No</option><option>Yes</option></select></div>`
              : `<div class="field"><label>${esc(item.label)}</label><input class="input" name="${esc(item.id)}" required /></div>`
          )
          .join("")}
        <button type="submit" class="btn btn-primary btn-block">Submit Health Declaration</button>
      </form>`,
      ({ close }) => {
        document.getElementById("parq-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const answers = {};
          q.questions.forEach((item) => { answers[item.id] = fd.get(item.id); });
          try {
            await db.submitParq(freshUser.id, q.id, answers);
            close();
            toast("PAR-Q health declaration completed!");
            renderMember(container, db.currentUser() || freshUser, section, nav);
          } catch (err) { toast(err.message, "error"); }
        });
      }
    );
  };

  if (section === "bookable") {
    const upcoming = state.sessions
      .filter((s) => new Date(s.startAt) > new Date())
      .sort((a, b) => new Date(a.startAt) - new Date(b.startAt));

    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <div>
          <h1 style="margin:0;">Book a Class</h1>
          <p class="muted small" style="margin:4px 0 0;">Remaining class credits: <strong>${esc(classesRemain)}</strong></p>
        </div>
        ${freshUser.subStatus !== "active" ? `<button class="btn btn-primary" id="go-sub">Activate Membership First</button>` : ""}
      </div>
      <div class="grid grid-3">
        ${upcoming
          .map((s) => {
            const cls = state.classes.find((c) => c.id === s.classId);
            const coach = state.users.find((u) => u.id === s.instructorId);
            const bookedCount = state.bookings.filter((b) => b.sessionId === s.id && b.status === "booked").length;
            const myBk = myBookings.find((b) => b.sessionId === s.id);
            const openSpots = Math.max(0, s.capacity - bookedCount);
            return `
              <div class="card">
                <div class="row space-between">
                  <span class="badge badge-accent">${esc(cls?.category || "Class")}</span>
                  <span class="badge ${openSpots > 0 ? "badge-ok" : "badge-warn"}">${openSpots} spots left</span>
                </div>
                <h3 style="margin:10px 0 4px;">${esc(cls?.name || "Class")}</h3>
                <p class="small muted" style="margin:0 0 10px;">${esc(cls?.description || "")}</p>
                <div class="small" style="margin-bottom:12px;">
                  <div>Coach: <strong>${esc(coach ? `${coach.firstName} ${coach.lastName}` : "Staff")}</strong></div>
                  <div>When: <strong>${esc(fmtDateTime(s.startAt))}</strong> (${cls?.durationMin || 45}m)</div>
                  <div>Where: ${esc(s.location)}</div>
                </div>
                ${
                  myBk
                    ? `<button class="btn btn-danger btn-block cancel-bk" data-bid="${esc(myBk.id)}">Cancel (${esc(myBk.status)}${myBk.addon ? ` &bull; ${esc(myBk.addon)}` : ""})</button>`
                    : `<button class="btn btn-primary btn-block book-ses" data-sid="${esc(s.id)}">${openSpots > 0 ? "Choose Spot & Book" : "Join Standby"}</button>`
                }
              </div>`;
          })
          .join("")}
      </div>
    `;

    document.getElementById("go-sub")?.addEventListener("click", () => nav("/member/subscription"));
    container.querySelectorAll(".book-ses").forEach((b) =>
      b.addEventListener("click", async () => {
        const ses = state.sessions.find((s) => s.id === b.dataset.sid);
        const cls = state.classes.find((c) => c.id === ses?.classId);
        const taken = new Set(
          state.bookings.filter((bk) => bk.sessionId === ses.id && bk.status === "booked" && bk.addon).map((bk) => bk.addon)
        );
        const addons = (cls?.addons || []).filter((a) => !taken.has(a));
        if (!addons.length) {
          try {
            const bk = await db.bookSession(freshUser.id, ses.id);
            toast(bk.status === "standby" ? "Added to standby list" : "Class booked!");
            renderMember(container, db.currentUser() || freshUser, section, nav);
          } catch (err) { toast(err.message, "error"); }
          return;
        }
        openModal(
          `Book ${cls?.name || "Class"}`,
          `<form id="spot-form">
            <div class="field"><label>Select Equipment / Spot Addon</label>
              <select name="addon">
                <option value="">Any Available Spot</option>
                ${addons.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("")}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Confirm Booking</button>
          </form>`,
          ({ close }) => {
            document.getElementById("spot-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              try {
                const bk = await db.bookSession(freshUser.id, ses.id, new FormData(e.target).get("addon"));
                close();
                toast(bk.status === "standby" ? "Added to standby list" : "Class booked!");
                renderMember(container, db.currentUser() || freshUser, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    container.querySelectorAll(".cancel-bk").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await db.cancelBooking(b.dataset.bid);
          toast("Booking cancelled");
          renderMember(container, db.currentUser() || freshUser, section, nav);
        } catch (err) { toast(err.message, "error"); }
      })
    );
    return;
  }

  if (section === "booked") {
    container.innerHTML = `
      <h1 style="margin-top:0;">My Booked Classes</h1>
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Class</th><th>Spot</th><th>Coach</th><th>When</th><th>Status</th><th>Attendance</th><th>Actions</th></tr></thead>
          <tbody>
            ${
              myBookings.length === 0
                ? `<tr><td colspan="7" class="muted">You haven't booked any classes yet.</td></tr>`
                : myBookings
                    .map((b) => {
                      const ses = state.sessions.find((s) => s.id === b.sessionId);
                      const cls = state.classes.find((c) => c.id === ses?.classId);
                      const coach = state.users.find((u) => u.id === ses?.instructorId);
                      const alreadyReviewed = state.feedbacks.some((f) => f.sessionId === b.sessionId && f.userId === freshUser.id);
                      return `
                        <tr>
                          <td><strong>${esc(cls?.name || "Class")}</strong></td>
                          <td>${esc(b.addon || "—")}</td>
                          <td>${esc(coach ? `${coach.firstName} ${coach.lastName}` : "TBA")}</td>
                          <td>${esc(fmtDateTime(ses?.startAt))}</td>
                          <td><span class="badge ${b.status === "booked" ? "badge-ok" : "badge-warn"}">${esc(b.status)}</span></td>
                          <td>${b.attended === true ? `<span class="badge badge-ok">Attended</span>` : b.attended === false ? `<span class="badge badge-danger">No-Show</span>` : `<span class="muted small">Pending</span>`}</td>
                          <td class="row">
                            ${db.hasAddon("schedulefeedback") && b.attended === true && !alreadyReviewed ? `<button class="btn btn-sm btn-primary leave-fb" data-sid="${esc(b.sessionId)}">Rate Class</button>` : ""}
                            ${ses && new Date(ses.startAt) > new Date() ? `<button class="btn btn-sm btn-danger cancel-bk" data-bid="${esc(b.id)}">Cancel</button>` : ""}
                          </td>
                        </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>
    `;
    container.querySelectorAll(".cancel-bk").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await db.cancelBooking(b.dataset.bid);
          toast("Booking cancelled");
          renderMember(container, db.currentUser() || freshUser, section, nav);
        } catch (err) { toast(err.message, "error"); }
      })
    );
    container.querySelectorAll(".leave-fb").forEach((b) =>
      b.addEventListener("click", () => {
        const sid = b.dataset.sid;
        openModal(
          "Schedule Feedback",
          `<form id="fb-form">
            <div class="grid grid-3">
              <div class="field"><label>Class (1-5)</label><input class="input" type="number" name="classRating" min="1" max="5" value="5" required /></div>
              <div class="field"><label>Coach (1-5)</label><input class="input" type="number" name="instructorRating" min="1" max="5" value="5" required /></div>
              <div class="field"><label>Difficulty (1-5)</label><input class="input" type="number" name="difficultyRating" min="1" max="5" value="4" required /></div>
            </div>
            <div class="field"><label>Comments</label><textarea class="input" name="comment" rows="3" required></textarea></div>
            <button type="submit" class="btn btn-primary btn-block">Submit Feedback</button>
          </form>`,
          ({ close }) => {
            document.getElementById("fb-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                await db.submitFeedback({
                  sessionId: sid, userId: freshUser.id,
                  classRating: fd.get("classRating"), instructorRating: fd.get("instructorRating"), difficultyRating: fd.get("difficultyRating"),
                  comment: fd.get("comment"),
                });
                close(); toast("Thank you for your feedback!"); renderMember(container, db.currentUser() || freshUser, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    return;
  }

  if (section === "workouts") {
    const myPlans = state.workoutPlans.filter((w) => !w.assignedUserIds?.length || w.assignedUserIds.includes(freshUser.id));
    const myHist = state.workoutHistories.filter((h) => h.userId === freshUser.id);
    container.innerHTML = `
      <h1 style="margin-top:0;">Workout Plans & Guided Player</h1>
      <div class="grid grid-2" style="margin-bottom:20px;">
        ${myPlans.map((wp) => {
          const exList = wp.exerciseIds.map((id) => state.exercises.find((e) => e.id === id)).filter(Boolean);
          return `
            <div class="card">
              <div class="row space-between"><span class="badge badge-accent">${esc(wp.goal)}</span><span class="badge">${esc(wp.level)} &bull; ${wp.durationWeeks} wks</span></div>
              <h3 style="margin:10px 0 4px;">${esc(wp.name)}</h3>
              <p class="small muted">${esc(wp.description)}</p>
              <div style="margin:10px 0;">
                ${exList.map((ex) => `<div class="small" style="padding:5px 0;border-bottom:1px solid var(--border);"><strong>${esc(ex.name)}</strong> — ${ex.sets} x ${esc(ex.reps)} (${ex.restSec}s rest)</div>`).join("")}
              </div>
              <button class="btn btn-primary btn-block start-workout" data-id="${esc(wp.id)}">Start Guided Workout</button>
            </div>`;
        }).join("")}
      </div>
      <div class="card table-wrap">
        <div class="card-header"><h3>Workout History (${myHist.length})</h3></div>
        <table>
          <thead><tr><th>Plan</th><th>Duration</th><th>Est. Calories</th><th>Completed</th></tr></thead>
          <tbody>
            ${myHist.map((h) => {
              const wp = state.workoutPlans.find((p) => p.id === h.workoutPlanId);
              return `<tr><td><strong>${esc(wp?.name || "Workout")}</strong></td><td>${h.durationMin} min</td><td>${h.caloriesEst} kcal</td><td class="small muted">${esc(fmtDateTime(h.completedAt))}</td></tr>`;
            }).join("") || `<tr><td colspan="4" class="muted">No workouts logged yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
    container.querySelectorAll(".start-workout").forEach((b) =>
      b.addEventListener("click", () => {
        const wp = state.workoutPlans.find((p) => p.id === b.dataset.id);
        const exList = wp.exerciseIds.map((id) => state.exercises.find((e) => e.id === id)).filter(Boolean);
        let timer = 45;
        let interval = null;
        openModal(
          `Guided Workout: ${wp.name}`,
          `<div id="workout-player">
            <div class="card" style="text-align:center;margin-bottom:12px;">
              <div class="small muted">Rest / Interval Countdown</div>
              <div class="kpi-value" id="wp-timer">${timer}s</div>
              <div class="row" style="justify-content:center;margin-top:8px;">
                <button type="button" class="btn btn-sm" id="wp-start-timer">Start 45s Rest</button>
                <button type="button" class="btn btn-sm" id="wp-reset-timer">Reset</button>
              </div>
            </div>
            ${exList.map((ex) => `<label class="row small" style="padding:8px 0;border-bottom:1px solid var(--border);"><input type="checkbox" checked /> <span><strong>${esc(ex.name)}</strong> (${ex.sets}x${esc(ex.reps)}) — ${esc(ex.instructions)}</span></label>`).join("")}
            <form id="log-wp-form" style="margin-top:14px;">
              <div class="field"><label>Total Duration (minutes)</label><input class="input" type="number" name="durationMin" value="40" min="5" required /></div>
              <button type="submit" class="btn btn-ok btn-block">Complete & Log Workout</button>
            </form>
          </div>`,
          ({ close }) => {
            document.getElementById("wp-start-timer")?.addEventListener("click", () => {
              clearInterval(interval);
              timer = 45;
              interval = setInterval(() => {
                timer -= 1;
                const el = document.getElementById("wp-timer");
                if (!el) return clearInterval(interval);
                el.textContent = `${Math.max(0, timer)}s`;
                if (timer <= 0) clearInterval(interval);
              }, 1000);
            });
            document.getElementById("wp-reset-timer")?.addEventListener("click", () => {
              clearInterval(interval);
              timer = 45;
              const el = document.getElementById("wp-timer");
              if (el) el.textContent = "45s";
            });
            document.getElementById("log-wp-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              clearInterval(interval);
              try {
                await db.logWorkout(freshUser.id, wp.id, new FormData(e.target).get("durationMin"));
                close();
                toast("Workout logged & progress saved!");
                renderMember(container, db.currentUser() || freshUser, section, nav);
              } catch (err) { toast(err.message, "error"); }
            });
          }
        );
      })
    );
    return;
  }

  if (section === "diets") {
    const myDiets = state.dietMenus.filter((d) => !d.assignedUserIds?.length || d.assignedUserIds.includes(freshUser.id));
    container.innerHTML = `
      <h1 style="margin-top:0;">Diet Menus & Macro Plans</h1>
      <div class="grid grid-2">
        ${myDiets.map((d) => `
          <div class="card">
            <div class="row space-between"><h3 style="margin:0;">${esc(d.name)}</h3><span class="badge badge-accent">${esc(d.goal)}</span></div>
            <div class="row" style="margin:10px 0;">
              <span class="badge">${d.calories} kcal</span>
              <span class="badge">Protein ${d.proteinG}g</span>
              <span class="badge">Carbs ${d.carbsG}g</span>
              <span class="badge">Fats ${d.fatsG}g</span>
            </div>
            ${d.meals.map((m) => `<div style="padding:8px 0;border-bottom:1px solid var(--border);"><strong class="small">${esc(m.slot)}</strong><div class="small muted">${esc(m.items)}</div></div>`).join("")}
          </div>`).join("")}
      </div>
    `;
    return;
  }

  if (section === "badges") {
    const earned = state.badges.filter((b) => myBadgeIds.has(b.id));
    const totalPts = earned.reduce((s, b) => s + Number(b.points || 0), 0);
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <h1 style="margin:0;">Achievements & Badges</h1>
        <span class="badge badge-accent">${earned.length} / ${state.badges.length} Earned &bull; ${totalPts} Points</span>
      </div>
      <div class="grid grid-2">
        ${state.badges.map((b) => {
          const has = myBadgeIds.has(b.id);
          return `<div class="card">
            <div class="row space-between">
              <div style="font-size:1.8rem;">${esc(b.icon)}</div>
              <span class="badge ${has ? "badge-ok" : ""}">${has ? "Unlocked" : "Locked"} &bull; ${b.points} pts</span>
            </div>
            <h3 style="margin:8px 0 4px;">${esc(b.name)}</h3>
            <p class="small muted">${esc(b.criteria)}</p>
          </div>`;
        }).join("")}
      </div>
    `;
    return;
  }

  if (section === "friends") {
    const myFriendLinks = state.friendships.filter((f) => f.userId === freshUser.id || f.friendId === freshUser.id);
    const friendIds = new Set(myFriendLinks.map((f) => (f.userId === freshUser.id ? f.friendId : f.userId)));
    const otherMembers = state.users.filter((u) => u.role === "member" && u.id !== freshUser.id && !friendIds.has(u.id));

    container.innerHTML = `
      <h1 style="margin-top:0;">Workout Partners & Friends</h1>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>My Friends (${myFriendLinks.length})</h3></div>
          ${myFriendLinks.map((f) => {
            const fid = f.userId === freshUser.id ? f.friendId : f.userId;
            const fr = state.users.find((u) => u.id === fid);
            const nextBk = state.bookings.find((b) => {
              if (b.userId !== fid || b.status !== "booked") return false;
              const s = state.sessions.find((x) => x.id === b.sessionId);
              return s && new Date(s.startAt) > new Date();
            });
            const nextSes = nextBk ? state.sessions.find((s) => s.id === nextBk.sessionId) : null;
            const nextCls = nextSes ? state.classes.find((c) => c.id === nextSes.classId) : null;
            return `<div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div>
                <strong>${esc(fr ? `${fr.firstName} ${fr.lastName}` : "Member")}</strong>
                <div class="small muted">${nextCls ? `Booked: ${esc(nextCls.name)} (${esc(fmtDateTime(nextSes.startAt))})` : "No upcoming class"}</div>
              </div>
              <button class="btn btn-sm btn-danger rm-friend" data-id="${esc(f.id)}">Remove</button>
            </div>`;
          }).join("") || `<p class="muted small">Connect with other members to track classes together.</p>`}
        </div>
        <div class="card">
          <div class="card-header"><h3>Add Workout Partner</h3></div>
          ${otherMembers.map((m) => `
            <div class="row space-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div><strong>${esc(m.firstName)} ${esc(m.lastName)}</strong><div class="small muted">Active Club Member</div></div>
              <button class="btn btn-sm btn-primary add-friend" data-id="${esc(m.id)}">+ Add Friend</button>
            </div>`).join("") || `<p class="muted small">No other members available to add.</p>`}
        </div>
      </div>
    `;
    container.querySelectorAll(".add-friend").forEach((b) => b.addEventListener("click", async () => {
      try {
        await db.addFriend(freshUser.id, b.dataset.id);
        toast("Friend connected!");
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "warn"); }
    }));
    container.querySelectorAll(".rm-friend").forEach((b) => b.addEventListener("click", async () => {
      try {
        await db.removeFriend(b.dataset.id);
        toast("Friend removed");
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    }));
    return;
  }

  if (section === "guest-passes") {
    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <div>
          <h1 style="margin:0;">Guest Passes</h1>
          <p class="muted small" style="margin:4px 0 0;">Remaining guest passes this month: <strong>${passesRemain}</strong></p>
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>Issue a Guest Pass</h3></div>
          <form id="gp-form">
            <div class="field"><label>Guest Name</label><input class="input" name="guestName" required placeholder="Jamie Fox" /></div>
            <div class="field"><label>Guest Email</label><input class="input" type="email" name="guestEmail" required placeholder="jamie@example.com" /></div>
            <div class="field"><label>Visit Date</label><input class="input" type="date" name="visitDate" required value="${new Date().toISOString().slice(0, 10)}" /></div>
            <button type="submit" class="btn btn-primary btn-block" ${freshUser.subStatus !== "active" ? "disabled" : ""}>Generate Guest Pass</button>
          </form>
        </div>
        <div class="card table-wrap">
          <div class="card-header"><h3>Issued Passes</h3></div>
          <table>
            <thead><tr><th>Guest</th><th>Pass Code</th><th>Visit Date</th><th>Status</th></tr></thead>
            <tbody>
              ${myPasses.map((g) => `<tr><td>${esc(g.guestName)}</td><td><code>${esc(g.code)}</code></td><td>${esc(fmtDate(g.visitDate))}</td><td><span class="badge badge-ok">${esc(g.status)}</span></td></tr>`).join("") || `<tr><td colspan="4" class="muted">No guest passes issued yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById("gp-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const gp = await db.issueGuestPass(freshUser.id, fd.get("guestName"), fd.get("guestEmail"), fd.get("visitDate"));
        toast(`Guest pass ${gp.code} created!`);
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    return;
  }

  if (section === "shop") {
    let cart = db.getCart();
    let couponCode = "";
    let appliedCoupon = null;
    const drawShop = () => {
      const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
      const discount = appliedCoupon
        ? appliedCoupon.type === "percent"
          ? +(subtotal * (appliedCoupon.value / 100)).toFixed(2)
          : Math.min(subtotal, Number(appliedCoupon.value))
        : 0;
      const tax = +(Math.max(0, subtotal - discount) * (state.settings.taxRate / 100)).toFixed(2);
      const total = +(Math.max(0, subtotal - discount) + tax).toFixed(2);

      container.innerHTML = `
        <h1 style="margin-top:0;">Member Pro Shop</h1>
        <div class="pos-grid">
          <div class="grid grid-3">
            ${state.products.map((p) => `
              <div class="card">
                <span class="badge">${esc(p.category)}</span>
                <h3 style="margin:10px 0 4px;">${esc(p.name)}</h3>
                <div class="muted small" style="margin-bottom:12px;">${esc(p.variant || "")} &bull; ${p.stock} in stock</div>
                <div class="row space-between">
                  <strong>${money(p.price, sym)}</strong>
                  <button class="btn btn-primary btn-sm add-shop" data-id="${esc(p.id)}" ${p.stock < 1 ? "disabled" : ""}>Add to Cart</button>
                </div>
              </div>`).join("")}
          </div>
          <div class="card">
            <div class="card-header"><h3>My Cart (${cart.reduce((s, i) => s + i.qty, 0)})</h3></div>
            ${cart.map((it, idx) => `
              <div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);">
                <div><strong class="small">${esc(it.name)}</strong><div class="muted small">${it.qty} &times; ${money(it.price, sym)}</div></div>
                <div class="row">
                  <button class="btn btn-sm shop-dec" data-idx="${idx}">-</button>
                  <button class="btn btn-sm shop-inc" data-idx="${idx}">+</button>
                  <button class="btn btn-sm btn-danger rm-cart" data-idx="${idx}">&times;</button>
                </div>
              </div>`).join("") || `<p class="muted small">Your cart is empty.</p>`}
            <div class="field" style="margin-top:10px;"><label>Promo Code</label><div class="row"><input class="input" id="shop-cpn" value="${esc(couponCode)}" placeholder="XTREME20" style="flex:1;" /><button class="btn btn-sm" id="apply-shop-cpn">Apply</button></div></div>
            <div style="margin-top:12px;border-top:1px solid var(--border);padding-top:10px;">
              <div class="row space-between small muted"><span>Subtotal</span><span>${money(subtotal, sym)}</span></div>
              ${discount > 0 ? `<div class="row space-between small muted"><span>Discount (${esc(appliedCoupon.code)})</span><span>-${money(discount, sym)}</span></div>` : ""}
              <div class="row space-between small muted"><span>Tax</span><span>${money(tax, sym)}</span></div>
              <div class="row space-between" style="font-weight:800;margin:8px 0 12px;"><span>Total</span><span>${money(total, sym)}</span></div>
              <button class="btn btn-primary btn-block" id="shop-checkout" ${cart.length ? "" : "disabled"}>Place Order</button>
            </div>
          </div>
        </div>
      `;
      container.querySelectorAll(".add-shop").forEach((b) => b.addEventListener("click", () => {
        const prod = state.products.find((p) => p.id === b.dataset.id);
        if (!prod) return;
        const ex = cart.find((c) => c.productId === prod.id);
        if (ex) {
          if (ex.qty >= prod.stock) return toast(`Only ${prod.stock} in stock`, "warn");
          ex.qty += 1;
        } else {
          cart.push({ productId: prod.id, name: prod.name, price: prod.price, qty: 1 });
        }
        db.setCart(cart); drawShop();
      }));
      container.querySelectorAll(".shop-dec").forEach((b) => b.addEventListener("click", () => {
        const i = Number(b.dataset.idx);
        cart[i].qty -= 1;
        if (cart[i].qty <= 0) cart.splice(i, 1);
        db.setCart(cart); drawShop();
      }));
      container.querySelectorAll(".shop-inc").forEach((b) => b.addEventListener("click", () => {
        const i = Number(b.dataset.idx);
        const prod = state.products.find((p) => p.id === cart[i]?.productId);
        if (prod && cart[i].qty >= prod.stock) return toast(`Only ${prod.stock} in stock`, "warn");
        cart[i].qty += 1;
        db.setCart(cart); drawShop();
      }));
      container.querySelectorAll(".rm-cart").forEach((b) => b.addEventListener("click", () => {
        cart.splice(Number(b.dataset.idx), 1); db.setCart(cart); drawShop();
      }));
      document.getElementById("apply-shop-cpn")?.addEventListener("click", async () => {
        const code = document.getElementById("shop-cpn")?.value.trim() || "";
        if (!code) { couponCode = ""; appliedCoupon = null; return drawShop(); }
        try {
          const prev = await db.previewDiscountAsync(subtotal, code);
          appliedCoupon = prev.coupon;
          couponCode = prev.coupon?.code || code;
          toast(`Coupon applied (-${money(prev.discount || 0, sym)})`);
        } catch (err) { couponCode = ""; appliedCoupon = null; toast(err.message, "error"); }
        drawShop();
      });
      document.getElementById("shop-checkout")?.addEventListener("click", async () => {
        try {
          const ord = await db.placeOrder({
            userId: freshUser.id, customerName: `${freshUser.firstName} ${freshUser.lastName}`,
            items: cart, source: "Member Shop", paymentMethod: "Card", couponCode,
          });
          cart = []; appliedCoupon = null; couponCode = "";
          db.setCart([]); toast(`Order ${ord.id} confirmed!`); renderMember(container, db.currentUser() || freshUser, "billing", nav);
        } catch (err) { toast(err.message, "error"); }
      });
    };
    drawShop();
    return;
  }

  if (section === "checkins") {
    container.innerHTML = `
      <h1 style="margin-top:0;">Check-in History</h1>
      <div class="card table-wrap">
        <table>
          <thead><tr><th>Date & Time</th><th>Gate</th><th>Method</th><th>Result</th><th>Details</th></tr></thead>
          <tbody>
            ${myCheckins.map((c) => `<tr><td>${esc(fmtDateTime(c.createdAt))}</td><td>${esc(c.gate)}</td><td>${esc(c.method)}</td><td>${c.allowed ? `<span class="badge badge-ok">Allowed</span>` : `<span class="badge badge-danger">Denied</span>`}</td><td>${esc(c.reason)}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">No check-in events recorded yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  if (section === "subscription" || section === "billing") {
    container.innerHTML = `
      <h1 style="margin-top:0;">Subscription & Billing</h1>
      <div class="card" style="margin-bottom:18px;">
        <div class="row space-between">
          <div>
            <div class="muted small">Current Plan</div>
            <h2 style="margin:4px 0;">${esc(plan ? plan.name : "No Active Plan")}</h2>
            <div class="small muted">Status: <strong>${esc(freshUser.subStatus)}</strong> ${freshUser.subEndsAt ? `&bull; Renews ${esc(fmtDate(freshUser.subEndsAt))}` : ""}</div>
          </div>
          <div class="row">
            ${db.hasAddon("autorenewal") && freshUser.subStatus === "active" ? `<button class="btn btn-sm" id="toggle-ar">Auto-Renew: ${freshUser.autoRenew ? "ON" : "OFF"}</button>` : ""}
            ${freshUser.subStatus === "active" ? `<button class="btn btn-danger btn-sm" id="cancel-sub">Cancel Subscription</button>` : ""}
          </div>
        </div>
      </div>

      <div class="row space-between" style="margin-bottom:12px;">
        <h3 style="margin:0;">Choose or Switch Membership Plan</h3>
        <input class="input" id="sub-coupon" style="max-width:220px;" placeholder="Promo Code (e.g. XTREME20)" />
      </div>
      <div class="grid grid-3" style="margin-bottom:24px;">
        ${state.plans.map((p) => `
          <div class="card">
            <div class="row space-between"><strong>${esc(p.name)}</strong><span class="badge badge-accent">${p.classCredits < 0 ? "Unlimited" : `${p.classCredits} classes`}</span></div>
            <div class="kpi-value" style="margin:10px 0;">${money(p.price, sym)}<span class="small muted">/mo</span></div>
            <p class="small muted">${esc(p.description)}</p>
            <button class="btn ${freshUser.planId === p.id && freshUser.subStatus === "active" ? "btn-ok" : "btn-primary"} btn-block choose-plan" data-pid="${esc(p.id)}" ${freshUser.planId === p.id && freshUser.subStatus === "active" ? "disabled" : ""}>
              ${freshUser.planId === p.id && freshUser.subStatus === "active" ? "Current Active Plan" : `Activate ${esc(p.name)}`}
            </button>
          </div>`).join("")}
      </div>

      <div class="card table-wrap">
        <div class="card-header"><h3>Invoices & Orders</h3></div>
        <table>
          <thead><tr><th>Order ID</th><th>Source</th><th>Method</th><th>Items</th><th>Total</th><th>Date</th><th>Invoice</th></tr></thead>
          <tbody>
            ${myOrders.map((o) => `<tr><td>${esc(o.id)}</td><td>${esc(o.source)}</td><td>${esc(o.paymentMethod)}</td><td class="small">${o.items.map((i) => `${i.qty}x ${esc(i.name)}`).join(", ")}</td><td><strong>${money(o.total, sym)}</strong></td><td class="small muted">${esc(fmtDateTime(o.createdAt))}</td><td><button class="btn btn-sm print-inv" data-id="${esc(o.id)}">Print</button></td></tr>`).join("") || `<tr><td colspan="7" class="muted">No invoices yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
    container.querySelectorAll(".choose-plan").forEach((b) => b.addEventListener("click", async () => {
      const code = document.getElementById("sub-coupon")?.value.trim() || "";
      try {
        await db.subscribeMember(freshUser.id, b.dataset.pid, "Card", code);
        toast("Membership plan activated!");
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    }));
    document.getElementById("toggle-ar")?.addEventListener("click", async () => {
      try {
        const updated = await db.toggleAutoRenew(freshUser.id);
        toast(`Auto-renewal ${updated.autoRenew ? "enabled" : "paused"}`);
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    document.getElementById("cancel-sub")?.addEventListener("click", async () => {
      try {
        await db.cancelSubscription(freshUser.id);
        toast("Subscription cancelled", "warn");
        renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    container.querySelectorAll(".print-inv").forEach((b) => b.addEventListener("click", () => {
      const o = myOrders.find((x) => x.id === b.dataset.id);
      if (!o) return;
      printHtml(`Invoice ${o.id}`, `<p>Date: ${esc(fmtDateTime(o.createdAt))}</p><p>Member: ${esc(o.customerName)}</p><table><tr><th>Item</th><th>Qty</th><th>Price</th></tr>${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${money(i.price, sym)}</td></tr>`).join("")}</table><p><strong>Total: ${money(o.total, sym)}</strong></p>`);
    }));
    return;
  }

  if (section === "messages") {
    container.innerHTML = `
      <h1 style="margin-top:0;">Messages & Support</h1>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>New Support Message</h3></div>
          <form id="mem-enq-form">
            <div class="field"><label>Subject</label><input class="input" name="subject" required /></div>
            <div class="field"><label>Message</label><textarea class="input" name="text" rows="4" required></textarea></div>
            <button type="submit" class="btn btn-primary btn-block">Send Message</button>
          </form>
        </div>
        <div class="card">
          <div class="card-header"><h3>My Conversations (${myEnquiries.length})</h3></div>
          ${myEnquiries.map((e) => `<div style="padding:10px 0;border-bottom:1px solid var(--border);"><div class="row space-between"><strong>${esc(e.subject)}</strong><span class="badge">${esc(e.status)}</span></div>${e.messages.map((m) => `<p class="small muted" style="margin:6px 0 0;"><strong>${esc(m.author)}:</strong> ${esc(m.text)}</p>`).join("")}</div>`).join("") || `<p class="muted small">No messages yet.</p>`}
        </div>
      </div>
    `;
    document.getElementById("mem-enq-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await db.addEnquiry({ userId: freshUser.id, senderName: `${freshUser.firstName} ${freshUser.lastName}`, senderEmail: freshUser.email, subject: fd.get("subject"), text: fd.get("text") });
        toast("Message sent to staff"); renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    return;
  }

  if (section === "account") {
    container.innerHTML = `
      <h1 style="margin-top:0;">My Account & Health PAR-Q</h1>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><h3>Profile Details</h3></div>
          <form id="acc-form">
            <div class="grid grid-2">
              <div class="field"><label>First Name</label><input class="input" name="firstName" value="${esc(freshUser.firstName)}" required /></div>
              <div class="field"><label>Last Name</label><input class="input" name="lastName" value="${esc(freshUser.lastName)}" required /></div>
            </div>
            <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(freshUser.phone || "")}" /></div>
            <div class="field"><label>Date of Birth</label><input class="input" type="date" name="dob" value="${esc(freshUser.dob || "")}" /></div>
            <div class="field"><label>Address</label><input class="input" name="line1" value="${esc(freshUser.address?.line1 || "")}" /></div>
            <button type="submit" class="btn btn-primary btn-block">Save Profile</button>
          </form>
        </div>
        <div class="grid" style="gap:16px;">
          <div class="card">
            <div class="card-header"><h3>Health Screening (PAR-Q)</h3><span class="badge ${freshUser.parqCompleted ? "badge-ok" : "badge-warn"}">${freshUser.parqCompleted ? "Completed" : "Required"}</span></div>
            <p class="small muted">${freshUser.parqCompleted ? `Submitted on ${esc(fmtDateTime(freshUser.parqSubmittedAt))}` : "Please complete your Physical Activity Readiness Questionnaire."}</p>
            <button class="btn btn-primary" id="open-parq-btn">${freshUser.parqCompleted ? "Update PAR-Q Declaration" : "Complete PAR-Q Now"}</button>
          </div>
          <div class="card">
            <div class="card-header"><h3>Change Password</h3></div>
            <form id="pw-change-form">
              <div class="field"><label>Current Password</label><input class="input" type="password" name="currentPassword" required /></div>
              <div class="field"><label>New Password (4+ chars)</label><input class="input" type="password" name="newPassword" required minlength="4" /></div>
              <button type="submit" class="btn btn-ok btn-block">Update Password</button>
            </form>
          </div>
        </div>
      </div>
    `;
    document.getElementById("acc-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await db.updateProfile({
          firstName: fd.get("firstName"), lastName: fd.get("lastName"),
          phone: fd.get("phone"), dob: fd.get("dob"),
          address: { ...(freshUser.address || {}), line1: fd.get("line1") },
        });
        toast("Account updated"); renderMember(container, db.currentUser() || freshUser, section, nav);
      } catch (err) { toast(err.message, "error"); }
    });
    document.getElementById("pw-change-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await db.changePassword(fd.get("currentPassword"), fd.get("newPassword"));
        e.target.reset();
        toast("Password updated securely");
      } catch (err) { toast(err.message, "error"); }
    });
    document.getElementById("open-parq-btn")?.addEventListener("click", openParqModal);
    return;
  }

  // Default: Member Dashboard
  container.innerHTML = `
    <div class="row space-between" style="margin-bottom:16px;">
      <div>
        <h1 style="margin:0;">Welcome, ${esc(freshUser.firstName)}!</h1>
        <p class="muted small" style="margin:4px 0 0;">Member Dashboard & Digital Gym Pass</p>
      </div>
      <div class="row">
        ${freshUser.requestParq || !freshUser.parqCompleted ? `<button class="btn btn-warn" id="dash-parq-btn">Complete PAR-Q Form</button>` : ""}
        <button class="btn btn-primary" id="dash-book-btn">Book a Class</button>
      </div>
    </div>

    <div class="grid grid-2" style="margin-bottom:20px;">
      <div class="member-pass">
        <div>
          <span class="badge badge-accent">${esc(plan ? plan.name : "Pending Membership")}</span>
          <h2 style="margin:10px 0 4px;">${esc(freshUser.firstName)} ${esc(freshUser.lastName)}</h2>
          <div class="small muted">Member Code: <code>${esc(freshUser.memberCode)}</code> ${freshUser.rfidCard ? `&bull; RFID: <code>${esc(freshUser.rfidCard)}</code>` : ""}</div>
          <div class="small muted">Status: <strong>${esc(freshUser.status)}</strong> (${esc(freshUser.subStatus)})</div>
          ${freshUser.subStatus !== "active" ? `<button class="btn btn-primary btn-sm" id="activate-now" style="margin-top:12px;">Activate Plan</button>` : ""}
        </div>
        <div>${renderPassMatrixSvg(freshUser.memberCode, 118)}</div>
      </div>

      <div class="grid grid-2">
        <div class="kpi"><div class="kpi-label">Class Credits Left</div><div class="kpi-value">${esc(classesRemain)}</div><div class="kpi-sub">Used ${freshUser.classesUsed || 0} this cycle</div></div>
        <div class="kpi"><div class="kpi-label">Guest Passes Left</div><div class="kpi-value">${passesRemain}</div><div class="kpi-sub">Used ${freshUser.guestPassesUsed || 0} this cycle</div></div>
        <div class="kpi"><div class="kpi-label">Booked Sessions</div><div class="kpi-value">${myBookings.length}</div></div>
        <div class="kpi"><div class="kpi-label">Earned Badges</div><div class="kpi-value">${myBadgeIds.size}</div><div class="kpi-sub">${myCheckins.filter((c) => c.allowed).length} gym visits</div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>Club Announcements</h3></div>
      ${state.announcements.map((a) => `<div style="padding:8px 0;border-bottom:1px solid var(--border);"><strong>${esc(a.title)}</strong><p class="small muted" style="margin:4px 0 0;">${esc(a.body)}</p></div>`).join("")}
    </div>
  `;

  document.getElementById("dash-book-btn")?.addEventListener("click", () => nav("/member/bookable"));
  document.getElementById("activate-now")?.addEventListener("click", () => nav("/member/subscription"));
  document.getElementById("dash-parq-btn")?.addEventListener("click", openParqModal);
}
