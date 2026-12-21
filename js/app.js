(function () {
  const IP_LIKE = /ip address|mac address|article number|model/i;

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pathPrefix() {
    return document.body.dataset.base || "";
  }

  function sheetHref(slug) {
    return pathPrefix() + "sheets/" + slug + ".html";
  }

  function adminHref() {
    return pathPrefix() + "admin.html";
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

  function renderNav(active) {
    const state = MEInventory.load();
    const list = document.getElementById("nav-sheets");
    const mobile = document.getElementById("mobile-nav");
    if (!list) return state;

    list.innerHTML = state.sheets
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((s) => {
        const activeCls = active === s.slug ? " active" : "";
        const cfg = categoryConfig(s.slug);
        const catHint = cfg ? ` · by ${cfg.label}` : "";
        return `<li><a class="nav-link${activeCls}" href="${sheetHref(s.slug)}">${esc(s.name)}<small>${s.rows.length} rows${esc(catHint)}</small></a></li>`;
      })
      .join("");

    const adminLink = document.getElementById("nav-admin");
    if (adminLink) {
      adminLink.classList.toggle("active", active === "admin");
      adminLink.setAttribute("href", adminHref());
    }

    const searchLink = document.getElementById("nav-search");
    if (searchLink) {
      searchLink.classList.toggle("active", active === "search");
      searchLink.setAttribute("href", pathPrefix() + "search.html");
    }
    const askLink = document.getElementById("nav-ask");
    if (askLink) {
      askLink.classList.toggle("active", active === "ask");
      askLink.setAttribute("href", pathPrefix() + "chat.html");
    }

    const visualizeLink = document.getElementById("nav-visualize");
    if (visualizeLink) {
      visualizeLink.classList.toggle("active", active === "visualize");
      visualizeLink.setAttribute("href", pathPrefix() + "visualize.html");
    }

    if (mobile) {
      mobile.innerHTML =
        state.sheets
          .map(
            (s) =>
              `<option value="${esc(s.slug)}" ${active === s.slug ? "selected" : ""}>${esc(s.name)}</option>`,
          )
          .join("") +
        `<option value="visualize" ${active === "visualize" ? "selected" : ""}>Visualize</option>` +
        `<option value="search" ${active === "search" ? "selected" : ""}>Search</option>` +
        `<option value="ask" ${active === "ask" ? "selected" : ""}>Ask inventory</option>` +
        `<option value="admin" ${active === "admin" ? "selected" : ""}>Admin</option>`;
      mobile.onchange = () => {
        const v = mobile.value;
        if (v === "admin") location.href = adminHref();
        else if (v === "search") location.href = pathPrefix() + "search.html";
        else if (v === "ask") location.href = pathPrefix() + "chat.html";
        else if (v === "visualize") location.href = pathPrefix() + "visualize.html";
        else location.href = sheetHref(v);
      };
    }
    return state;
  }

  function rowMatchesSearch(row, columns, q) {
    if (!q) return true;
    return columns.some((c) => String(row.data[c] ?? "").toLowerCase().includes(q));
  }

  function renderTableRows(columns, rows) {
    return rows
      .map((row) => {
        const cells = columns
          .map((c) => {
            const cls = IP_LIKE.test(c) ? ' class="mono"' : "";
            return `<td${cls}>${esc(row.data[c] ?? "")}</td>`;
          })
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");
  }

  function tableHead(columns) {
    return `<thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>`;
  }

  function initSheetPage(slug) {
    const state = renderNav(slug);
    const sheet = MEInventory.getSheet(state, slug);
    if (!sheet) {
      document.getElementById("page-root").innerHTML = '<div class="empty">Sheet not found.</div>';
      return;
    }

    const cfg = categoryConfig(slug);
    document.getElementById("sheet-title").textContent = sheet.name;

    const search = document.getElementById("search");
    const meta = document.getElementById("meta");
    const chips = document.getElementById("category-chips");
    const jump = document.getElementById("category-jump");
    const wrap = document.getElementById("table-wrap");
    const catLabel = document.getElementById("category-label");
    const showCategoryChips = Boolean(chips);

    document.getElementById("sheet-desc").textContent = cfg
      ? showCategoryChips
        ? `Organized by ${cfg.label} (“${cfg.field}”). Search within a category or across All. ${sheet.rows.length} rows · stored in this browser.`
        : `Organized by ${cfg.label} (“${cfg.field}”). ${sheet.rows.length} rows · stored in this browser.`
      : `Searchable inventory from “${sheet.name}”. ${sheet.rows.length} rows · ${sheet.columns.length} columns.`;

    let activeCategory = "All";

    if (catLabel && cfg && showCategoryChips) {
      catLabel.textContent = `Categories · ${cfg.label}`;
      catLabel.hidden = false;
    }

    function filteredRows() {
      const q = (search.value || "").trim().toLowerCase();
      return sheet.rows.filter((row) => {
        if (!rowMatchesSearch(row, sheet.columns, q)) return false;
        if (!cfg || activeCategory === "All") return true;
        return categoryValue(row, cfg) === activeCategory;
      });
    }

    function paintChips(visibleRows) {
      if (!cfg) return;
      const baseRows = sheet.rows.filter((row) =>
        rowMatchesSearch(row, sheet.columns, (search.value || "").trim().toLowerCase()),
      );
      const counts = buildCategoryCounts(baseRows, cfg);
      const total = baseRows.length;

      if (chips) {
        chips.innerHTML =
          `<button type="button" class="cat-chip${activeCategory === "All" ? " active" : ""}" data-cat="All">All <span>${total}</span></button>` +
          counts
            .map(([name, n]) => {
              const active = activeCategory === name ? " active" : "";
              return `<button type="button" class="cat-chip${active}" data-cat="${esc(name)}">${esc(name)} <span>${n}</span></button>`;
            })
            .join("");

        chips.querySelectorAll(".cat-chip").forEach((btn) => {
          btn.onclick = () => {
            activeCategory = btn.dataset.cat;
            paint();
          };
        });
      }

      if (jump) {
        if (activeCategory !== "All" || !counts.length) {
          jump.hidden = true;
          jump.innerHTML = "";
        } else {
          jump.hidden = false;
          jump.innerHTML =
            `<div class="jump-title">Jump to category</div>` +
            counts
              .map(([name, n]) => {
                const id = slugifyCat(name);
                return `<a class="jump-link" href="#${id}"><span>${esc(name)}</span><span class="jump-count">${n}</span></a>`;
              })
              .join("");
        }
      }
    }

    function paint() {
      const rows = filteredRows();
      const q = (search.value || "").trim();

      if (!cfg) {
        meta.textContent = `${rows.length} / ${sheet.rows.length} rows`;
        if (!rows.length) {
          wrap.innerHTML = '<div class="empty">No rows match your search.</div>';
          return;
        }
        wrap.innerHTML = `<table class="data-table">${tableHead(sheet.columns)}<tbody>${renderTableRows(sheet.columns, rows)}</tbody></table>`;
        return;
      }

      paintChips(rows);

      const scope =
        activeCategory === "All"
          ? "all categories"
          : `category “${activeCategory}”`;
      meta.textContent = `${rows.length} shown · ${scope}${q ? " · filtered" : ""}`;

      if (!rows.length) {
        wrap.innerHTML = '<div class="empty">No rows in this category match your search.</div>';
        return;
      }

      if (activeCategory !== "All") {
        wrap.innerHTML = `
          <div class="cat-banner">
            <span class="cat-banner-label">${esc(cfg.label)}</span>
            <strong>${esc(activeCategory)}</strong>
            <span class="cat-banner-count">${rows.length} rows</span>
          </div>
          <table class="data-table">${tableHead(sheet.columns)}<tbody>${renderTableRows(sheet.columns, rows)}</tbody></table>`;
        return;
      }

      const grouped = new Map();
      for (const row of rows) {
        const key = categoryValue(row, cfg);
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(row);
      }
      const order = buildCategoryCounts(rows, cfg).map(([k]) => k);

      wrap.innerHTML = order
        .map((name) => {
          const group = grouped.get(name) || [];
          const id = slugifyCat(name);
          return `
            <section class="cat-section" id="${id}">
              <header class="cat-section-head">
                <div>
                  <span class="cat-banner-label">${esc(cfg.label)}</span>
                  <h2>${esc(name)}</h2>
                </div>
                <span class="cat-banner-count">${group.length} rows</span>
              </header>
              <div class="cat-section-table">
                <table class="data-table">${tableHead(sheet.columns)}<tbody>${renderTableRows(sheet.columns, group)}</tbody></table>
              </div>
            </section>`;
        })
        .join("");
    }

    search.addEventListener("input", paint);
    bindSheetSuggest(search, sheet);
    paint();
  }

  function bindSheetSuggest(search, sheet) {
    let box = document.getElementById("suggest-list");
    if (!box) {
      const wrap = search.parentElement;
      wrap.classList.add("search-box");
      box = document.createElement("div");
      box.id = "suggest-list";
      box.className = "suggest-list";
      box.hidden = true;
      wrap.appendChild(box);
    }
    function hide() {
      box.hidden = true;
      box.innerHTML = "";
    }
    function show() {
      const q = search.value.trim();
      if (q.length < 1 || typeof MESearch === "undefined") {
        hide();
        return;
      }
      const state = { sheets: [sheet] };
      const items = MESearch.suggest(state, q, 7);
      const exact = items.some((item) => MESearch.compact(item.value) === MESearch.compact(q));
      if (!items.length || exact) {
        hide();
        return;
      }
      box.hidden = false;
      box.innerHTML = items
        .map(
          (item) =>
            `<button type="button" class="suggest-item" data-value="${esc(item.value)}"><strong>${esc(item.value)}</strong><span>${esc(item.field)} · ${item.count}</span></button>`,
        )
        .join("");
      box.querySelectorAll(".suggest-item").forEach((btn) => {
        btn.onmousedown = (e) => {
          e.preventDefault();
          search.value = btn.dataset.value;
          hide();
          search.dispatchEvent(new Event("input"));
        };
      });
    }
    search.addEventListener("input", show);
    search.addEventListener("focus", show);
    search.addEventListener("blur", () => setTimeout(hide, 120));
  }

  function initAdminPage() {
    let state = renderNav("admin");
    let sheetSlug = state.sheets[0]?.slug || "";
    let selectedId = null;
    let form = {};

    const sheetSelect = document.getElementById("sheet-select");
    const filter = document.getElementById("filter");
    const rowPick = document.getElementById("row-pick");
    const formRoot = document.getElementById("form-root");
    const formTitle = document.getElementById("form-title");
    const statusEl = document.getElementById("status");
    const catHint = document.getElementById("admin-cat-hint");

    function setStatus(msg, isError) {
      statusEl.textContent = msg || "";
      statusEl.classList.toggle("error", !!isError);
    }

    function currentSheet() {
      return MEInventory.getSheet(state, sheetSlug);
    }

    function updateCatHint() {
      if (!catHint) return;
      const cfg = categoryConfig(sheetSlug);
      if (!cfg) {
        catHint.textContent = "";
        return;
      }
      catHint.textContent = `Sheet categories use “${cfg.field}” (${cfg.label}). After you save, sheet pages regroup from localStorage.`;
    }

    function refreshSheetSelect() {
      sheetSelect.innerHTML = state.sheets
        .map(
          (s) =>
            `<option value="${esc(s.slug)}" ${s.slug === sheetSlug ? "selected" : ""}>${esc(s.name)} (${s.rows.length})</option>`,
        )
        .join("");
    }

    function blankForm(columns) {
      const out = {};
      for (const c of columns) out[c] = "";
      return out;
    }

    function renderForm() {
      const sheet = currentSheet();
      if (!sheet) return;
      formTitle.textContent = selectedId == null ? "Add row" : `Edit row #${selectedId}`;
      if (!Object.keys(form).length) {
        formRoot.innerHTML = '<div class="empty">Select a row or click New row.</div>';
        return;
      }
      const cfg = categoryConfig(sheet.slug);
      formRoot.innerHTML =
        sheet.columns
          .map((col) => {
            const isCat = cfg && col === cfg.field;
            return `<div class="field${isCat ? " field-category" : ""}"><label for="f-${esc(col)}">${esc(col)}${isCat ? " · category" : ""}</label>
            <input id="f-${esc(col)}" data-col="${esc(col)}" value="${esc(form[col] ?? "")}" /></div>`;
          })
          .join("") +
        `<div class="actions">
          <button type="button" class="btn btn-primary" id="btn-save">${selectedId == null ? "Add row" : "Save changes"}</button>
          ${selectedId != null ? '<button type="button" class="btn btn-danger" id="btn-delete">Delete</button>' : ""}
          <button type="button" class="btn btn-secondary" id="btn-clear">Clear</button>
        </div>`;

      formRoot.querySelectorAll("input[data-col]").forEach((input) => {
        input.addEventListener("input", () => {
          form[input.dataset.col] = input.value;
        });
      });
      document.getElementById("btn-save").onclick = save;
      const del = document.getElementById("btn-delete");
      if (del) del.onclick = remove;
      document.getElementById("btn-clear").onclick = () => {
        selectedId = null;
        form = {};
        setStatus("");
        renderForm();
      };
    }

    function renderPicker() {
      const sheet = currentSheet();
      if (!sheet) return;
      const cfg = categoryConfig(sheet.slug);
      const q = (filter.value || "").trim().toLowerCase();
      let rows = [...sheet.rows].reverse();
      if (q) {
        rows = rows.filter((row) =>
          sheet.columns.some((c) => String(row.data[c] ?? "").toLowerCase().includes(q)),
        );
      }
      if (!rows.length) {
        rowPick.innerHTML = '<div class="empty">No rows.</div>';
        return;
      }
      rowPick.innerHTML = rows
        .map((row) => {
          const preview = sheet.columns
            .slice(0, 3)
            .map((c) => row.data[c] || "—")
            .join(" · ");
          const cat = cfg ? categoryValue(row, cfg) : "";
          const active = selectedId === row.id ? " active" : "";
          const catBit = cfg ? `<span class="pick-cat">${esc(cat)}</span>` : "";
          return `<button type="button" class="${active.trim()}" data-id="${row.id}"><strong>#${row.id}</strong> ${catBit} — ${esc(preview)}</button>`;
        })
        .join("");
      rowPick.querySelectorAll("button[data-id]").forEach((btn) => {
        btn.onclick = () => {
          const id = Number(btn.dataset.id);
          const row = sheet.rows.find((r) => r.id === id);
          if (!row) return;
          selectedId = id;
          form = blankForm(sheet.columns);
          for (const c of sheet.columns) form[c] = row.data[c] ?? "";
          setStatus(`Editing row #${id}`);
          renderPicker();
          renderForm();
        };
      });
    }

    function save() {
      const sheet = currentSheet();
      if (!sheet) return;
      try {
        const id = MEInventory.upsertRow(state, sheet.slug, selectedId, form);
        state = MEInventory.load();
        sheetSlug = sheet.slug;
        renderNav("admin");
        refreshSheetSelect();
        updateCatHint();
        if (selectedId == null) {
          selectedId = null;
          form = blankForm(sheet.columns);
          setStatus("Row added. Categories on sheet pages will refresh from localStorage.");
        } else {
          selectedId = id;
          setStatus(`Row #${id} updated.`);
        }
        renderPicker();
        renderForm();
      } catch (e) {
        setStatus(e.message || "Save failed", true);
      }
    }

    function remove() {
      const sheet = currentSheet();
      if (!sheet || selectedId == null) return;
      if (!confirm(`Delete row #${selectedId}?`)) return;
      try {
        MEInventory.deleteRow(state, sheet.slug, selectedId);
        state = MEInventory.load();
        selectedId = null;
        form = {};
        setStatus("Row deleted.");
        renderNav("admin");
        refreshSheetSelect();
        updateCatHint();
        renderPicker();
        renderForm();
      } catch (e) {
        setStatus(e.message || "Delete failed", true);
      }
    }

    sheetSelect.onchange = () => {
      sheetSlug = sheetSelect.value;
      selectedId = null;
      form = {};
      setStatus("");
      filter.value = "";
      updateCatHint();
      renderPicker();
      renderForm();
    };
    filter.oninput = renderPicker;
    document.getElementById("btn-new").onclick = () => {
      const sheet = currentSheet();
      selectedId = null;
      form = blankForm(sheet.columns);
      setStatus("Fill the fields, then add the row.");
      renderForm();
      renderPicker();
    };
    document.getElementById("btn-reset").onclick = () => {
      if (!confirm("Reset all sheets to the original Excel seed? This clears local edits.")) return;
      state = MEInventory.resetToSeed();
      sheetSlug = state.sheets[0]?.slug || "";
      selectedId = null;
      form = {};
      setStatus("Reset to seed data.");
      renderNav("admin");
      refreshSheetSelect();
      updateCatHint();
      renderPicker();
      renderForm();
    };

    refreshSheetSelect();
    updateCatHint();
    renderPicker();
    renderForm();
  }

  function sheetPageHref(slug) {
    return pathPrefix() + "sheets/" + slug + ".html";
  }

  function highlight(text, query) {
    const raw = String(text ?? "");
    const q = String(query ?? "").trim();
    if (!q) return esc(raw);
    const i = raw.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(raw);
    return esc(raw.slice(0, i)) + "<mark>" + esc(raw.slice(i, i + q.length)) + "</mark>" + esc(raw.slice(i + q.length));
  }

  function initSearchPage() {
    const state = renderNav("search");
    const input = document.getElementById("global-search");
    const suggestBox = document.getElementById("global-suggest");
    const results = document.getElementById("search-results");
    const meta = document.getElementById("search-meta");

    function paintSuggest() {
      const q = input.value.trim();
      if (!q) {
        suggestBox.hidden = true;
        suggestBox.innerHTML = "";
        return;
      }
      const items = MESearch.suggest(state, q, 8);
      const exact = items.some((item) => MESearch.compact(item.value) === MESearch.compact(q));
      if (!items.length || exact) {
        suggestBox.hidden = true;
        suggestBox.innerHTML = "";
        return;
      }
      suggestBox.hidden = false;
      suggestBox.innerHTML = items
        .map(
          (item) =>
            `<button type="button" class="suggest-item" data-value="${esc(item.value)}"><strong>${esc(item.value)}</strong><span>${esc(item.field)} · ${item.count} · ${esc(item.sheets.join(", "))}</span></button>`,
        )
        .join("");
      suggestBox.querySelectorAll(".suggest-item").forEach((btn) => {
        btn.onmousedown = (e) => {
          e.preventDefault();
          input.value = btn.dataset.value;
          suggestBox.hidden = true;
          paintResults();
        };
      });
    }

    function paintResults() {
      const q = input.value.trim();
      if (!q) {
        meta.textContent = "Type a model, article number, make, IP, or machine name.";
        results.innerHTML = '<div class="empty">Suggestions appear as you type. Search is local matching only.</div>';
        return;
      }
      const hits = MESearch.search(state, q, { minScore: 40, limit: 60 });
      meta.textContent = hits.length + " result(s) for “" + q + "”";
      if (!hits.length) {
        const near = MESearch.suggest(state, q, 6);
        results.innerHTML =
          '<div class="empty">No inventory rows matched.</div>' +
          (near.length
            ? '<div class="near-list"><div class="jump-title">Did you mean</div>' +
              near
                .map((s) => `<button type="button" class="cat-chip" data-value="${esc(s.value)}">${esc(s.value)}</button>`)
                .join("") +
              "</div>"
            : "");
        results.querySelectorAll(".cat-chip").forEach((btn) => {
          btn.onclick = () => {
            input.value = btn.dataset.value;
            paintResults();
          };
        });
        return;
      }
      results.innerHTML = hits
        .map((hit) => {
          const preview = MESearch.previewRow(hit.sheet, hit.row, q);
          return `<article class="hit-card">
            <div class="hit-top">
              <span class="pick-cat">${esc(hit.sheet.name)}</span>
              <a class="hit-open" href="${sheetPageHref(hit.sheet.slug)}">Open sheet</a>
            </div>
            <strong>${highlight(preview, q)}</strong>
            <p class="hit-detail">${highlight(
              Object.entries(hit.row.data)
                .filter(([, v]) => v)
                .slice(0, 8)
                .map(([k, v]) => k + ": " + v)
                .join(" · "),
              q,
            )}</p>
          </article>`;
        })
        .join("");
    }

    input.addEventListener("input", () => {
      paintSuggest();
      paintResults();
    });
    input.addEventListener("focus", paintSuggest);
    input.addEventListener("blur", () => setTimeout(() => { suggestBox.hidden = true; }, 120));
    paintResults();
    input.focus();
  }

  function initChatPage() {
    const state = renderNav("ask");
    const log = document.getElementById("chat-log");
    const form = document.getElementById("chat-form");
    const input = document.getElementById("chat-input");
    const chips = document.getElementById("chat-examples");

    function addBubble(role, text, extraHtml) {
      const el = document.createElement("div");
      el.className = "chat-bubble " + role;
      el.innerHTML = "<pre>" + esc(text) + "</pre>" + (extraHtml || "");
      log.appendChild(el);
      log.scrollTop = log.scrollHeight;
    }

    function ask(message) {
      addBubble("user", message);
      const reply = MESearch.answer(MEInventory.load(), message);
      let extra = "";
      if (reply.hits && reply.hits.length) {
        extra =
          '<div class="chat-hits">' +
          reply.hits
            .slice(0, 6)
            .map(
              (hit) =>
                `<a class="chat-hit" href="${sheetPageHref(hit.sheet.slug)}">${esc(hit.sheet.name)} · ${esc(MESearch.previewRow(hit.sheet, hit.row, reply.query))}</a>`,
            )
            .join("") +
          "</div>";
      } else if (reply.suggestions && reply.suggestions.length) {
        extra =
          '<div class="chat-hits">' +
          reply.suggestions
            .map((s) => `<button type="button" class="cat-chip" data-q="${esc(s.value)}">${esc(s.value)}</button>`)
            .join("") +
          "</div>";
      }
      addBubble("bot", reply.text, extra);
      log.querySelectorAll(".cat-chip[data-q]").forEach((btn) => {
        btn.onclick = () => ask("Do we have " + btn.dataset.q + "?");
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const msg = input.value.trim();
      if (!msg) return;
      input.value = "";
      ask(msg);
    });

    if (chips) {
      chips.querySelectorAll("[data-q]").forEach((btn) => {
        btn.onclick = () => ask(btn.dataset.q);
      });
    }

    addBubble(
      "bot",
      "Ask whether a spec is already in inventory. I match model, article number, make, type, and IP with local rules — no language model.",
    );
  }

  function initVisualizePage() {
    const state = renderNav("visualize");
    const root = document.getElementById("viz-root");
    const meta = document.getElementById("viz-meta");
    if (!root) return;

    const sheets = state.sheets.slice().sort((a, b) => a.sort_order - b.sort_order);
    const totalRows = sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0);
    if (meta) meta.textContent = `${sheets.length} sheets · ${totalRows} rows`;

    root.innerHTML = sheets
      .map((sheet) => {
        const cfg = categoryConfig(sheet.slug);
        const counts = cfg
          ? buildCategoryCounts(sheet.rows, cfg)
          : [["All rows", sheet.rows.length]];
        const max = Math.max(...counts.map(([, n]) => n), 1);
        const bars = counts
          .map(([name, n]) => {
            const pct = Math.max(4, Math.round((n / max) * 100));
            const rawShare = sheet.rows.length ? (n / sheet.rows.length) * 100 : 0;
            const share = n > 0 && rawShare < 1 ? "<1" : String(Math.round(rawShare));
            const href = cfg
              ? `${sheetPageHref(sheet.slug)}#${slugifyCat(name)}`
              : sheetPageHref(sheet.slug);
            return `
              <a class="viz-bar" href="${href}">
                <span class="viz-bar-label">${esc(name)}</span>
                <span class="viz-bar-track" aria-hidden="true"><span class="viz-bar-fill" style="width:${pct}%"></span></span>
                <span class="viz-bar-count">${n}<small>${share}%</small></span>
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
              <a class="hit-open" href="${sheetPageHref(sheet.slug)}">Open sheet</a>
            </header>
            <p class="viz-card-meta">${sheet.rows.length} rows · ${counts.length} categories</p>
            <div class="viz-bars">${bars}</div>
          </section>`;
      })
      .join("");
  }

  window.MEApp = { initSheetPage, initAdminPage, initSearchPage, initChatPage, initVisualizePage, renderNav };
})();
