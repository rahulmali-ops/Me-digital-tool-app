(function (global) {
  const STORAGE_KEY = 'me-digital-inventory-v1';

  function cloneSeed() {
    const seed = global.ME_SEED;
    if (!seed || !Array.isArray(seed.sheets)) {
      throw new Error('Seed data missing. Ensure js/seed-data.js is loaded.');
    }
    let nextId = 1;
    const sheets = seed.sheets.map((s) => {
      const rows = (s.rows || []).map((data) => ({ id: nextId++, data: { ...data } }));
      return {
        id: s.id,
        name: s.name,
        slug: s.slug,
        columns: [...s.columns],
        sort_order: s.sort_order,
        rows,
      };
    });
    return { version: 1, nextId, sheets };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length) {
          return parsed;
        }
      }
    } catch (_) {}
    const fresh = cloneSeed();
    save(fresh);
    return fresh;
  }

  function save(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function resetToSeed() {
    const fresh = cloneSeed();
    save(fresh);
    return fresh;
  }

  function getSheet(state, slug) {
    return state.sheets.find((s) => s.slug === slug) || null;
  }

  function upsertRow(state, slug, rowId, data) {
    const sheet = getSheet(state, slug);
    if (!sheet) throw new Error('Sheet not found');
    const normalized = {};
    for (const col of sheet.columns) {
      normalized[col] = data[col] == null ? '' : String(data[col]);
    }
    if (rowId == null) {
      const id = state.nextId++;
      sheet.rows.push({ id, data: normalized });
      save(state);
      return id;
    }
    const row = sheet.rows.find((r) => r.id === rowId);
    if (!row) throw new Error('Row not found');
    row.data = normalized;
    save(state);
    return rowId;
  }

  function deleteRow(state, slug, rowId) {
    const sheet = getSheet(state, slug);
    if (!sheet) throw new Error('Sheet not found');
    const before = sheet.rows.length;
    sheet.rows = sheet.rows.filter((r) => r.id !== rowId);
    if (sheet.rows.length === before) throw new Error('Row not found');
    save(state);
  }

  global.MEInventory = {
    STORAGE_KEY,
    load,
    save,
    resetToSeed,
    getSheet,
    upsertRow,
    deleteRow,
    cloneSeed,
  };
})(window);
