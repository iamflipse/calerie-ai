/* Calerie.ai Local Storage + Offline USDA SQLite Engine (shared by Forkcast & PLSI).
   100% on-device: IndexedDB for user data + sql.js WASM for the 13,602-food USDA database. */
'use strict';
(function (G) {
  const IDB_NAME = 'calerie_local_v1';
  const IDB_STORE = 'kv';
  const USER_KEY = 'user_state_v1';
  const USDA_KEY = 'usda_db_bytes_v1';

  const MICRO_KEYS = [
    'vit_a', 'vit_c', 'vit_d', 'vit_e', 'vit_k', 'b12', 'folate',
    'iron', 'calcium', 'magnesium', 'potassium', 'zinc', 'omega3', 'satfat', 'chol'
  ];

  const DEFAULT_MICRO_TARGETS = {
    vit_a: 900, vit_c: 90, vit_d: 15, vit_e: 15, vit_k: 120, b12: 2.4, folate: 400,
    iron: 8, calcium: 1000, magnesium: 420, potassium: 3400, zinc: 11, omega3: 1.6,
    satfat: 20, chol: 300
  };

  function defaultProfile() {
    return {
      id: 1,
      name: 'Me',
      color: '#FF6B2C',
      onboarded: false,
      sex: 'male',
      dob: '',
      age: 35,
      height_cm: 178,
      weight_kg: 80,
      goal_weight_kg: 76,
      activity: 'moderate',
      goal: 'maintain',
      rate_kg_wk: 0.45,
      diet: 'balanced',
      diet_label: 'Balanced',
      units: { weight: 'lb', height: 'ft' },
      theme: 'dark',
      add_burned: false,
      rollover: false,
      rollover_cap: 200,
      net_carbs: false,
      step_goal: 10000,
      water_goal_ml: 2500,
      track_only: [],
      targets: { kcal: 2200, protein: 150, carbs: 220, fat: 73, fiber: 30, sugar: 36, sodium: 2300 },
      micro_targets: { ...DEFAULT_MICRO_TARGETS },
      reminders: { meals: [], water: { on: false, every_h: 2, from: '09:00', to: '20:00' }, weigh: { on: false, days: [], time: '08:00' }, supps: { on: false, time: '09:00' }, streak: { on: false, time: '20:00' } },
      share: { kcal: false, macros: false, meals: false, micros: false, weight: false, steps: false },
      ai: { provider: 'calerie', api_key: '', model: '', ollama_url: '' },
      share_family: false,
      allow_family_meals: false,
      notify_cheers: false,
      maintenance_kcal: 2200
    };
  }

  function defaultState() {
    return {
      version: 1,
      nextId: 100,
      profile: defaultProfile(),
      meals: [],
      weights: [],
      water: {},       // { 'YYYY-MM-DD': ml }
      exercises: [],
      steps: {},       // { 'YYYY-MM-DD': { steps, kcal, source, ts } }
      daylight: {},    // { 'YYYY-MM-DD': { minutes, source, ts } }
      custom_foods: [],
      supplements: [],
      supplement_log: {}, // { 'YYYY-MM-DD': { [suppId]: bool } }
      body_photos: [],
      labs: [],        // [{ id, day, marker, value, unit, flag, source, status }]
      experiments: [], // [{ id, name, hypothesis, metric, direction, start, end, baseline_days, registered }]
      pubmed_cache: {}, // { queryKey: { ts, items } }
      community: { groups: [], active_group_id: null, identity: null }
    };
  }

  let _idb = null;
  function openIDB() {
    if (_idb) return Promise.resolve(_idb);
    return new Promise((res, rej) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => { _idb = req.result; res(_idb); };
      req.onerror = () => rej(req.error);
    });
  }

  async function idbGet(key) {
    const db = await openIDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const r = tx.objectStore(IDB_STORE).get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  async function idbSet(key, val) {
    const db = await openIDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  let _state = null;
  let _saveTimer = null;

  async function loadState(force = false) {
    if (_state && !force) return _state;
    try {
      const raw = await idbGet(USER_KEY);
      if (raw && typeof raw === 'object') {
        const base = defaultState();
        _state = { ...base, ...raw, profile: { ...base.profile, ...(raw.profile || {}) } };
        if (!_state.profile.micro_targets) _state.profile.micro_targets = { ...DEFAULT_MICRO_TARGETS };
        if (!_state.profile.ai || (_state.profile.ai.provider === 'none' && !_state.profile.ai.api_key && !_state.profile.ai.ollama_url)) {
          _state.profile.ai = { provider: 'calerie', api_key: '', model: '', ollama_url: '' };
        }
        if (!_state.profile.reminders || !Array.isArray(_state.profile.reminders.meals) || !_state.profile.reminders.water) {
          _state.profile.reminders = { meals: [], water: { on: false, every_h: 2, from: '09:00', to: '20:00' }, weigh: { on: false, days: [], time: '08:00' }, supps: { on: false, time: '09:00' }, streak: { on: false, time: '20:00' } };
        }
        if (!_state.profile.share || typeof _state.profile.share !== 'object') {
          _state.profile.share = { kcal: false, macros: false, meals: false, micros: false, weight: false, steps: false };
        }
        if (!_state.profile.units || typeof _state.profile.units !== 'object') {
          _state.profile.units = { weight: 'lb', height: 'ft' };
        }
        if (!_state.community || typeof _state.community !== 'object') {
          _state.community = { groups: [], active_group_id: null, identity: null };
        }
        // Seamless v3.2 -> v3.3 migration from single group to multi-group array
        if (!Array.isArray(_state.community.groups)) {
          _state.community.groups = [];
          if (_state.community.group && _state.community.group.name) {
            const g = {
              id: 'grp_1',
              ..._state.community.group,
              members: _state.community.members || [],
              shared_meals: _state.community.shared_meals || [],
              last_sync: _state.community.last_sync || 0
            };
            _state.community.groups.push(g);
            _state.community.active_group_id = g.id;
          }
          delete _state.community.group;
          delete _state.community.members;
          delete _state.community.shared_meals;
        }
        return _state;
      }
    } catch (e) { console.warn('CalerieDB load error:', e); }
    _state = defaultState();
    await idbSet(USER_KEY, _state);
    return _state;
  }

  async function saveState() {
    if (!_state) return;
    clearTimeout(_saveTimer);
    await idbSet(USER_KEY, _state);
  }

  function nextId() {
    if (!_state) return Date.now();
    _state.nextId = (_state.nextId || 100) + 1;
    return _state.nextId;
  }

  /* ---------- Offline USDA SQLite (sql.js) ---------- */
  let _usdaDb = null;
  let _usdaPromise = null;
  let _usdaStatus = 'idle'; // idle | loading | ready | error
  let _usdaIndex = null;    // lightweight in-memory search index over 13,602 rows for <5ms search

  async function gunzip(arrayBuf) {
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([arrayBuf]).stream().pipeThrough(ds);
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    throw new Error('Browser lacks gzip DecompressionStream');
  }

  function basePath() {
    // Works both from / (Forkcast root) and /plsi/ (embedded PLSI iframe)
    const p = location.pathname;
    if (p.includes('/plsi/')) return '../';
    return './';
  }

  async function loadUsda() {
    if (_usdaDb) return _usdaDb;
    if (_usdaPromise) return _usdaPromise;
    _usdaStatus = 'loading';
    _usdaPromise = (async () => {
      try {
        const bp = basePath();
        if (typeof G.initSqlJs !== 'function') {
          await new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = bp + 'vendor/sql-wasm.js';
            s.onload = res;
            s.onerror = rej;
            document.head.appendChild(s);
          });
        }
        const SQL = await G.initSqlJs({ locateFile: f => bp + 'vendor/' + f });
        let bytes = await idbGet(USDA_KEY);
        if (!bytes || !(bytes instanceof Uint8Array) || bytes.byteLength < 1000000) {
          const resp = await fetch(bp + 'data/usda.db.gz');
          if (!resp.ok) throw new Error('Failed to fetch usda.db.gz (' + resp.status + ')');
          const gz = await resp.arrayBuffer();
          bytes = await gunzip(gz);
          try { await idbSet(USDA_KEY, bytes); } catch (e) { console.warn('Could not cache usda.db in IDB:', e); }
        }
        _usdaDb = new SQL.Database(bytes);
        // Build tiny in-memory search index (13,602 rows -> ~1.5 MB RAM, <4ms instant search)
        const res = _usdaDb.exec('SELECT fdc_id, description, dataset, kcal FROM food');
        if (res.length) {
          _usdaIndex = res[0].values.map(([id, desc, ds, kcal]) => ({
            id,
            desc,
            low: String(desc || '').toLowerCase(),
            ds: ds || '',
            kcal: kcal || 0
          }));
        } else {
          _usdaIndex = [];
        }
        _usdaStatus = 'ready';
        return _usdaDb;
      } catch (e) {
        _usdaStatus = 'error';
        _usdaPromise = null;
        console.error('USDA DB load failed:', e);
        throw e;
      }
    })();
    return _usdaPromise;
  }

  function rowToFood(cols, vals, portions) {
    const o = {};
    cols.forEach((c, i) => { o[c] = vals[i]; });
    const micro = {};
    for (const k of MICRO_KEYS) micro[k] = o[k] != null ? o[k] : null;
    const desc = String(o.description || '');
    const liquid = /\b(milk|juice|water|tea|coffee|soda|cola|beer|wine|broth|soup|smoothie|shake|latte|cappuccino|kombucha|kefir|beverage|drink)\b/i.test(desc);
    return {
      fdc_id: o.fdc_id,
      description: desc,
      dataset: o.dataset || 'USDA',
      category: o.category || '',
      brand: '',
      liquid,
      g_per_ml: liquid ? 1.0 : null,
      kcal: o.kcal || 0,
      protein: o.protein || 0,
      carbs: o.carbs || 0,
      fat: o.fat || 0,
      fiber: o.fiber != null ? o.fiber : null,
      sugar: o.sugar != null ? o.sugar : null,
      sodium: o.sodium != null ? o.sodium : null,
      micro,
      portions: portions || []
    };
  }

  async function getFoodById(fdcId) {
    const db = await loadUsda();
    const r = db.exec('SELECT * FROM food WHERE fdc_id = ?', [Number(fdcId)]);
    if (!r.length || !r[0].values.length) return null;
    const pr = db.exec('SELECT label, grams FROM portion WHERE fdc_id = ? AND grams > 0 ORDER BY grams ASC', [Number(fdcId)]);
    const portions = pr.length ? pr[0].values.map(([label, grams]) => ({ label, grams })) : [];
    return rowToFood(r[0].columns, r[0].values[0], portions);
  }

  const DS_BOOST = { 'Foundation': 4, 'USDA Foundation': 4, 'Survey (FNDDS)': 3, 'USDA Survey (FNDDS)': 3, 'SR Legacy': 2, 'USDA SR Legacy': 2 };

  async function searchFoods(query, limit = 20) {
    await loadUsda();
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/[\s,]+/).filter(Boolean);
    if (!tokens.length) return [];

    const scored = [];
    for (let i = 0; i < _usdaIndex.length; i++) {
      const it = _usdaIndex[i];
      const low = it.low;
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!low.includes(tokens[t])) { ok = false; break; }
      }
      if (!ok) continue;
      let score = DS_BOOST[it.ds] || 1;
      if (low === q) score += 40;
      else if (low.startsWith(q + ',') || low.startsWith(q + ' ')) score += 25;
      else if (low.startsWith(tokens[0])) score += 12;
      // Prefer shorter, cleaner generic descriptions over long restaurant combos
      score -= Math.min(10, low.length / 18);
      if (/\b(raw|uncooked)\b/.test(low) && !/\b(raw|uncooked)\b/.test(q)) score -= 2.5;
      if (/\b(cooked|boiled|baked|grilled|roasted|scrambled|fried)\b/.test(low)) score += 1.5;
      scored.push([score, it.id]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const topIds = scored.slice(0, limit).map(x => x[1]);
    const out = [];
    for (const id of topIds) {
      const f = await getFoodById(id);
      if (f) out.push(f);
    }
    return out;
  }

  async function getAllFoodNutrients(fdcId) {
    const db = await loadUsda();
    const r = db.exec(
      'SELECT n.name, n.unit, fn.amount FROM food_nutrient fn JOIN nutrient n ON n.id = fn.nid WHERE fn.fdc_id = ? ORDER BY n.rank ASC',
      [Number(fdcId)]
    );
    if (!r.length) return [];
    return r[0].values.map(([name, unit, amount]) => ({ name, unit, amount }));
  }

  G.CalerieDB = {
    MICRO_KEYS,
    DEFAULT_MICRO_TARGETS,
    defaultProfile,
    defaultState,
    loadState,
    saveState,
    nextId,
    loadUsda,
    get usdaStatus() { return _usdaStatus; },
    searchFoods,
    getFoodById,
    getAllFoodNutrients,
    idbGet,
    idbSet
  };
})(window);
