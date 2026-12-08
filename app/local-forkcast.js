/* Calerie.ai Offline Forkcast API Router (intercepts /api/* locally on-device).
   Powers both the iPhone PWA and standalone Android APK with 100% real Forkcast UI parity. */
'use strict';
(function (G) {
  const realFetch = G.fetch.bind(G);

  const MICRO_META = [
    ['vit_a', 'Vitamin A', 'µg', 'goal', 'Vitamins'],
    ['vit_c', 'Vitamin C', 'mg', 'goal', 'Vitamins'],
    ['vit_d', 'Vitamin D', 'µg', 'goal', 'Vitamins'],
    ['vit_e', 'Vitamin E', 'mg', 'goal', 'Vitamins'],
    ['vit_k', 'Vitamin K', 'µg', 'goal', 'Vitamins'],
    ['b12', 'Vitamin B12', 'µg', 'goal', 'Vitamins'],
    ['folate', 'Folate', 'µg', 'goal', 'Vitamins'],
    ['iron', 'Iron', 'mg', 'goal', 'Minerals'],
    ['calcium', 'Calcium', 'mg', 'goal', 'Minerals'],
    ['magnesium', 'Magnesium', 'mg', 'goal', 'Minerals'],
    ['potassium', 'Potassium', 'mg', 'goal', 'Minerals'],
    ['zinc', 'Zinc', 'mg', 'goal', 'Minerals'],
    ['omega3', 'Omega-3', 'g', 'goal', 'Fats'],
    ['satfat', 'Saturated fat', 'g', 'limit', 'Fats'],
    ['chol', 'Cholesterol', 'mg', 'limit', 'Fats']
  ];

  const DIET_STYLES = [
    { key: 'balanced', label: 'Balanced', blurb: '30% protein · 40% carbs · 30% fat', protein_pct: 0.30, carbs_pct: 0.40, fat_pct: 0.30, carbs_limit: false, net_carbs: false, track_only: [] },
    { key: 'high_protein', label: 'High protein', blurb: '35% protein · 35% carbs · 30% fat', protein_pct: 0.35, carbs_pct: 0.35, fat_pct: 0.30, carbs_limit: false, net_carbs: false, track_only: [] },
    { key: 'low_carb', label: 'Low carb', blurb: '35% protein · 20% net carbs · 45% fat', protein_pct: 0.35, carbs_pct: 0.20, fat_pct: 0.45, carbs_limit: true, net_carbs: true, track_only: [] },
    { key: 'keto', label: 'Keto', blurb: '25% protein · 5% net carbs · 70% fat', protein_pct: 0.25, carbs_pct: 0.05, fat_pct: 0.70, carbs_limit: true, net_carbs: true, track_only: ['satfat', 'chol'] },
    { key: 'mediterranean', label: 'Mediterranean', blurb: '25% protein · 45% carbs · 30% fat', protein_pct: 0.25, carbs_pct: 0.45, fat_pct: 0.30, carbs_limit: false, net_carbs: false, track_only: [] },
    { key: 'carnivore', label: 'Carnivore', blurb: '45% protein · minimal carbs · 53% fat', protein_pct: 0.45, carbs_pct: 0.02, fat_pct: 0.53, carbs_limit: true, net_carbs: true, track_only: ['fiber', 'sugar', 'satfat', 'chol'] }
  ];

  const EXERCISE_TYPES = [
    { id: 'walk', name: 'Walking', met: 3.5 },
    { id: 'run', name: 'Running', met: 8.5 },
    { id: 'weights', name: 'Weight training', met: 5.0 },
    { id: 'cycle', name: 'Cycling', met: 7.0 },
    { id: 'swim', name: 'Swimming', met: 7.5 },
    { id: 'hiit', name: 'HIIT / Circuits', met: 8.0 },
    { id: 'yoga', name: 'Yoga / Mobility', met: 2.8 },
    { id: 'hike', name: 'Hiking', met: 5.8 }
  ];

  function localToday() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function shiftDay(day, delta) {
    const [y, m, d] = day.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    const p = n => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
  }

  function jsonResp(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  function computePlan(body) {
    const sex = body.sex || 'male';
    const age = Number(body.age) || 35;
    const h = Number(body.height_cm) || 178;
    const w = Number(body.weight_kg) || 80;
    const actMap = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
    const bmr = 10 * w + 6.25 * h - 5 * age + (sex === 'female' ? -161 : 5);
    const tdee = Math.round(bmr * (actMap[body.activity] || 1.55));
    const goal = body.goal || 'maintain';
    const rate = Number(body.rate_kg_wk) || 0.45;
    const delta = Math.round(rate * 7700 / 7);
    const kcal = Math.max(1200, goal === 'lose' ? tdee - delta : goal === 'gain' ? tdee + delta : tdee);
    const style = DIET_STYLES.find(s => s.key === (body.diet || 'balanced')) || DIET_STYLES[0];
    const targets = {
      kcal,
      protein: Math.round((kcal * style.protein_pct) / 4),
      carbs: Math.round((kcal * style.carbs_pct) / 4),
      fat: Math.round((kcal * style.fat_pct) / 9),
      fiber: style.key === 'carnivore' ? 0 : 30,
      sugar: style.key === 'keto' || style.key === 'carnivore' ? 10 : 36,
      sodium: 2300
    };
    return {
      bmr: Math.round(bmr),
      tdee,
      ...targets,
      diet_label: style.label,
      targets,
      net_carbs: style.net_carbs,
      carbs_limit: style.carbs_limit,
      track_only: style.track_only,
      micro_targets: { ...G.CalerieDB.DEFAULT_MICRO_TARGETS }
    };
  }

  function mealTotals(items, servings = 1) {
    const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 };
    for (const it of (items || [])) {
      const q = Number(it.qty != null ? it.qty : 1) || 1;
      for (const k of Object.keys(t)) t[k] += (Number(it[k]) || 0) * q;
    }
    for (const k of Object.keys(t)) {
      t[k] = k === 'kcal' || k === 'sodium' ? Math.round(t[k] * servings) : Math.round(t[k] * servings * 10) / 10;
    }
    return t;
  }

  function dayTotals(state, day) {
    const meals = state.meals.filter(m => m.day === day);
    const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, meals: meals.length };
    for (const m of meals) {
      t.kcal += Number(m.kcal) || 0;
      t.protein += Number(m.protein) || 0;
      t.carbs += Number(m.carbs) || 0;
      t.fat += Number(m.fat) || 0;
      t.fiber += Number(m.fiber) || 0;
      t.sugar += Number(m.sugar) || 0;
      t.sodium += Number(m.sodium) || 0;
    }
    for (const s of suppListForDay(state, day)) {
      if (!s.taken || !s.macros) continue;
      t.kcal += Number(s.macros.kcal) || 0;
      t.protein += Number(s.macros.protein) || 0;
      t.carbs += Number(s.macros.carbs) || 0;
      t.fat += Number(s.macros.fat) || 0;
    }
    t.kcal = Math.round(t.kcal);
    t.protein = Math.round(t.protein * 10) / 10;
    t.carbs = Math.round(t.carbs * 10) / 10;
    t.fat = Math.round(t.fat * 10) / 10;
    t.fiber = Math.round(t.fiber * 10) / 10;
    t.sugar = Math.round(t.sugar * 10) / 10;
    t.sodium = Math.round(t.sodium);
    return t;
  }

  function computeStreak(state, today) {
    const days = new Set(state.meals.map(m => m.day));
    if (!days.size) return { current: 0, best: 0, logged_days: 0 };
    let d = today;
    if (!days.has(d)) d = shiftDay(d, -1);
    let cur = 0;
    while (days.has(d)) { cur++; d = shiftDay(d, -1); }
    const sorted = Array.from(days).sort();
    let best = 0, run = 0, prev = null;
    for (const s of sorted) {
      run = prev && shiftDay(prev, 1) === s ? run + 1 : 1;
      if (run > best) best = run;
      prev = s;
    }
    return { current: cur, best: Math.max(best, cur), logged_days: days.size };
  }

  function daySteps(state, day) {
    const s = state.steps[day];
    if (!s) return { day, steps: 0, kcal: 0, source: 'auto', goal: state.profile.step_goal || 10000 };
    const w = state.profile.weight_kg || 80;
    const kcal = s.kcal != null ? Math.round(s.kcal) : Math.round(s.steps * 0.0005 * w);
    return { day, steps: s.steps || 0, kcal, source: s.source || 'auto', goal: state.profile.step_goal || 10000 };
  }

  function dayBudget(state, day, stepsObj) {
    const p = state.profile;
    const base = (p.targets && p.targets.kcal) || 2200;
    const ex = state.exercises.filter(e => e.day === day).reduce((a, b) => a + (Number(b.kcal) || 0), 0);
    const st = (stepsObj || daySteps(state, day)).kcal || 0;
    const added = p.add_burned ? Math.round(ex + st) : 0;
    return { base, exercise: Math.round(ex), steps_kcal: st, burned: Math.round(ex + st), added_burned: added, rollover: 0, total: base + added };
  }

  function suppListForDay(state, day) {
    const log = state.supplement_log[day] || {};
    return state.supplements.map(s => ({
      ...s,
      taken: log[s.id] !== undefined ? !!log[s.id] : !!s.daily
    }));
  }

  function dayMicros(state, day) {
    const p = state.profile;
    const tg = p.micro_targets || G.CalerieDB.DEFAULT_MICRO_TARGETS;
    const track = p.track_only || [];
    const meals = state.meals.filter(m => m.day === day);
    const supps = suppListForDay(state, day);
    const allItems = [];
    for (const m of meals) {
      const sv = Number(m.servings) || 1;
      for (const it of (m.items || [])) allItems.push({ it, mult: (Number(it.qty) || 1) * sv });
    }
    const nutrients = MICRO_META.map(([key, label, unit, kind, group]) => {
      let food = 0, known = 0;
      for (const { it, mult } of allItems) {
        if (it.micro && it.micro[key] != null) {
          food += Number(it.micro[key]) * mult;
          known++;
        }
      }
      let supp = 0;
      for (const s of supps) {
        if (s.taken && s.micro && s.micro[key] != null) supp += Number(s.micro[key]);
      }
      const total = food + supp;
      const target = tg[key] || 0;
      const isTrack = track.includes(key);
      let status = 'unknown';
      if (known > 0 || supp > 0) {
        if (isTrack) status = 'track';
        else if (kind === 'limit') status = total > target ? 'over' : 'ok';
        else status = total >= target * 0.7 ? 'ok' : 'low';
      }
      return { key, label, unit, kind, group, food, supp, total, target, pct: target ? total / target : null, known, of: allItems.length, status, track_only: isTrack };
    });
    return { day, nutrients, supplements: supps };
  }

  function microSummary(state, day) {
    const out = { ok: 0, low: 0, over: 0, unknown: 0 };
    for (const n of dayMicros(state, day).nutrients) {
      if (out[n.status] != null) out[n.status]++;
    }
    return out;
  }

  async function handleApi(urlStr, init = {}) {
    const state = await G.CalerieDB.loadState();
    const u = new URL(urlStr, location.origin);
    const p = u.pathname;
    const method = (init.method || 'GET').toUpperCase();
    let body = {};
    if (init.body && typeof init.body === 'string') {
      try { body = JSON.parse(init.body); } catch (e) {}
    }

    // Profiles & Auth (single local on-device profile by default)
    if (p === '/api/me') {
      return jsonResp({ id: state.profile.id, name: state.profile.name, color: state.profile.color, pin_set: false });
    }
    if (p === '/api/profiles') {
      return jsonResp({ profiles: [{ id: state.profile.id, name: state.profile.name, color: state.profile.color, pin_set: false }], active: state.profile.id });
    }
    if (p === '/api/profiles/select' || p === '/api/signout') {
      return jsonResp({ ok: true, id: 1 });
    }
    if (p === '/api/profile') {
      if (method === 'PUT' || method === 'POST') {
        const recalc = !!body.recalculate;
        const patch = { ...body };
        delete patch.recalculate;
        const prevTargets = { ...(state.profile.targets || {}) };
        Object.assign(state.profile, patch);
        if (recalc) {
          const pl = computePlan(state.profile);
          state.profile.targets = pl.targets;
          state.profile.net_carbs = pl.net_carbs;
          state.profile.track_only = pl.track_only;
        }
        if (body.targets) state.profile.targets = { ...prevTargets, ...state.profile.targets, ...body.targets };
        if (body.micro_targets) state.profile.micro_targets = { ...state.profile.micro_targets, ...body.micro_targets };
        if (body.ai) state.profile.ai = { ...(state.profile.ai || {}), ...body.ai };
        await G.CalerieDB.saveState();
      }
      return jsonResp(state.profile);
    }

    // Plan & Diet styles
    if (p === '/api/plan') return jsonResp(computePlan(body));
    if (p === '/api/plan/styles') {
      const merged = { ...state.profile, ...(body || {}) };
      const basePlan = computePlan(merged);
      const kcal = (body && body.kcal) || basePlan.targets.kcal || 2200;
      return jsonResp({
        current: state.profile.diet || 'balanced',
        custom_targets: false,
        targets: state.profile.targets,
        styles: DIET_STYLES.map(s => ({
          key: s.key,
          label: s.label,
          blurb: s.blurb,
          kcal,
          protein: Math.round((kcal * s.protein_pct) / 4),
          carbs: Math.round((kcal * s.carbs_pct) / 4),
          fat: Math.round((kcal * s.fat_pct) / 9),
          fiber: s.key === 'carnivore' ? 0 : 30,
          sugar: s.key === 'keto' || s.key === 'carnivore' ? 10 : 36,
          carbs_limit: s.carbs_limit,
          net_carbs: s.net_carbs,
          track_only: s.track_only
        }))
      });
    }

    // Day & Range
    if (p === '/api/day') {
      const day = u.searchParams.get('date') || localToday();
      const meals = state.meals.filter(m => m.day === day).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      const wt = state.weights.find(w => w.day === day);
      const steps = daySteps(state, day);
      const dl = state.daylight[day] || { minutes: 0, source: 'auto' };
      return jsonResp({
        day,
        meals,
        totals: dayTotals(state, day),
        water_ml: state.water[day] || 0,
        weight_kg: wt ? wt.kg : null,
        streak: computeStreak(state, day),
        exercises: state.exercises.filter(e => e.day === day),
        steps,
        daylight: dl,
        budget: dayBudget(state, day, steps),
        micro: microSummary(state, day),
        cheers: [],
        cheers_unseen: 0
      });
    }
    if (p === '/api/range') {
      const start = u.searchParams.get('start') || shiftDay(localToday(), -6);
      const end = u.searchParams.get('end') || localToday();
      const days = {};
      for (const m of state.meals) {
        if (m.day >= start && m.day <= end) {
          if (!days[m.day]) days[m.day] = { kcal: 0, protein: 0, carbs: 0, fat: 0, meals: 0 };
          days[m.day].kcal += Math.round(m.kcal || 0);
          days[m.day].protein = Math.round((days[m.day].protein + (m.protein || 0)) * 10) / 10;
          days[m.day].carbs = Math.round((days[m.day].carbs + (m.carbs || 0)) * 10) / 10;
          days[m.day].fat = Math.round((days[m.day].fat + (m.fat || 0)) * 10) / 10;
          days[m.day].meals++;
        }
      }
      return jsonResp({ days });
    }

    // Meals CRUD
    if (p === '/api/meals' && method === 'POST') {
      const items = body.items || [];
      const servings = Number(body.servings) || 1;
      const t = mealTotals(items, servings);
      const meal = {
        id: G.CalerieDB.nextId(),
        day: body.day || localToday(),
        ts: body.ts || Date.now(),
        name: (body.name || items.slice(0, 3).map(i => i.name).join(', ') || 'Meal').slice(0, 80),
        source: body.source || 'manual',
        photo: body.photo || null,
        servings,
        items,
        ...t,
        health: body.health || null,
        saved: !!body.saved
      };
      state.meals.push(meal);
      await G.CalerieDB.saveState();
      return jsonResp(meal);
    }
    const mealMatch = p.match(/^\/api\/meals\/(\d+)(\/relog)?$/);
    if (mealMatch) {
      const id = Number(mealMatch[1]);
      const isRelog = !!mealMatch[2];
      const idx = state.meals.findIndex(m => m.id === id);
      if (idx === -1) return jsonResp({ detail: 'Meal not found' }, 404);
      if (isRelog && method === 'POST') {
        const orig = state.meals[idx];
        const copy = { ...orig, id: G.CalerieDB.nextId(), day: body.day || localToday(), ts: Date.now(), saved: false };
        state.meals.push(copy);
        await G.CalerieDB.saveState();
        return jsonResp(copy);
      }
      if (method === 'PUT') {
        const items = body.items || state.meals[idx].items;
        const servings = Number(body.servings) || 1;
        const t = mealTotals(items, servings);
        state.meals[idx] = { ...state.meals[idx], ...body, id, items, servings, ...t };
        await G.CalerieDB.saveState();
        return jsonResp(state.meals[idx]);
      }
      if (method === 'DELETE') {
        state.meals.splice(idx, 1);
        await G.CalerieDB.saveState();
        return jsonResp({ ok: true });
      }
    }
    if (p === '/api/saved') return jsonResp({ meals: state.meals.filter(m => m.saved).slice(-30).reverse() });
    if (p === '/api/recent') return jsonResp({ meals: state.meals.slice(-20).reverse() });

    // USDA Food Search & Details (100% offline sql.js)
    if (p === '/api/foods') {
      const q = u.searchParams.get('q') || '';
      const ql = q.trim().toLowerCase();
      const limit = Number(u.searchParams.get('limit')) || 20;
      const custom = ql
        ? (state.custom_foods || []).filter(c => (c.name || '').toLowerCase().includes(ql) || (c.brand || '').toLowerCase().includes(ql)).map(c => ({ ...c, custom: true }))
        : [];
      const foods = await G.CalerieDB.searchFoods(q, limit);
      return jsonResp({ custom, foods, branded: [], query: q });
    }
    const foodMatch = p.match(/^\/api\/foods\/(\d+)$/);
    if (foodMatch) {
      const f = await G.CalerieDB.getFoodById(Number(foodMatch[1]));
      if (!f) return jsonResp({ detail: 'Food not found' }, 404);
      return jsonResp(f);
    }

    // Barcode Lookup (direct Open Food Facts)
    const bcMatch = p.match(/^\/api\/barcode\/(\d+)$/);
    if (bcMatch) {
      try {
        const res = await G.CalerieAI.lookupBarcode(bcMatch[1]);
        return jsonResp(res);
      } catch (e) {
        return jsonResp({ detail: e.message || 'Barcode lookup failed' }, 404);
      }
    }

    // Custom foods
    if (p === '/api/custom-foods') {
      if (method === 'POST') {
        const cf = { ...body, id: G.CalerieDB.nextId() };
        state.custom_foods.push(cf);
        await G.CalerieDB.saveState();
        return jsonResp(cf);
      }
      return jsonResp({ foods: state.custom_foods });
    }
    const cfMatch = p.match(/^\/api\/custom-foods\/(\d+)$/);
    if (cfMatch && method === 'DELETE') {
      state.custom_foods = state.custom_foods.filter(x => x.id !== Number(cfMatch[1]));
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true });
    }

    // AI & Offline Smart "Describe it"
    if (p === '/api/ai/warm' || p === '/api/ai/queue') return jsonResp({ ok: true, ahead: 0 });
    if (p === '/api/ai/status') {
      const ai = state.profile.ai || { provider: 'none' };
      const active = ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url);
      return jsonResp({
        ok: true,
        backend: active ? ai.provider : 'offline-usda',
        model: active ? (ai.model || ai.provider) : 'Local USDA Parser (13,602 foods)',
        loaded: true
      });
    }
    if (p === '/api/analyze/text') {
      const ai = state.profile.ai || { provider: 'none' };
      if (ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url)) {
        try {
          const r = await G.CalerieAI.analyzeMealWithAI(ai, { text: body.text });
          if (r && !r.empty) return jsonResp(r);
        } catch (e) { console.warn('AI text fallback to offline parser:', e); }
      }
      const res = await G.CalerieAI.parseMealTextOffline(body.text || '');
      return jsonResp(res);
    }
    if (p === '/api/analyze/supplement') {
      const ai = state.profile.ai || { provider: 'none' };
      if (ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url)) {
        try {
          const r = await G.CalerieAI.analyzeSupplementWithAI(ai, body.image);
          if (r) return jsonResp(r);
        } catch (e) { console.warn('AI supplement fallback to offline OCR:', e); }
      }
      try {
        const r = await G.CalerieAI.analyzeSupplementOfflineOcr(body.image);
        return jsonResp(r);
      } catch (e) {
        return jsonResp({
          name: '', brand: '', serving_label: '1 serving', micro: {}, other: [],
          photo: body.image || null, model: 'Photo attached', ms: 0,
          notes: ['Offline OCR could not read that image (' + e.message + '). Photo attached below so you can enter numbers directly.']
        });
      }
    }
    if (p === '/api/analyze/label') {
      const ai = state.profile.ai || { provider: 'none' };
      if (ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url)) {
        try {
          const r = await G.CalerieAI.analyzeLabelWithAI(ai, body.image);
          if (r) return jsonResp(r);
        } catch (e) { console.warn('AI label fallback to offline OCR:', e); }
      }
      try {
        const r = await G.CalerieAI.analyzeLabelOfflineOcr(body.image);
        return jsonResp(r);
      } catch (e) {
        return jsonResp({
          name: '', brand: '', serving_label: '1 serving', grams: 100, servings_per_container: null,
          kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, sugar: null, sodium: null, micro: {},
          photo: body.image || null, model: 'Photo attached', ms: 0,
          notes: ['Offline OCR could not read that image (' + e.message + '). Enter the numbers from the panel below.']
        });
      }
    }
    if (p === '/api/analyze/photo') {
      const ai = state.profile.ai || { provider: 'none' };
      if (!ai.provider || ai.provider === 'none' || (!ai.api_key && !ai.ollama_url)) {
        return jsonResp({
          detail: 'Photo scanning needs an AI key or home Ollama URL in Settings → AI Provider (or use Barcode, Search, or Describe it offline).'
        }, 400);
      }
      try {
        const r = await G.CalerieAI.analyzeMealWithAI(ai, { image: body.image });
        return jsonResp(r || { empty: true, items: [] });
      } catch (e) {
        return jsonResp({ detail: e.message || 'AI photo analysis failed' }, 500);
      }
    }

    // Nutrients & Supplements
    if (p === '/api/nutrients') {
      const day = u.searchParams.get('date') || localToday();
      return jsonResp(dayMicros(state, day));
    }
    if (p === '/api/nutrients/week') {
      const end = u.searchParams.get('end') || localToday();
      const days = [];
      for (let i = 6; i >= 0; i--) days.push(dayMicros(state, shiftDay(end, -i)));
      const nutrients = MICRO_META.map(([key, label, unit, kind, group], idx) => {
        const avgFood = days.reduce((a, d) => a + d.nutrients[idx].food, 0) / 7;
        const avgSupp = days.reduce((a, d) => a + d.nutrients[idx].supp, 0) / 7;
        const target = days[6].nutrients[idx].target;
        return { key, label, unit, kind, group, food: avgFood, supp: avgSupp, total: avgFood + avgSupp, target, pct: target ? (avgFood + avgSupp) / target : null };
      });
      return jsonResp({ end, nutrients });
    }
    if (p === '/api/supplements') {
      if (method === 'POST') {
        const s = { ...body, id: G.CalerieDB.nextId() };
        state.supplements.push(s);
        await G.CalerieDB.saveState();
        return jsonResp(s);
      }
      return jsonResp({ supplements: suppListForDay(state, u.searchParams.get('date') || localToday()) });
    }
    const suppMatch = p.match(/^\/api\/supplements\/(\d+)(\/taken)?$/);
    if (suppMatch) {
      const sid = Number(suppMatch[1]);
      if (suppMatch[2] && method === 'POST') {
        const day = body.day || localToday();
        if (!state.supplement_log[day]) state.supplement_log[day] = {};
        state.supplement_log[day][sid] = !!body.taken;
        await G.CalerieDB.saveState();
        return jsonResp({ ok: true });
      }
      const idx = state.supplements.findIndex(x => x.id === sid);
      if (idx === -1) return jsonResp({ detail: 'Supplement not found' }, 404);
      if (method === 'PUT') {
        state.supplements[idx] = { ...state.supplements[idx], ...body, id: sid };
        await G.CalerieDB.saveState();
        return jsonResp(state.supplements[idx]);
      }
      if (method === 'DELETE') {
        state.supplements.splice(idx, 1);
        await G.CalerieDB.saveState();
        return jsonResp({ ok: true });
      }
    }

    // Steps, Daylight, Weight, Water, Exercise
    if (p === '/api/steps' && method === 'POST') {
      const day = body.day || localToday();
      state.steps[day] = { steps: Number(body.steps) || 0, kcal: body.kcal != null ? Number(body.kcal) : null, source: body.source || 'auto', ts: Date.now() };
      await G.CalerieDB.saveState();
      return jsonResp(daySteps(state, day));
    }
    if (p === '/api/daylight' && method === 'POST') {
      const day = body.day || localToday();
      state.daylight[day] = { minutes: Number(body.minutes) || 0, source: body.source || 'sensor', ts: Date.now() };
      await G.CalerieDB.saveState();
      return jsonResp(state.daylight[day]);
    }
    if (p === '/api/weight' && method === 'POST') {
      const day = body.day || localToday();
      const kg = Number(body.kg);
      const idx = state.weights.findIndex(w => w.day === day);
      if (idx >= 0) state.weights[idx] = { day, kg, ts: Date.now() };
      else state.weights.push({ day, kg, ts: Date.now() });
      state.weights.sort((a, b) => a.day.localeCompare(b.day));
      state.profile.weight_kg = kg;
      await G.CalerieDB.saveState();
      return jsonResp({ day, kg });
    }
    const wtDel = p.match(/^\/api\/weight\/(.+)$/);
    if (wtDel && method === 'DELETE') {
      state.weights = state.weights.filter(w => w.day !== wtDel[1]);
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true });
    }
    if (p === '/api/water' && method === 'POST') {
      const day = body.day || localToday();
      state.water[day] = Math.max(0, Number(body.ml) || 0);
      await G.CalerieDB.saveState();
      return jsonResp({ day, ml: state.water[day] });
    }
    if (p === '/api/exercise/types') return jsonResp({ types: EXERCISE_TYPES });
    if (p === '/api/exercise' && method === 'POST') {
      const ex = { id: G.CalerieDB.nextId(), day: body.day || localToday(), ts: Date.now(), name: body.name || 'Exercise', minutes: Number(body.minutes) || 30, kcal: Number(body.kcal) || 150, type: body.type || 'walk' };
      state.exercises.push(ex);
      await G.CalerieDB.saveState();
      return jsonResp(ex);
    }
    const exDel = p.match(/^\/api\/exercise\/(\d+)$/);
    if (exDel && method === 'DELETE') {
      state.exercises = state.exercises.filter(e => e.id !== Number(exDel[1]));
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true });
    }

    // Progress
    if (p === '/api/progress') {
      const today = u.searchParams.get('today') || localToday();
      const byDay = {};
      for (const m of state.meals) {
        if (!byDay[m.day]) byDay[m.day] = { day: m.day, kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, meals: 0 };
        byDay[m.day].kcal += Math.round(m.kcal || 0);
        byDay[m.day].protein = Math.round((byDay[m.day].protein + (m.protein || 0)) * 10) / 10;
        byDay[m.day].carbs = Math.round((byDay[m.day].carbs + (m.carbs || 0)) * 10) / 10;
        byDay[m.day].fat = Math.round((byDay[m.day].fat + (m.fat || 0)) * 10) / 10;
        byDay[m.day].fiber = Math.round((byDay[m.day].fiber + (m.fiber || 0)) * 10) / 10;
        byDay[m.day].sugar = Math.round((byDay[m.day].sugar + (m.sugar || 0)) * 10) / 10;
        byDay[m.day].sodium += Math.round(m.sodium || 0);
        byDay[m.day].meals++;
      }
      const steps = Object.entries(state.steps || {}).sort((a, b) => a[0].localeCompare(b[0])).map(([day, s]) => ({ day, steps: s.steps || 0 }));
      const exercise = {};
      for (const e of state.exercises) exercise[e.day] = (exercise[e.day] || 0) + Math.round(e.kcal || 0);
      return jsonResp({
        weights: state.weights,
        days: Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day)),
        streak: computeStreak(state, today),
        profile: state.profile,
        steps,
        exercise,
        photos: state.body_photos || []
      });
    }

    // Community (Multi-Group E2E Encrypted Sync, Chat, Sponsor Tracking, Leaderboards, Shared Meals)
    if (p === '/api/community') {
      const day = u.searchParams.get('date') || localToday();
      const comm = state.community || { groups: [], active_group_id: null, identity: null };
      const groups = comm.groups || [];
      const active = groups.find(x => x.id === comm.active_group_id) || groups[0] || null;
      if (active && comm.active_group_id !== active.id) comm.active_group_id = active.id;
      const myPub = (comm.identity && comm.identity.pubkey) || 'me';
      const myTotals = dayTotals(state, day);
      const mySteps = daySteps(state, day).steps || 0;
      const mySun = (state.daylight[day] && state.daylight[day].minutes) || 0;
      const myStreak = computeStreak(state, day).current || 0;
      const meRow = {
        id: myPub, me: true, name: state.profile.name || 'Me', color: state.profile.color || '#FF6B2C',
        day, steps: mySteps, daylight_min: mySun, protein: Math.round(myTotals.protein),
        kcal: Math.round(myTotals.kcal), streak: myStreak, cheers: 0,
        invited_by: (active && active.invited_by) || '',
        invited_by_name: (active && active.invited_by_name) || ''
      };
      const members = (active && active.members) || [];
      const all = [meRow, ...members];
      // Compute Sponsor / Invite direct + total downline tree counts (cycle-safe BFS)
      const childrenBySponsor = new Map();
      const nameById = new Map();
      for (const m of all) nameById.set(m.id, m.name);
      for (const m of all) {
        if (m.invited_by && m.invited_by !== m.id) {
          if (!childrenBySponsor.has(m.invited_by)) childrenBySponsor.set(m.invited_by, []);
          childrenBySponsor.get(m.invited_by).push(m.id);
          if (!m.invited_by_name && nameById.has(m.invited_by)) m.invited_by_name = nameById.get(m.invited_by);
        }
      }
      for (const m of all) {
        const direct = childrenBySponsor.get(m.id) || [];
        const seen = new Set([m.id]);
        const q = [...direct];
        let total = 0;
        while (q.length) {
          const cur = q.shift();
          if (seen.has(cur)) continue;
          seen.add(cur);
          total++;
          for (const nxt of (childrenBySponsor.get(cur) || [])) if (!seen.has(nxt)) q.push(nxt);
        }
        m.direct_invites = direct.length;
        m.tree_invites = total;
      }
      const rank = field => [...all].sort((a, b) => (b[field] || 0) - (a[field] || 0))
        .map(m => ({ id: m.id, name: m.name, color: m.color || '#FF6B2C', me: !!m.me, value: m[field] || 0, direct: m.direct_invites || 0, tree: m.tree_invites || 0 }));
      return jsonResp({
        day,
        my_pubkey: myPub,
        groups: groups.map(x => ({ id: x.id, name: x.name, city: x.city || '', meetup: x.meetup || '', key: x.key || '', count: (x.members || []).length + 1 })),
        group: active,
        me: meRow,
        members,
        messages: ((active && active.messages) || []).slice(-60),
        boards: { steps: rank('steps'), sunlight: rank('daylight_min'), streak: rank('streak'), invites: rank('tree_invites') },
        shared_meals: ((active && active.shared_meals) || []).slice(-20).reverse(),
        today_meals: state.meals.filter(m => m.day === day)
      });
    }
    if (p === '/api/community/select' && method === 'POST') {
      if (!state.community) state.community = { groups: [], active_group_id: null, identity: null };
      if ((state.community.groups || []).some(x => x.id === body.id)) {
        state.community.active_group_id = body.id;
        await G.CalerieDB.saveState();
      }
      return jsonResp({ ok: true, active_group_id: state.community.active_group_id });
    }
    if (p === '/api/community/group' && method === 'POST') {
      if (!state.community) state.community = { groups: [], active_group_id: null, identity: null };
      if (!Array.isArray(state.community.groups)) state.community.groups = [];
      if (body.clear) {
        const dropId = body.id || state.community.active_group_id;
        state.community.groups = state.community.groups.filter(x => x.id !== dropId);
        state.community.active_group_id = state.community.groups[0] ? state.community.groups[0].id : null;
        await G.CalerieDB.saveState();
        return jsonResp({ ok: true, group: state.community.groups[0] || null });
      }
      const key = String(body.key || '').trim();
      let existing = body.id
        ? state.community.groups.find(x => x.id === body.id)
        : (key ? state.community.groups.find(x => x.key === key) : null);
      if (existing) {
        existing.name = String(body.name || existing.name).slice(0, 60);
        existing.city = String(body.city != null ? body.city : existing.city || '').slice(0, 50);
        existing.meetup = String(body.meetup != null ? body.meetup : existing.meetup || '').slice(0, 80);
        if (key) existing.key = key;
        if (!existing.invited_by && body.by) {
          existing.invited_by = String(body.by).slice(0, 80);
          existing.invited_by_name = String(body.by_name || '').slice(0, 40);
        }
        state.community.active_group_id = existing.id;
      } else {
        existing = {
          id: 'grp_' + G.CalerieDB.nextId(),
          name: String(body.name || 'My Local Group').slice(0, 60),
          city: String(body.city || '').slice(0, 50),
          meetup: String(body.meetup || '').slice(0, 80),
          key,
          invited_by: body.by ? String(body.by).slice(0, 80) : '',
          invited_by_name: body.by_name ? String(body.by_name).slice(0, 40) : '',
          members: [],
          messages: [],
          shared_meals: [],
          last_sync: 0,
          created: localToday()
        };
        state.community.groups.push(existing);
        state.community.active_group_id = existing.id;
      }
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, group: existing });
    }
    if (p === '/api/community/chat' && method === 'POST') {
      const active = (state.community?.groups || []).find(x => x.id === state.community.active_group_id);
      if (!active) return jsonResp({ error: 'No active group' }, 400);
      if (!Array.isArray(active.messages)) active.messages = [];
      const text = String(body.text || '').trim().slice(0, 500);
      if (!text) return jsonResp({ error: 'Empty message' }, 400);
      const myPub = (state.community.identity && state.community.identity.pubkey) || 'me';
      const msg = {
        id: String(body.id || ('msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
        pubkey: myPub,
        name: String(body.name || state.profile.name || 'Me').slice(0, 40),
        color: body.color || state.profile.color || '#FF6B2C',
        text,
        ts: Number(body.ts) || Date.now()
      };
      if (!active.messages.some(x => x.id === msg.id)) {
        active.messages.push(msg);
        active.messages = active.messages.slice(-60);
        await G.CalerieDB.saveState();
      }
      return jsonResp({ ok: true, message: msg });
    }
    if (p === '/api/community/cheer' && method === 'POST') {
      const active = (state.community?.groups || []).find(x => x.id === state.community.active_group_id);
      const m = (active?.members || []).find(x => String(x.id) === String(body.id));
      if (m) { m.cheers = (m.cheers || 0) + 1; await G.CalerieDB.saveState(); }
      return jsonResp({ ok: true, cheers: m ? m.cheers : 0 });
    }
    if (p === '/api/community/meal' && method === 'POST') {
      if (!state.community) state.community = { group: null, members: [], shared_meals: [] };
      const sm = {
        id: G.CalerieDB.nextId(),
        by: String(body.by || state.profile.name || 'Me').slice(0, 40),
        name: String(body.name || 'Shared meal').slice(0, 80),
        kcal: Math.round(Number(body.kcal) || 0),
        protein: Math.round((Number(body.protein) || 0) * 10) / 10,
        carbs: Math.round((Number(body.carbs) || 0) * 10) / 10,
        fat: Math.round((Number(body.fat) || 0) * 10) / 10,
        items: Array.isArray(body.items) ? body.items : [],
        day: body.day || localToday()
      };
      state.community.shared_meals.push(sm);
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, meal: sm });
    }
    const cmCopy = p.match(/^\/api\/community\/meal\/(\d+)\/copy$/);
    if (cmCopy && method === 'POST') {
      const sm = (state.community?.shared_meals || []).find(x => x.id === Number(cmCopy[1]));
      if (!sm) return jsonResp({ detail: 'Shared meal not found' }, 404);
      const items = sm.items && sm.items.length ? sm.items : [{
        name: sm.name, brand: '', portion: '1 serving', grams: 100, qty: 1,
        kcal: sm.kcal, protein: sm.protein, carbs: sm.carbs, fat: sm.fat,
        fiber: null, sugar: null, sodium: null, source: 'manual', micro: null, match: null, ai: null
      }];
      const t = mealTotals(items, 1);
      const meal = {
        id: G.CalerieDB.nextId(), day: body.day || localToday(), ts: Date.now(),
        name: sm.name, source: 'manual', photo: null, servings: 1, items, ...t, health: null, saved: false
      };
      state.meals.push(meal);
      await G.CalerieDB.saveState();
      return jsonResp(meal);
    }

    // Family / Health / Body photos / Reset
    if (p === '/api/family') return jsonResp({ people: [], inbox: [], unseen: 0, boards: { steps: [], streak: [], on_target: [] } });
    if (p === '/api/health') return jsonResp({ enabled: true, token: null, mode: 'on-device' });
    if (p === '/api/body-photos') return jsonResp({ photos: state.body_photos });
    if (p === '/api/reset' && method === 'POST') {
      const fresh = G.CalerieDB.defaultState();
      await G.CalerieDB.idbSet('user_state_v1', fresh);
      location.reload();
      return jsonResp({ ok: true });
    }

    return jsonResp({ ok: true });
  }

  /* Intercept /api/* locally; let external URLs (Open Food Facts, AI APIs, PubMed) go to real fetch */
  G.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.startsWith('/api/') || url.startsWith(location.origin + '/api/')) {
      return handleApi(url, init);
    }
    return realFetch(input, init);
  };

  /* Native Android bridge: receives automatic Health Connect / TYPE_STEP_COUNTER steps + TYPE_LIGHT daylight_min */
  G.__calerieNativePush = async function (payload) {
    try {
      const state = await G.CalerieDB.loadState();
      const today = localToday();
      if (payload && Array.isArray(payload.days)) {
        for (const d of payload.days) {
          if (!d || !d.day) continue;
          if (d.steps != null) {
            state.steps[d.day] = { steps: Number(d.steps) || 0, kcal: d.kcal != null ? Number(d.kcal) : null, source: d.source || 'android', ts: Date.now() };
          }
          if (d.daylight_min != null) {
            state.daylight[d.day] = { minutes: Number(d.daylight_min) || 0, source: 'sensor', ts: Date.now() };
          }
        }
      } else if (payload && typeof payload === 'object') {
        const day = payload.day || today;
        if (payload.steps != null) {
          state.steps[day] = { steps: Number(payload.steps) || 0, kcal: payload.kcal != null ? Number(payload.kcal) : null, source: payload.source || 'android', ts: Date.now() };
        }
        if (payload.daylight_min != null) {
          state.daylight[day] = { minutes: Number(payload.daylight_min) || 0, source: 'sensor', ts: Date.now() };
        }
      }
      await G.CalerieDB.saveState();
      if (typeof G.refresh === 'function') G.refresh();
    } catch (e) { console.warn('__calerieNativePush error:', e); }
  };

  /* Warm-load USDA SQLite database in background right on boot */
  G.CalerieDB.loadState().then(() => G.CalerieDB.loadUsda().catch(() => {}));
})(window);
