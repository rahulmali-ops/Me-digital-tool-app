/* Algorithmic inventory search + availability answers. No LLM. */
(function (global) {
  const SUGGEST_FIELDS = [
    "Model",
    "Model Number",
    "Article Number",
    "Make",
    "Equipment Type",
    "Machine Name",
    "MACHINE NAME",
    "Series",
    "IP Address",
    "MAC Address",
    "Description",
    "LINE Name",
    "Line Name",
    "STATION NO",
  ];

  const STOP = new Set([
    "a", "an", "the", "is", "are", "do", "does", "did", "we", "i", "you", "our",
    "have", "has", "had", "any", "this", "that", "these", "those", "of", "on",
    "in", "for", "to", "from", "with", "at", "by", "or", "and", "if", "can",
    "could", "would", "please", "check", "tell", "me", "my", "be", "it", "its",
    "available", "availability", "exist", "exists", "existing", "present",
    "stock", "inventory", "list", "listed", "find", "search", "look", "looking",
    "spec", "specs", "specification", "specifications", "tool", "tools", "item",
    "items", "part", "parts", "equipment", "device", "devices", "unit", "units",
    "add", "adding", "new", "want", "need", "needed", "show", "what", "which",
    "where", "how", "many", "much", "there", "also", "already", "still", "got",
    "get", "about", "like", "using", "use", "used", "able", "possible",
  ]);

  function compact(value) {
    return String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  }

  function tokens(value) {
    return String(value ?? "")
      .toLowerCase()
      .split(/[^a-z0-9.]+/)
      .filter((t) => t && t !== ".");
  }

  function normalizeQuery(value) {
    return String(value ?? "").trim().toLowerCase();
  }

  function rowBlob(row) {
    return Object.values(row.data || {})
      .map((v) => String(v ?? ""))
      .join(" ");
  }

  function matchTokens(query) {
    return tokens(query).filter((t) => t.length >= 2 || /^[efg]$/.test(t) || /^\d+$/.test(t));
  }

  function tokenHits(token, hay) {
    const t = String(token);
    const tc = compact(t);
    const hayL = String(hay ?? "").toLowerCase();
    const hC = compact(hay);
    if (!tc) return false;
    if (hayL.includes(t)) return true;
    if (hC.includes(tc)) return true;
    return tokens(hay).some((ht) => ht === t || ht.startsWith(t));
  }

  function allTokensPresent(query, haystack) {
    const qTokens = matchTokens(query);
    if (!qTokens.length) return compact(query).length > 0 && compact(haystack).includes(compact(query));
    return qTokens.every((t) => tokenHits(t, haystack));
  }

  function scoreMatch(query, haystack) {
    const q = normalizeQuery(query);
    if (!q) return 0;
    const hay = String(haystack ?? "");
    const hayL = hay.toLowerCase();
    const qC = compact(q);
    const hC = compact(hay);
    if (!qC) return 0;
    if (!allTokensPresent(q, hay)) return 0;

    let score = 0;
    if (hC === qC) score += 120;
    else if (hC.startsWith(qC)) score += 90;
    else if (hC.includes(qC)) score += 70;
    if (hayL.includes(q)) score += 40;

    const qTokens = matchTokens(q);
    if (qTokens.length) score += 50;
    return score;
  }

  function flatten(state) {
    const rows = [];
    for (const sheet of state.sheets || []) {
      for (const row of sheet.rows || []) {
        rows.push({
          sheet,
          row,
          blob: rowBlob(row),
          compactBlob: compact(rowBlob(row)),
        });
      }
    }
    return rows;
  }

  function uniqueValues(state) {
    const map = new Map();
    for (const sheet of state.sheets || []) {
      for (const row of sheet.rows || []) {
        for (const col of sheet.columns || []) {
          const raw = row.data[col];
          const value = raw == null ? "" : String(raw).trim();
          if (!value || value === "-" || value === "(blank)") continue;
          if (!SUGGEST_FIELDS.includes(col) && col !== "Remarks") continue;
          const key = col + "\0" + value;
          let entry = map.get(key);
          if (!entry) {
            entry = { value, field: col, sheets: new Set(), count: 0 };
            map.set(key, entry);
          }
          entry.count += 1;
          entry.sheets.add(sheet.name);
        }
      }
    }
    return [...map.values()];
  }

  function suggest(state, query, limit) {
    const q = normalizeQuery(query);
    const max = limit || 8;
    if (q.length < 1) return [];
    const qC = compact(q);
    const scored = [];
    for (const item of uniqueValues(state)) {
      const score = scoreMatch(q, item.value);
      if (score <= 0) continue;
      const vC = compact(item.value);
      let rank = score;
      if (vC.startsWith(qC)) rank += 25;
      if (item.field === "Model" || item.field === "Model Number" || item.field === "Article Number") {
        rank += 8;
      }
      scored.push({ ...item, sheets: [...item.sheets], score: rank });
    }
    scored.sort((a, b) => b.score - a.score || b.count - a.count || a.value.localeCompare(b.value));
    const seen = new Set();
    const out = [];
    for (const item of scored) {
      const k = compact(item.value);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= max) break;
    }
    return out;
  }

  function search(state, query, options) {
    const q = normalizeQuery(query);
    const opts = options || {};
    const minScore = opts.minScore == null ? 35 : opts.minScore;
    const limit = opts.limit == null ? 40 : opts.limit;
    if (!q) return [];
    const hits = [];
    for (const item of flatten(state)) {
      if (!allTokensPresent(q, item.blob)) continue;
      const score = scoreMatch(q, item.blob);
      if (score < minScore) continue;
      hits.push({
        sheet: item.sheet,
        row: item.row,
        score,
      });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  function extractQuery(message) {
    const raw = String(message ?? "").trim();
    if (!raw) return "";
    let text = raw
      .replace(/[?!.]+$/g, "")
      .replace(
        /^(can we|could we|do we|does|is there|are there|have we|please|tell me|check if|check whether)\s+/i,
        "",
      )
      .replace(/^(add|have|got|find|search|look for|look up)\s+/i, "")
      .trim();
    const kept = tokens(text).filter((t) => !STOP.has(t));
    return kept.join(" ") || text;
  }

  function intentOf(message) {
    const m = String(message ?? "").toLowerCase();
    if (!m.trim()) return "empty";
    if (/^(help|hi|hello|hey)\b/.test(m) || m.includes("what can you")) return "help";
    if (/\b(how many|count|total)\b/.test(m)) return "count";
    if (/\b(where|which line|which sheet|located|location)\b/.test(m)) return "where";
    if (
      /\b(do we have|have we got|is .+ available|available|in stock|in inventory|exist|can we add|could we add|spec)\b/.test(
        m,
      )
    ) {
      return "availability";
    }
    return "search";
  }

  function previewRow(sheet, row, query) {
    const cols = sheet.columns || [];
    const bits = [];
    const used = new Set();
    const q = normalizeQuery(query || "");
    if (q) {
      for (const col of cols) {
        const val = row.data[col];
        if (!val) continue;
        if (scoreMatch(q, val) > 0 || allTokensPresent(q, val) || compact(val).includes(compact(q))) {
          bits.push(val);
          used.add(col);
          if (bits.length >= 3) break;
        }
      }
    }
    const prefer = [
      "Model",
      "Model Number",
      "Article Number",
      "Make",
      "Equipment Type",
      "MACHINE NAME",
      "Machine Name",
      "Line Name",
      "LINE Name",
      "IP Address",
    ];
    for (const col of prefer) {
      if (bits.length >= 4) break;
      if (used.has(col)) continue;
      if (cols.includes(col) && row.data[col]) {
        bits.push(row.data[col]);
        used.add(col);
      }
    }
    if (!bits.length) {
      for (const col of cols.slice(0, 4)) {
        if (row.data[col]) bits.push(row.data[col]);
      }
    }
    return bits.join(" · ");
  }

  function groupHits(hits) {
    const groups = new Map();
    for (const hit of hits) {
      const key = hit.sheet.name;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(hit);
    }
    return groups;
  }

  function uniqueFieldValues(state, fields) {
    const set = new Set();
    for (const sheet of state.sheets || []) {
      for (const row of sheet.rows || []) {
        for (const field of fields) {
          const v = row.data[field];
          if (v && String(v).trim() && String(v).trim() !== "-") set.add(String(v).trim());
        }
      }
    }
    return [...set].sort((a, b) => b.length - a.length);
  }

  function detectFilters(state, message) {
    const text = " " + normalizeQuery(message) + " ";
    const filters = {};
    for (const line of uniqueFieldValues(state, ["Line Name", "LINE Name"])) {
      if (text.includes(" " + line.toLowerCase() + " ") || text.includes(line.toLowerCase())) {
        filters.line = line;
        break;
      }
    }
    for (const type of uniqueFieldValues(state, ["Equipment Type", "Summary Type"])) {
      if (type.length < 3) continue;
      if (text.includes(type.toLowerCase())) {
        filters.type = type;
        break;
      }
    }
    for (const series of uniqueFieldValues(state, ["Series"])) {
      if (text.includes(series.toLowerCase())) {
        filters.series = series;
        break;
      }
    }
    return filters;
  }

  function rowField(row, names) {
    for (const name of names) {
      if (row.data[name]) return String(row.data[name]).trim();
    }
    return "";
  }

  function structuredSearch(state, filters, leftover) {
    const hits = [];
    for (const sheet of state.sheets || []) {
      for (const row of sheet.rows || []) {
        if (filters.line) {
          const line = rowField(row, ["Line Name", "LINE Name"]);
          if (line && compact(line) !== compact(filters.line)) continue;
          if (!line) continue;
        }
        if (filters.type) {
          const type = rowField(row, ["Equipment Type", "Summary Type"]);
          const blob = rowBlob(row);
          if (type) {
            if (compact(type) !== compact(filters.type)) continue;
          } else if (!tokenHits(filters.type, blob)) {
            continue;
          }
        }
        if (filters.series) {
          const series = rowField(row, ["Series", "Series / MACHINE NAME"]);
          if (series && compact(series) !== compact(filters.series) && !compact(series).includes(compact(filters.series))) {
            continue;
          }
        }
        if (leftover && !allTokensPresent(leftover, rowBlob(row))) continue;
        hits.push({ sheet, row, score: 100 });
      }
    }
    return hits;
  }

  function leftoverAfterFilters(query, filters) {
    let text = normalizeQuery(query);
    for (const value of Object.values(filters)) {
      text = text.replace(String(value).toLowerCase(), " ");
    }
    return tokens(text)
      .filter((t) => !STOP.has(t))
      .join(" ");
  }

  function answer(state, message) {
    const intent = intentOf(message);
    if (intent === "empty") {
      return {
        intent,
        text: "Ask if a model, article number, make, or IP is in inventory. Example: Do we have CPU 1512SP-1 PN?",
        hits: [],
        suggestions: [],
      };
    }
    if (intent === "help") {
      return {
        intent,
        text:
          "I search the current inventory with matching rules, not an AI model. Ask things like: Do we have Dataman 260? Is 6ES7 214-1AG40-0XB0 available? How many PLC on E Line? Where is RC90?",
        hits: [],
        suggestions: suggest(state, "CPU", 6),
      };
    }

    const query = extractQuery(message);
    const filters = detectFilters(state, message);
    const leftover = leftoverAfterFilters(query, filters);
    const structured = Object.keys(filters).length
      ? structuredSearch(state, filters, leftover)
      : [];
    const hits = structured.length
      ? structured
      : search(state, leftover || query, { minScore: 40, limit: 5000 });
    const close = hits.length ? [] : suggest(state, leftover || query, 6);

    if (!query && !Object.keys(filters).length) {
      return {
        intent,
        text: "I could not pick out a spec from that. Try a model, article number, make, or IP address.",
        hits: [],
        suggestions: [],
      };
    }

    const label = [filters.type, filters.series, filters.line, leftover || (!Object.keys(filters).length ? query : "")]
      .filter(Boolean)
      .join(" · ") || query;

    if (!hits.length) {
      const near = close.length
        ? " Closest matches: " + close.map((s) => s.value + " (" + s.field + ")").join("; ") + "."
        : "";
      return {
        intent,
        query: label,
        available: false,
        text: "Not found. “" + label + "” is not in the current inventory." + near,
        hits: [],
        suggestions: close,
      };
    }

    const groups = groupHits(hits);
    const lines = [];
    if (intent === "count") {
      lines.push("Found " + hits.length + " matching row(s) for “" + label + "”.");
    } else if (intent === "where") {
      lines.push("“" + label + "” appears in " + hits.length + " row(s).");
    } else {
      lines.push(
        "Yes — “" + label + "” is available. " + hits.length + " matching row(s) in inventory.",
      );
    }

    for (const [sheetName, list] of groups) {
      lines.push(sheetName + ": " + list.length + " match(es).");
      for (const hit of list.slice(0, 4)) {
        lines.push("  • " + previewRow(hit.sheet, hit.row, leftover || query));
      }
      if (list.length > 4) lines.push("  • …and " + (list.length - 4) + " more");
    }

    return {
      intent,
      query: label,
      available: true,
      text: lines.join("\n"),
      hits,
      suggestions: suggest(state, query, 5),
    };
  }

  global.MESearch = {
    compact,
    tokens,
    scoreMatch,
    suggest,
    search,
    extractQuery,
    intentOf,
    answer,
    previewRow,
  };
})(window);
