// Shared UI, formatting, CSV, chart, and pass utilities for XTREME Gym

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function money(amount, symbol = "$") {
  const n = Number(amount || 0);
  return `${symbol}${n.toFixed(2)}`;
}

export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toast(message, type = "success") {
  const el = document.getElementById("toast");
  if (!el) return;
  const item = document.createElement("div");
  item.className = `toast-item toast-${type}`;
  item.textContent = message;
  el.appendChild(item);
  setTimeout(() => {
    item.classList.add("hide");
    setTimeout(() => item.remove(), 250);
  }, 3200);
}

export function openModal(title, bodyHtml, onMount) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${esc(title)}</h3>
          <button type="button" class="icon-btn" id="modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  const close = () => {
    root.innerHTML = "";
  };
  document.getElementById("modal-close")?.addEventListener("click", close);
  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") close();
  });
  if (onMount) onMount({ close, root });
  return { close };
}

export function renderPassMatrixSvg(code, size = 128) {
  const str = String(code || "0000000000");
  const cells = 15;
  const cellSize = size / cells;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rects = [];
  const isFinder = (r, c) =>
    (r < 4 && c < 4) || (r < 4 && c >= cells - 4) || (r >= cells - 4 && c < 4);

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      let filled = false;
      if (isFinder(r, c)) {
        const lr = r < 4 ? r : r - (cells - 4);
        const lc = c < 4 ? c : c - (cells - 4);
        filled = lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr >= 1 && lr <= 2 && lc >= 1 && lc <= 2);
      } else {
        const bit = ((hash >>> ((r * cells + c) % 29)) ^ (r * 7 + c * 13 + str.charCodeAt((r + c) % str.length))) & 1;
        filled = bit === 1;
      }
      if (filled) {
        rects.push(
          `<rect x="${(c * cellSize).toFixed(1)}" y="${(r * cellSize).toFixed(1)}" width="${cellSize.toFixed(1)}" height="${cellSize.toFixed(1)}" fill="#0f172a" />`
        );
      }
    }
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Member QR ${esc(str)}"><rect width="${size}" height="${size}" fill="#ffffff" rx="8"/>${rects.join("")}</svg>`;
}

export function renderBarChartSvg(items, height = 180, color = "#f97316") {
  if (!items || !items.length) return `<p class="muted">No chart data</p>`;
  const max = Math.max(1, ...items.map((d) => Number(d.value || 0)));
  const width = 560;
  const padX = 28;
  const padY = 26;
  const plotH = height - padY * 2;
  const step = (width - padX * 2) / items.length;
  const barW = Math.max(14, Math.min(54, step * 0.56));

  const bars = items
    .map((d, idx) => {
      const val = Number(d.value || 0);
      const barH = (val / max) * plotH;
      const x = padX + idx * step + (step - barW) / 2;
      const y = height - padY - barH;
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, barH).toFixed(1)}" rx="5" fill="${color}" />
          <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#e2e8f0">${val}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${(height - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#94a3b8">${esc(d.label)}</text>
        </g>`;
    })
    .join("");

  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg">${bars}</svg>`;
}

export function exportCsv(filename, rows) {
  if (!rows.length) return toast("Nothing to export", "warn");
  const cols = Object.keys(rows[0]);
  const csv = [
    cols.join(","),
    ...rows.map((r) =>
      cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(",")
    ),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseCsvText(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).map((line) => {
    const vals = line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    return obj;
  });
}

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function printHtml(title, bodyHtml) {
  const w = window.open("", "_blank", "width=760,height=640");
  if (!w) return toast("Pop-up blocked — allow popups to print", "warn");
  w.document.write(`<!doctype html><html><head><title>${esc(title)}</title>
    <style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border-bottom:1px solid #cbd5e1;padding:8px;text-align:left}</style>
    </head><body><h1>${esc(title)}</h1>${bodyHtml}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}
