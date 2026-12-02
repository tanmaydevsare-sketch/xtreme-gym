import { db } from "../store.js";
import { esc, money, fmtDateTime, toast, openModal, printHtml } from "../utils.js";

export function renderPos(container, user, section) {
  let search = "";
  let cat = "All";
  let couponCode = "";
  let cart = db.getCart();

  const renderTerminal = () => {
    const fresh = db.getState();
    const sym = fresh.settings.currencySymbol;
    const categories = ["All", ...new Set(fresh.products.map((p) => p.category))];
    const members = fresh.users.filter((u) => u.role === "member");
    const filtered = fresh.products.filter(
      (p) =>
        (cat === "All" || p.category === cat) &&
        (`${p.name} ${p.sku} ${p.variant || ""}`.toLowerCase().includes(search.toLowerCase()))
    );

    const subtotal = cart.reduce((sum, it) => sum + it.price * it.qty, 0);
    let discount = 0;
    let couponInfo = "";
    if (couponCode) {
      try {
        const res = db.previewDiscount(subtotal, couponCode);
        discount = res.discount;
        couponInfo = `Applied ${res.coupon.code} (-${money(discount, sym)})`;
      } catch (err) {
        couponInfo = err.message;
      }
    }
    const afterDisc = Math.max(0, subtotal - discount);
    const tax = +(afterDisc * (fresh.settings.taxRate / 100)).toFixed(2);
    const total = +(afterDisc + tax).toFixed(2);

    container.innerHTML = `
      <div class="row space-between" style="margin-bottom:16px;">
        <div>
          <h1 style="margin:0;">POS Terminal</h1>
          <p class="muted small" style="margin:2px 0 0;">Operator: ${esc(user.firstName)} ${esc(user.lastName)}</p>
        </div>
        <div class="row">
          <button class="btn ${section === "pos" ? "btn-primary" : ""}" id="tab-pos">Register</button>
          <button class="btn ${section === "pos-orders" ? "btn-primary" : ""}" id="tab-orders">Recent Orders (${fresh.orders.length})</button>
        </div>
      </div>

      ${
        section === "pos-orders"
          ? `<div class="card table-wrap">
              <table>
                <thead><tr><th>Order</th><th>Customer</th><th>Source</th><th>Method</th><th>Status</th><th>Items</th><th>Total</th><th>Time</th><th>Receipt</th></tr></thead>
                <tbody>
                  ${fresh.orders
                    .map(
                      (o) => `
                      <tr>
                        <td><strong>${esc(o.id)}</strong></td>
                        <td>${esc(o.customerName)}</td>
                        <td><span class="badge">${esc(o.source)}</span></td>
                        <td>${esc(o.paymentMethod)}</td>
                        <td><span class="badge ${o.status === "Paid" ? "badge-ok" : "badge-warn"}">${esc(o.status)}</span></td>
                        <td class="small">${o.items.map((i) => `${i.qty}x ${esc(i.name)}`).join(", ")}</td>
                        <td><strong>${money(o.total, sym)}</strong></td>
                        <td class="small muted">${esc(fmtDateTime(o.createdAt))}</td>
                        <td><button class="btn btn-sm print-ord" data-id="${esc(o.id)}">Print</button></td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : `
      <div class="pos-grid">
        <div class="card">
          <div class="row space-between" style="margin-bottom:12px;">
            <input class="input" id="pos-search" style="max-width:260px;" placeholder="Scan SKU or search product..." value="${esc(search)}" />
            <div class="row">
              ${categories
                .map(
                  (c) => `<button class="btn btn-sm pos-cat ${c === cat ? "btn-primary" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="grid grid-3">
            ${filtered
              .map(
                (p) => `
                <div class="product-card">
                  <div>
                    <div class="row space-between">
                      <span class="badge">${esc(p.category)}</span>
                      <span class="small muted">${p.stock} left</span>
                    </div>
                    <h4 style="margin:8px 0 4px;">${esc(p.name)}</h4>
                    <div class="small muted">${esc(p.variant || p.sku)}</div>
                  </div>
                  <div class="row space-between">
                    <strong>${money(p.price, sym)}</strong>
                    <button class="btn btn-primary btn-sm add-pos" data-id="${esc(p.id)}" ${p.stock < 1 ? "disabled" : ""}>+ Add</button>
                  </div>
                </div>`
              )
              .join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>Current Basket</h3>
            ${cart.length ? `<button class="btn btn-sm btn-danger" id="pos-clear">Clear</button>` : ""}
          </div>
          <div class="field">
            <label>Customer</label>
            <select id="pos-customer">
              <option value="">Walk-In Guest</option>
              ${members.map((m) => `<option value="${esc(m.id)}">${esc(m.firstName)} ${esc(m.lastName)} (${esc(m.memberCode)})</option>`).join("")}
            </select>
          </div>

          <div class="field">
            <label>Promo Coupon (e.g. XTREME20)</label>
            <div class="row">
              <input class="input" id="pos-coupon" style="flex:1;" value="${esc(couponCode)}" placeholder="Optional code" />
              <button class="btn btn-sm" id="apply-cpn">Apply</button>
            </div>
            ${couponInfo ? `<div class="small ${discount > 0 ? "" : "muted"}">${esc(couponInfo)}</div>` : ""}
          </div>

          ${
            cart.length === 0
              ? `<p class="muted small" style="padding:18px 0;text-align:center;">Tap products on the left to add them to the order.</p>`
              : `<div style="margin:10px 0;">
                  ${cart
                    .map(
                      (it, idx) => `
                      <div class="row space-between" style="padding:8px 0;border-bottom:1px solid var(--border);">
                        <div>
                          <div class="small"><strong>${esc(it.name)}</strong></div>
                          <div class="muted" style="font-size:0.78rem;">${money(it.price, sym)} each</div>
                        </div>
                        <div class="row">
                          <button class="btn btn-sm qty-dec" data-idx="${idx}">-</button>
                          <span>${it.qty}</span>
                          <button class="btn btn-sm qty-inc" data-idx="${idx}">+</button>
                        </div>
                      </div>`
                    )
                    .join("")}
                </div>`
          }

          <div style="border-top:1px solid var(--border);padding-top:12px;margin-top:12px;">
            <div class="row space-between small muted"><span>Subtotal</span><span>${money(subtotal, sym)}</span></div>
            ${discount > 0 ? `<div class="row space-between small muted"><span>Discount</span><span>-${money(discount, sym)}</span></div>` : ""}
            <div class="row space-between small muted"><span>Tax (${fresh.settings.taxRate}%)</span><span>${money(tax, sym)}</span></div>
            <div class="row space-between" style="font-size:1.15rem;font-weight:800;margin:8px 0 14px;"><span>Total</span><span>${money(total, sym)}</span></div>
            <div class="grid grid-2">
              <button class="btn btn-ok checkout-btn" data-method="Cash" ${cart.length ? "" : "disabled"}>Pay Cash</button>
              <button class="btn btn-primary checkout-btn" data-method="Card" ${cart.length ? "" : "disabled"}>Pay Card</button>
            </div>
          </div>
        </div>
      </div>`
      }
    `;

    document.getElementById("tab-pos")?.addEventListener("click", () => { section = "pos"; renderTerminal(); });
    document.getElementById("tab-orders")?.addEventListener("click", () => { section = "pos-orders"; renderTerminal(); });
    document.getElementById("pos-search")?.addEventListener("input", (e) => {
      search = e.target.value;
      renderTerminal();
      const inp = document.getElementById("pos-search");
      inp?.focus();
      inp?.setSelectionRange(search.length, search.length);
    });
    document.getElementById("apply-cpn")?.addEventListener("click", async () => {
      const val = document.getElementById("pos-coupon")?.value.trim() || "";
      if (!val) {
        couponCode = "";
        return renderTerminal();
      }
      try {
        await db.previewDiscountAsync(subtotal, val);
        couponCode = val;
        toast("Coupon applied");
      } catch (err) {
        couponCode = "";
        toast(err.message, "error");
      }
      renderTerminal();
    });
    container.querySelectorAll(".pos-cat").forEach((b) => b.addEventListener("click", () => { cat = b.dataset.cat; renderTerminal(); }));

    container.querySelectorAll(".print-ord").forEach((b) =>
      b.addEventListener("click", () => {
        const o = fresh.orders.find((x) => x.id === b.dataset.id);
        if (!o) return;
        printHtml(
          `XTREME Receipt ${o.id}`,
          `<p>${esc(fmtDateTime(o.createdAt))} &bull; ${esc(o.paymentMethod)}</p>
           <p>Customer: <strong>${esc(o.customerName)}</strong></p>
           <table><tr><th>Item</th><th>Qty</th><th>Amount</th></tr>
           ${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${money(i.price * i.qty, sym)}</td></tr>`).join("")}
           </table>
           <p><strong>Total Paid: ${money(o.total, sym)}</strong></p>`
        );
      })
    );

    container.querySelectorAll(".add-pos").forEach((b) =>
      b.addEventListener("click", () => {
        const prod = fresh.products.find((p) => p.id === b.dataset.id);
        if (!prod) return;
        const ex = cart.find((c) => c.productId === prod.id);
        if (ex) {
          if (ex.qty >= prod.stock) return toast(`Only ${prod.stock} left in stock`, "warn");
          ex.qty += 1;
        } else {
          cart.push({ productId: prod.id, name: prod.name, price: prod.price, qty: 1 });
        }
        db.setCart(cart);
        renderTerminal();
      })
    );

    container.querySelectorAll(".qty-dec").forEach((b) =>
      b.addEventListener("click", () => {
        const i = Number(b.dataset.idx);
        cart[i].qty -= 1;
        if (cart[i].qty <= 0) cart.splice(i, 1);
        db.setCart(cart);
        renderTerminal();
      })
    );
    container.querySelectorAll(".qty-inc").forEach((b) =>
      b.addEventListener("click", () => {
        const i = Number(b.dataset.idx);
        const prod = fresh.products.find((p) => p.id === cart[i]?.productId);
        if (prod && cart[i].qty >= prod.stock) return toast(`Only ${prod.stock} left in stock`, "warn");
        cart[i].qty += 1;
        db.setCart(cart);
        renderTerminal();
      })
    );

    document.getElementById("pos-clear")?.addEventListener("click", () => {
      cart = [];
      db.setCart(cart);
      renderTerminal();
    });

    container.querySelectorAll(".checkout-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const custId = document.getElementById("pos-customer")?.value || null;
        const cust = custId ? fresh.users.find((u) => u.id === custId) : null;
        try {
          const order = await db.placeOrder({
            userId: cust?.id || null,
            customerName: cust ? `${cust.firstName} ${cust.lastName}` : "Walk-In Guest",
            items: cart,
            source: "POS Terminal",
            paymentMethod: b.dataset.method,
            couponCode: discount > 0 ? couponCode : "",
          });
          cart = [];
          couponCode = "";
          db.setCart([]);
          toast(`Order ${order.id} paid (${money(order.total, sym)})`);
          openModal(
            `Receipt ${order.id}`,
            `<p class="small muted">${esc(fmtDateTime(order.createdAt))} &bull; ${esc(order.paymentMethod)}</p>
             <p>Customer: <strong>${esc(order.customerName)}</strong></p>
             <ul>${order.items.map((i) => `<li>${i.qty}x ${esc(i.name)} — ${money(i.price * i.qty, sym)}</li>`).join("")}</ul>
             <p>Total Paid: <strong>${money(order.total, sym)}</strong></p>`
          );
          renderTerminal();
        } catch (err) {
          toast(err.message, "error");
        }
      })
    );
  };

  renderTerminal();
}
