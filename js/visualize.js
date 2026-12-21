/* Standalone Visualize renderer. Works even if a cached app.js is stale. */
(function () {
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function prefix() {
    return document.body.dataset.base || "";
  }

  function sheetHref(slug) {
    return prefix() + "sheets/" + slug + ".html";
  }

  function categoryConfig(slug) {
    return (window.ME_CATEGORIES && ME_CATEGORIES[slug]) || null;
  }

  function categoryValue(row, cfg) {
    if (!cfg) return "All";
    const raw = row.data[cfg.field];
    const v = raw == null ? "" : String(raw).trim();
    return v === "" ? cfg.blankLabel : v;
  }

  function buildCategoryCounts(rows, cfg) {
    const counts = new Map();
    for (const row of rows) {
      const key = categoryValue(row, cfg);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => {
      if (a[0] === cfg.blankLabel) return 1;
      if (b[0] === cfg.blankLabel) return -1;
      return a[0].localeCompare(b[0], undefined, { sensitivity: "base" });
    });
  }

  function slugifyCat(name) {
    return "cat-" + String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  const SLICE_COLORS = [
    "#0f766e",
    "#d97706",
    "#0e7490",
    "#b45309",
    "#14b8a6",
    "#0369a1",
    "#c2410c",
    "#115e59",
    "#a16207",
    "#155e75",
    "#9a3412",
    "#134e4a",
  ];

  function shareLabel(n, total) {
    const raw = total ? (n / total) * 100 : 0;
    return n > 0 && raw < 1 ? "<1" : String(Math.round(raw));
  }

  function donutChart(counts, total, sheetName) {
    const radius = 42;
    const circ = 2 * Math.PI * radius;
    let offset = 0;
    const slices = counts
      .map(([name, n], i) => {
        const len = total ? (n / total) * circ : 0;
        const dash = `${len} ${Math.max(circ - len, 0)}`;
        const slice = `<circle class="viz-slice" r="${radius}" cx="60" cy="60" fill="none" stroke="${SLICE_COLORS[i % SLICE_COLORS.length]}" stroke-width="16" stroke-dasharray="${dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${esc(name)}: ${n}</title></circle>`;
        offset += len;
        return slice;
      })
      .join("");
    return `
      <svg class="viz-donut" viewBox="0 0 120 120" role="img" aria-label="${esc(sheetName)} category chart">
        <circle cx="60" cy="60" r="${radius}" fill="none" stroke="rgba(14,26,31,0.08)" stroke-width="16"></circle>
        ${slices}
        <text class="viz-donut-total" x="60" y="58" text-anchor="middle">${total}</text>
        <text class="viz-donut-sub" x="60" y="73" text-anchor="middle">rows</text>
      </svg>`;
  }

  function fillNav(state) {
    const list = document.getElementById("nav-sheets");
    if (list) {
      list.innerHTML = state.sheets
        .slice()
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
        .map((s) => {
          const cfg = categoryConfig(s.slug);
          const catHint = cfg ? ` · by ${cfg.label}` : "";
          return `<li><a class="nav-link" href="${sheetHref(s.slug)}">${esc(s.name)}<small>${s.rows.length} rows${esc(catHint)}</small></a></li>`;
        })
        .join("");
    }

    const visualizeLink = document.getElementById("nav-visualize");
    if (visualizeLink) {
      visualizeLink.classList.add("active");
      visualizeLink.setAttribute("href", prefix() + "visualize.html");
    }

    const mobile = document.getElementById("mobile-nav");
    if (mobile) {
      mobile.innerHTML =
        state.sheets
          .map((s) => `<option value="${esc(s.slug)}">${esc(s.name)}</option>`)
          .join("") +
        `<option value="visualize" selected>Visualize</option>` +
        `<option value="search">Search</option>` +
        `<option value="ask">Ask inventory</option>` +
        `<option value="admin">Admin</option>`;
      mobile.onchange = () => {
        const v = mobile.value;
        if (v === "admin") location.href = prefix() + "admin.html";
        else if (v === "search") location.href = prefix() + "search.html";
        else if (v === "ask") location.href = prefix() + "chat.html";
        else if (v === "visualize") location.href = prefix() + "visualize.html";
        else location.href = sheetHref(v);
      };
    }
  }

  function renderCharts(state) {
    const root = document.getElementById("viz-root");
    const meta = document.getElementById("viz-meta");
    if (!root) return;

    const sheets = state.sheets.slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const totalRows = sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0);
    if (meta) meta.textContent = `${sheets.length} sheets · ${totalRows} rows`;

    root.innerHTML = sheets
      .map((sheet) => {
        const cfg = categoryConfig(sheet.slug);
        const counts = cfg ? buildCategoryCounts(sheet.rows, cfg) : [["All rows", sheet.rows.length]];
        const legend = counts
          .map(([name, n], i) => {
            const href = cfg ? `${sheetHref(sheet.slug)}#${slugifyCat(name)}` : sheetHref(sheet.slug);
            return `
              <a class="viz-legend-item" href="${href}">
                <span class="viz-swatch" style="background:${SLICE_COLORS[i % SLICE_COLORS.length]}"></span>
                <span class="viz-legend-label">${esc(name)}</span>
                <span class="viz-legend-count">${n}<small>${shareLabel(n, sheet.rows.length)}%</small></span>
              </a>`;
          })
          .join("");
        const label = cfg ? cfg.label : "Rows";
        return `
          <section class="viz-card">
            <header class="viz-card-head">
              <div>
                <span class="cat-banner-label">${esc(label)}</span>
                <h2>${esc(sheet.name)}</h2>
              </div>
              <a class="hit-open" href="${sheetHref(sheet.slug)}">Open sheet</a>
            </header>
            <p class="viz-card-meta">${sheet.rows.length} rows · ${counts.length} categories</p>
            <div class="viz-donut-wrap">
              ${donutChart(counts, sheet.rows.length, sheet.name)}
              <div class="viz-legend">${legend}</div>
            </div>
          </section>`;
      })
      .join("");
  }

  function init() {
    const root = document.getElementById("viz-root");
    try {
      if (!window.MEInventory) throw new Error("Inventory data failed to load.");
      const state = MEInventory.load();
      fillNav(state);
      renderCharts(state);
    } catch (err) {
      if (root) {
        root.innerHTML = `<div class="empty">Visualize could not load. ${esc(err.message || err)}</div>`;
      }
    }
  }

  window.MEVisualize = { init };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
