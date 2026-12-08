/* Calerie.ai Offline PLSI Engine (intercepts /api/* inside /plsi/index.html).
   Shares the exact same IndexedDB store (CalerieDB) with Forkcast so steps, daylight, meals,
   protein, weight, and supplements are ALWAYS live with zero sync lag. */
'use strict';
(function (G) {
  const realFetch = G.fetch.bind(G);

  // Biomarker catalog: [label, unit, ref_low, ref_high, better, pmin, pmax, aliases]
  const MARKERS = {
    glucose: ['Glucose (fasting)', 'mg/dL', 70, 99, 'range', 20, 600, ['glucose', 'glucose, serum', 'glucose fasting', 'fasting glucose', 'glucose, fasting']],
    hba1c: ['Hemoglobin A1c', '%', 4.0, 5.6, 'low', 3, 18, ['hemoglobin a1c', 'hba1c', 'a1c', 'hgb a1c', 'glycohemoglobin']],
    insulin: ['Insulin (fasting)', 'uIU/mL', 2.0, 19.6, 'low', 0.2, 400, ['insulin', 'insulin, fasting', 'fasting insulin']],
    albumin: ['Albumin', 'g/dL', 3.6, 5.1, 'high', 1, 7, ['albumin', 'albumin, serum']],
    creatinine: ['Creatinine', 'mg/dL', 0.6, 1.3, 'range', 0.1, 20, ['creatinine', 'creatinine, serum']],
    egfr: ['eGFR', 'mL/min/1.73m2', 60, 130, 'high', 3, 200, ['egfr', 'estimated gfr', 'glomerular filtration rate']],
    bun: ['BUN', 'mg/dL', 7, 25, 'range', 1, 200, ['bun', 'urea nitrogen (bun)', 'urea nitrogen', 'blood urea nitrogen']],
    crp: ['hs-CRP', 'mg/L', 0, 1.0, 'low', 0.01, 300, ['hs-crp', 'hs crp', 'hscrp', 'c-reactive protein, cardiac', 'c-reactive protein', 'c reactive protein', 'crp', 'high sensitivity crp']],
    alp: ['Alkaline phosphatase', 'U/L', 35, 144, 'range', 5, 2000, ['alkaline phosphatase', 'alk phos', 'alp']],
    alt: ['ALT', 'U/L', 7, 46, 'low', 1, 5000, ['alt', 'alt (sgpt)', 'sgpt', 'alanine aminotransferase']],
    ast: ['AST', 'U/L', 10, 40, 'low', 1, 5000, ['ast', 'ast (sgot)', 'sgot', 'aspartate aminotransferase']],
    ggt: ['GGT', 'U/L', 3, 70, 'low', 1, 3000, ['ggt', 'gamma-glutamyl transferase', 'gamma gt']],
    bilirubin: ['Bilirubin, total', 'mg/dL', 0.2, 1.2, 'range', 0.05, 40, ['bilirubin, total', 'total bilirubin', 'bilirubin']],
    total_protein: ['Total protein', 'g/dL', 6.1, 8.1, 'range', 2, 12, ['protein, total', 'total protein']],
    sodium: ['Sodium', 'mmol/L', 135, 146, 'range', 100, 180, ['sodium', 'sodium, serum']],
    potassium: ['Potassium', 'mmol/L', 3.5, 5.3, 'range', 1.5, 9, ['potassium', 'potassium, serum']],
    calcium: ['Calcium', 'mg/dL', 8.6, 10.3, 'range', 4, 16, ['calcium', 'calcium, serum']],
    magnesium: ['Magnesium', 'mg/dL', 1.5, 2.5, 'range', 0.5, 6, ['magnesium', 'magnesium, serum']],
    uric_acid: ['Uric acid', 'mg/dL', 2.5, 7.0, 'range', 0.5, 20, ['uric acid', 'uric acid, serum']],
    chol: ['Total cholesterol', 'mg/dL', 100, 199, 'low', 40, 700, ['cholesterol, total', 'total cholesterol', 'cholesterol']],
    ldl: ['LDL cholesterol', 'mg/dL', 0, 99, 'low', 5, 500, ['ldl cholesterol', 'ldl-cholesterol', 'ldl chol calc (nih)', 'ldl-c', 'ldl chol calc', 'ldl']],
    hdl: ['HDL cholesterol', 'mg/dL', 40, 100, 'high', 5, 200, ['hdl cholesterol', 'hdl-cholesterol', 'hdl-c', 'hdl']],
    trig: ['Triglycerides', 'mg/dL', 0, 149, 'low', 10, 5000, ['triglycerides', 'triglyceride']],
    apob: ['ApoB', 'mg/dL', 0, 90, 'low', 10, 300, ['apolipoprotein b', 'apob', 'apo b']],
    lpa: ['Lp(a)', 'nmol/L', 0, 75, 'low', 1, 800, ['lipoprotein (a)', 'lipoprotein(a)', 'lp(a)']],
    wbc: ['White blood cells', '10^3/uL', 3.8, 10.8, 'range', 0.5, 100, ['wbc', 'white blood cell count', 'white blood cells']],
    rbc: ['Red blood cells', '10^6/uL', 4.2, 5.8, 'range', 1.5, 9, ['rbc', 'red blood cell count', 'red blood cells']],
    hemoglobin: ['Hemoglobin', 'g/dL', 13.2, 17.1, 'range', 4, 24, ['hemoglobin', 'hgb']],
    hematocrit: ['Hematocrit', '%', 38.5, 50.0, 'range', 15, 70, ['hematocrit', 'hct']],
    mcv: ['MCV', 'fL', 80, 100, 'range', 50, 130, ['mcv', 'mean corpuscular volume']],
    rdw: ['RDW', '%', 11.0, 15.0, 'low', 8, 30, ['rdw', 'red cell distribution width', 'rdw-cv']],
    platelets: ['Platelets', '10^3/uL', 140, 400, 'range', 10, 1500, ['platelet count', 'platelets', 'plt']],
    lymph_pct: ['Lymphocytes %', '%', 15, 49, 'range', 1, 95, ['lymphocytes %', 'lymphocyte %', 'lymphs %', 'lymphocytes', 'lymphs']],
    lymph_abs: ['Lymphocytes (absolute)', '10^3/uL', 0.85, 3.9, 'range', 0.05, 50, ['absolute lymphocytes', 'lymphs (absolute)', 'lymphocytes (absolute)', 'lymph abs']],
    tsh: ['TSH', 'mIU/L', 0.4, 4.5, 'range', 0.005, 150, ['tsh', 'thyroid stimulating hormone', 'tsh, 3rd generation']],
    vitd: ['Vitamin D, 25-OH', 'ng/mL', 30, 100, 'range', 3, 300, ['vitamin d, 25-hydroxy', 'vitamin d, 25-oh, total', '25-hydroxy vitamin d', 'vitamin d']],
    b12: ['Vitamin B12', 'pg/mL', 200, 1100, 'range', 50, 6000, ['vitamin b12', 'b12', 'cobalamin']],
    ferritin: ['Ferritin', 'ng/mL', 38, 380, 'range', 1, 10000, ['ferritin', 'ferritin, serum']],
    homocysteine: ['Homocysteine', 'umol/L', 0, 10.4, 'low', 1, 200, ['homocysteine', 'homocyst(e)ine']],
    testosterone: ['Testosterone, total', 'ng/dL', 250, 1100, 'range', 2, 3000, ['testosterone, total', 'testosterone total', 'testosterone']]
  };

  const METRICS = {
    steps: ['Steps', 'per day', 'up', 0],
    daylight_min: ['Time in daylight', 'min/day', 'up', 0],
    exercise_min: ['Exercise', 'min/day', 'up', 0],
    kcal_in: ['Calories eaten', 'kcal/day', 'none', 0],
    protein_g: ['Protein', 'g/day', 'none', 0],
    weight_kg: ['Weight', 'kg', 'none', 1],
    supplements_taken: ['Supplements ticked off', 'per day', 'none', 0]
  };

  const PHENO_NEEDED = ['albumin', 'creatinine', 'glucose', 'crp', 'lymph_pct', 'mcv', 'rdw', 'alp', 'wbc'];

  function jsonResp(data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  }

  function localToday() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function daysBetween(a, b) {
    return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
  }

  /* ---------- Levine 2018 PhenoAge ---------- */
  function phenoageCalc(v, age) {
    const lncrp = Math.log(Math.max(v.crp, 0.01) / 10.0);
    const xb = -19.90667
      - 0.03359355 * (v.albumin * 10)
      + 0.009506491 * (v.creatinine * 88.4)
      + 0.1953192 * (v.glucose / 18.016)
      + 0.09536762 * lncrp
      - 0.01199984 * v.lymph_pct
      + 0.02676401 * v.mcv
      + 0.3306156 * v.rdw
      + 0.001868778 * v.alp
      + 0.05542406 * v.wbc
      + 0.08035356 * age;
    let m = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.007692696);
    m = Math.min(Math.max(m, 1e-12), 1 - 1e-12);
    const pa = Math.log(-0.0055305 * Math.log(1 - m)) / 0.090165 + 141.50225;
    return { pa, m };
  }

  function phenoSensitivity(inputs, age) {
    const steps = { albumin: +0.2, creatinine: -0.1, glucose: -5, crp: null, lymph_pct: +3, mcv: -2, rdw: -0.5, alp: -10, wbc: -0.5 };
    const base = phenoageCalc(inputs, age).pa;
    const out = [];
    for (const [k, s] of Object.entries(steps)) {
      const x = { ...inputs };
      let label;
      if (k === 'crp') { x[k] = inputs[k] / 2; label = 'halved'; }
      else { x[k] = inputs[k] + s; label = (s > 0 ? '+' : '') + s; }
      out.push({ marker: k, change: label, years: Math.round((phenoageCalc(x, age).pa - base) * 100) / 100 });
    }
    return out.sort((a, b) => a.years - b.years);
  }

  /* ---------- Pure-Math Statistics (Trends, Before/After, Patterns) ---------- */
  function linearTrend(series) {
    if (!series || series.length < 3) return { enough: false, n: series ? series.length : 0 };
    const d0 = series[0][0];
    const xs = series.map(([d]) => daysBetween(d0, d) / 365.2425);
    const ys = series.map(([, v]) => v);
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, sxy = 0, sse = 0;
    for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
    if (sxx < 1e-6) return { enough: false, n };
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
    const se = Math.sqrt((sse / Math.max(1, n - 2)) / sxx);
    const tCrit = n <= 4 ? 3.18 : n <= 6 ? 2.57 : 2.09;
    return {
      enough: true,
      n,
      slope: Math.round(slope * 1000) / 1000,
      lo: Math.round((slope - tCrit * se) * 1000) / 1000,
      hi: Math.round((slope + tCrit * se) * 1000) / 1000,
      last: ys[n - 1]
    };
  }

  function beforeAfter(series, start, end, baselineDays = 30, direction = 'up') {
    const during = series.filter(([d]) => d >= start && (!end || d <= end)).map(([, v]) => v);
    const baseStart = new Date(new Date(start + 'T12:00:00Z') - baselineDays * 86400000).toISOString().slice(0, 10);
    const base = series.filter(([d]) => d >= baseStart && d < start).map(([, v]) => v);
    if (base.length < 3 || during.length < 3) return { verdict: 'not enough data', why: `Need 3+ days before (${base.length}) and during (${during.length})` };
    const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
    const variance = (arr, m) => arr.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, arr.length - 1);
    const m1 = mean(base), m2 = mean(during);
    const v1 = variance(base, m1), v2 = variance(during, m2);
    const diff = m2 - m1;
    const se = Math.sqrt(v1 / base.length + v2 / during.length);
    const lo = diff - 1.96 * se, hi = diff + 1.96 * se;
    const sd = Math.sqrt((v1 + v2) / 2) || 1;
    const effect = diff / sd;
    let verdict = 'no clear change';
    if (lo > 0) verdict = direction === 'up' ? 'supported' : 'went the other way';
    else if (hi < 0) verdict = direction === 'down' ? 'supported' : 'went the other way';
    const bm = Math.round(m1 * 100) / 100;
    const am = Math.round(m2 * 100) / 100;
    const df = Math.round(diff * 100) / 100;
    const loR = Math.round(lo * 100) / 100;
    const hiR = Math.round(hi * 100) / 100;
    const why = verdict === 'supported'
      ? `Based on ${base.length} baseline days vs ${during.length} days during — 95% interval stays ${direction === 'up' ? 'above' : 'below'} zero`
      : verdict === 'went the other way'
        ? `Based on ${base.length} baseline days vs ${during.length} days during — moved opposite to expected`
        : `Based on ${base.length} baseline days vs ${during.length} days during — 95% interval crosses zero (within normal noise)`;
    return {
      before_mean: bm,
      after_mean: am,
      baseline_mean: bm,
      intervention_mean: am,
      difference: df,
      lo: loR,
      hi: hiR,
      effect_size: Math.round(effect * 100) / 100,
      n_before: base.length,
      n_after: during.length,
      verdict,
      why
    };
  }

  function beforeAfterDraws(series, start, end, direction = 'down') {
    const base = series.filter(([d]) => d < start).map(([, v]) => v);
    const during = series.filter(([d]) => d >= start && (!end || d <= end)).map(([, v]) => v);
    if (base.length < 1 || during.length < 1) {
      return { verdict: 'not enough data', why: `Need 1+ draw before (${base.length}) and on/after start date (${during.length})` };
    }
    const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
    const m1 = mean(base), m2 = mean(during), diff = m2 - m1;
    const bm = Math.round(m1 * 100) / 100;
    const am = Math.round(m2 * 100) / 100;
    const df = Math.round(diff * 100) / 100;
    if (base.length >= 3 && during.length >= 3) {
      const variance = (arr, m) => arr.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, arr.length - 1);
      const se = Math.sqrt(variance(base, m1) / base.length + variance(during, m2) / during.length);
      const lo = diff - 1.96 * se, hi = diff + 1.96 * se;
      let verdict = 'no clear change';
      if (lo > 0) verdict = direction === 'up' ? 'supported' : 'went the other way';
      else if (hi < 0) verdict = direction === 'down' ? 'supported' : 'went the other way';
      return {
        baseline_mean: bm, intervention_mean: am, difference: df,
        lo: Math.round(lo * 100) / 100, hi: Math.round(hi * 100) / 100,
        n_before: base.length, n_after: during.length, verdict,
        why: `Based on ${base.length} draws before vs ${during.length} draws during`
      };
    }
    const pct = Math.abs(m1) > 1e-6 ? Math.abs(diff / m1) : Math.abs(diff);
    let verdict = 'no clear change';
    if (pct >= 0.02 || Math.abs(diff) >= 0.3) {
      const movedUp = diff > 0;
      verdict = (movedUp && direction === 'up') || (!movedUp && direction === 'down') ? 'supported' : 'went the other way';
    }
    return {
      baseline_mean: bm, intervention_mean: am, difference: df,
      lo: null, hi: null,
      n_before: base.length, n_after: during.length, verdict,
      why: `${base.length} draw${base.length === 1 ? '' : 's'} before vs ${during.length} during (add 3+ draws each for a 95% interval)`
    };
  }

  function pearson(xs, ys) {
    const n = xs.length;
    if (n < 10) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) {
      const a = xs[i] - mx, b = ys[i] - my;
      num += a * b; dx += a * a; dy += b * b;
    }
    if (dx < 1e-9 || dy < 1e-9) return null;
    const r = num / Math.sqrt(dx * dy);
    const t = r * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r));
    return { r: Math.round(r * 1000) / 1000, n, significant: Math.abs(t) >= 2.1 && Math.abs(r) >= 0.3 };
  }

  /* ---------- Build Daily Series directly from Forkcast Store ---------- */
  function buildDailyMap(state) {
    const map = {};
    const add = (m, day, val) => {
      if (val == null || isNaN(val)) return;
      if (!map[m]) map[m] = {};
      map[m][day] = val;
    };
    for (const [d, s] of Object.entries(state.steps || {})) add('steps', d, s.steps);
    for (const [d, dl] of Object.entries(state.daylight || {})) add('daylight_min', d, dl.minutes);
    for (const w of (state.weights || [])) add('weight_kg', w.day, w.kg);
    const mealByDay = {};
    for (const m of (state.meals || [])) {
      if (!mealByDay[m.day]) mealByDay[m.day] = { kcal: 0, protein: 0 };
      mealByDay[m.day].kcal += Number(m.kcal) || 0;
      mealByDay[m.day].protein += Number(m.protein) || 0;
    }
    for (const [d, v] of Object.entries(mealByDay)) {
      add('kcal_in', d, Math.round(v.kcal));
      add('protein_g', d, Math.round(v.protein * 10) / 10);
    }
    const exByDay = {};
    for (const e of (state.exercises || [])) exByDay[e.day] = (exByDay[e.day] || 0) + (Number(e.minutes) || 0);
    for (const [d, v] of Object.entries(exByDay)) add('exercise_min', d, v);
    for (const [d, log] of Object.entries(state.supplement_log || {})) {
      add('supplements_taken', d, Object.values(log).filter(Boolean).length);
    }
    const out = {};
    for (const [k, obj] of Object.entries(map)) {
      out[k] = Object.entries(obj).sort((a, b) => a[0].localeCompare(b[0]));
    }
    return out;
  }

  function buildSummary(state) {
    const prof = state.profile;
    const daily = buildDailyMap(state);
    const labsOk = (state.labs || []).filter(l => l.status !== 'review' && l.status !== 'rejected');

    // Blood series
    const blood = [];
    const labByMarker = {};
    for (const l of labsOk) {
      if (!labByMarker[l.marker]) labByMarker[l.marker] = {};
      labByMarker[l.marker][l.day] = Number(l.value);
    }
    for (const [key, meta] of Object.entries(MARKERS)) {
      const m = labByMarker[key];
      if (!m) continue;
      const s = Object.entries(m).sort((a, b) => a[0].localeCompare(b[0]));
      const tr = linearTrend(s);
      const last = s[s.length - 1];
      const prev = s.length > 1 ? s[s.length - 2] : null;
      const flag = last[1] < meta[2] ? 'L' : last[1] > meta[3] ? 'H' : '';
      let word = 'too few draws';
      if (tr.enough) {
        if (tr.lo <= 0 && 0 <= tr.hi) word = 'steady';
        else {
          const up = tr.slope > 0;
          if (meta[4] === 'low') word = up ? 'worsening' : 'improving';
          else if (meta[4] === 'high') word = up ? 'improving' : 'worsening';
          else word = 'changing';
        }
      }
      blood.push({
        key, label: meta[0], unit: meta[1], ref: [meta[2], meta[3]], better: meta[4],
        latest: last[1], latest_day: last[0], flag, n: s.length,
        first: s[0][1], first_day: s[0][0], trend: tr, word, series: s,
        previous: prev ? prev[1] : null, previous_day: prev ? prev[0] : null,
        since_previous: prev ? Math.round((last[1] - prev[1]) * 100) / 100 : null
      });
    }

    // PhenoAge clock
    const clock = { points: [], missing: [] };
    if (!prof.dob) {
      clock.missing = ['date of birth (set it in the profile)'];
    } else {
      const allDays = Array.from(new Set(labsOk.map(l => l.day))).sort();
      const near = (marker, day) => {
        const m = labByMarker[marker];
        if (!m) return null;
        if (m[day] != null) return m[day];
        let best = null, bestD = 15;
        for (const [d, v] of Object.entries(m)) {
          const gap = Math.abs(daysBetween(d, day));
          if (gap < bestD) { bestD = gap; best = v; }
        }
        return best;
      };
      for (const day of allDays) {
        const vals = {};
        for (const k of PHENO_NEEDED) vals[k] = near(k, day);
        if (vals.lymph_pct == null) {
          const la = near('lymph_abs', day), w = vals.wbc;
          if (la != null && w) vals.lymph_pct = (100 * la) / w;
        }
        const miss = PHENO_NEEDED.filter(k => vals[k] == null);
        if (miss.length) { clock.missing = miss; continue; }
        clock.missing = [];
        const age = daysBetween(prof.dob, day) / 365.2425;
        const { pa, m } = phenoageCalc(vals, age);
        clock.points.push({
          day, age: Math.round(age * 100) / 100,
          phenoage: Math.round(pa * 100) / 100,
          delta: Math.round((pa - age) * 100) / 100,
          mortality10: Math.round(m * 100000) / 100000,
          inputs: vals
        });
      }
      if (clock.points.length) {
        clock.trend = linearTrend(clock.points.map(p => [p.day, p.delta]));
        const last = clock.points[clock.points.length - 1];
        clock.sensitivity = phenoSensitivity(last.inputs, last.age);
      }
    }

    // Body metrics
    const body = [];
    const today = localToday();
    for (const [key, [label, unit, better, dec]] of Object.entries(METRICS)) {
      const s = daily[key];
      if (!s || !s.length) continue;
      const last30 = s.filter(([d]) => daysBetween(d, today) <= 30).map(([, v]) => v);
      const mean30 = last30.length ? last30.reduce((a, b) => a + b, 0) / last30.length : null;
      body.push({
        key, label, unit, better, decimals: dec, days: s.length,
        from: s[0][0], to: s[s.length - 1][0],
        stale: daysBetween(s[s.length - 1][0], today) > 60,
        recent_mean: mean30 != null ? Math.round(mean30 * 10) / 10 : null,
        recent_days: last30.length,
        prior_mean: null,
        weekly: s.slice(-30)
      });
    }

    // Patterns in your own data (pure math correlations, zero AI!)
    const discoveries = [];
    const pairs = [
      ['steps', 'kcal_in'], ['steps', 'weight_kg'], ['daylight_min', 'steps'],
      ['protein_g', 'weight_kg'], ['kcal_in', 'weight_kg'], ['exercise_min', 'weight_kg']
    ];
    for (const [drv, out] of pairs) {
      const s1 = daily[drv], s2 = daily[out];
      if (!s1 || !s2) continue;
      const m2 = Object.fromEntries(s2);
      const xs = [], ys = [];
      for (const [d, v] of s1) if (m2[d] != null) { xs.push(v); ys.push(m2[d]); }
      const cor = pearson(xs, ys);
      if (cor && cor.significant) {
        discoveries.push({
          driver: drv, driver_label: METRICS[drv][0],
          outcome: out, outcome_label: METRICS[out][0],
          lag: 0, r: cor.r, n: cor.n,
          summary: `Higher ${METRICS[drv][0].toLowerCase()} correlates with ${cor.r > 0 ? 'higher' : 'lower'} ${METRICS[out][0].toLowerCase()} (r=${cor.r}, n=${cor.n} days).`
        });
      }
    }

    // Experiments (supports daily Body metrics + PhenoAge + Blood markers)
    const bloodSeriesMap = Object.fromEntries(blood.map(b => [b.key, b.series]));
    const experiments = (state.experiments || []).map(e => {
      const m = e.metric || '';
      if (m === 'clock:phenoage') {
        const pts = (clock.points || []).map(p => [p.day, p.phenoage]);
        return { ...e, label: 'Biological Age (PhenoAge)', kind: 'blood', result: beforeAfterDraws(pts, e.start, e.end, e.direction || 'down') };
      }
      if (m === 'clock:phenoage_delta') {
        const pts = (clock.points || []).map(p => [p.day, p.delta]);
        return { ...e, label: 'PhenoAge Gap (vs calendar age)', kind: 'blood', result: beforeAfterDraws(pts, e.start, e.end, e.direction || 'down') };
      }
      if (m.startsWith('blood:')) {
        const mk = m.slice(6);
        const lbl = (MARKERS[mk] && MARKERS[mk].label) || mk;
        return { ...e, label: lbl, kind: 'blood', result: beforeAfterDraws(bloodSeriesMap[mk] || [], e.start, e.end, e.direction || 'down') };
      }
      return {
        ...e,
        label: (METRICS[m] && METRICS[m][0]) || m,
        kind: 'daily',
        result: beforeAfter(daily[m] || [], e.start, e.end, e.baseline_days || 30, e.direction || 'up')
      };
    });

    // Daily order (Move / Sunlight) — matches plsi/web/index.html schema (step, rule, measured, hit, days, pct)
    const steps30 = (daily.steps || []).slice(-30);
    const sun30 = (daily.daylight_min || []).slice(-30);
    const moveHit = steps30.filter(([, v]) => v >= 7000).length;
    const sunHit = sun30.filter(([, v]) => v >= 20).length;
    const daily_order = [
      { step: 'Move', rule: '7,000+ steps', measured: steps30.length > 0, hit: moveHit, days: steps30.length, pct: steps30.length ? Math.round((moveHit / steps30.length) * 100) : null },
      { step: 'Sunlight', rule: '20+ min outdoors', measured: sun30.length > 0, hit: sunHit, days: sun30.length, pct: sun30.length ? Math.round((sunHit / sun30.length) * 100) : null }
    ];
    const kcal30 = (daily.kcal_in || []).slice(-30).map(([, v]) => v);
    const maint = prof.maintenance_kcal || (prof.targets && prof.targets.kcal) || 0;
    const avgKcal = kcal30.length ? kcal30.reduce((a, b) => a + b, 0) / kcal30.length : null;
    const calories = avgKcal != null ? {
      intake_30d: Math.round(avgKcal),
      pct_below: maint ? Math.round(((maint - avgKcal) / maint) * 100) : null,
      caveat: kcal30.length < 7 ? `Based on ${kcal30.length} logged day${kcal30.length === 1 ? '' : 's'}.` : ''
    } : null;

    return {
      profile: { id: 1, name: prof.name || 'Me', dob: prof.dob || '', sex: prof.sex || 'male', maintenance_kcal: prof.maintenance_kcal || (prof.targets && prof.targets.kcal) || 2200 },
      coverage: {
        draws: new Set(labsOk.map(l => l.day)).size,
        markers: blood.length,
        first_draw: blood.length ? blood.map(b => b.first_day).sort()[0] : null,
        last_draw: blood.length ? blood.map(b => b.latest_day).sort().slice(-1)[0] : null,
        daily_metrics: body.length,
        daily_from: body.length ? body.map(b => b.from).sort()[0] : null,
        daily_to: body.length ? body.map(b => b.to).sort().slice(-1)[0] : null
      },
      clock, blood, body, calories, daily_order, experiments,
      forecasts: { open: [], scored: [], hit_rate: null },
      discoveries,
      checks: !prof.dob ? ['Set your date of birth in Profile so biological age (PhenoAge) can be computed.'] : []
    };
  }

  /* ---------- Offline Quest / Labcorp PDF & CSV Parser ---------- */
  async function extractPdfText(arrayBuffer) {
    const pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '../vendor/pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise;
    let out = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let lastY = null, line = '';
      for (const it of tc.items) {
        const y = it.transform ? Math.round(it.transform[5]) : lastY;
        if (lastY !== null && Math.abs(y - lastY) > 4) { out += line + '\n'; line = ''; }
        line += (line ? ' ' : '') + it.str;
        lastY = y;
      }
      if (line) out += line + '\n';
    }
    return out;
  }

  function parseLabText(text, sourceName) {
    // Detect collection date
    let drawDay = localToday();
    const dm = text.match(/(?:collected|collection\s*date|date\s*collected|draw\s*date|specimen\s*date)[^\d]{0,20}(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    if (dm) {
      const raw = dm[1];
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) drawDay = raw;
      else {
        const [m, d, y] = raw.split(/[\/-]/).map(Number);
        const yr = y < 100 ? 2000 + y : y;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) drawDay = `${yr}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const found = [];
    const seen = new Set();
    const lines = text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.length < 4) continue;
      const low = line.toLowerCase();
      for (const [key, meta] of Object.entries(MARKERS)) {
        if (seen.has(key)) continue;
        const matchedAlias = meta[7].find(a => low.startsWith(a) || new RegExp(`(^|[^a-z])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(low));
        if (!matchedAlias) continue;
        const after = low.slice(low.indexOf(matchedAlias) + matchedAlias.length);
        const nm = after.match(/(?:^|[\s:,])([<>]?\s*\d+(?:\.\d+)?)/);
        if (!nm) continue;
        const val = parseFloat(nm[1].replace(/[<>]/g, '').trim());
        if (isNaN(val) || val < meta[5] || val > meta[6]) continue;
        seen.add(key);
        found.push({
          day: drawDay, marker: key, value: val, unit: meta[1],
          flag: val < meta[2] ? 'L' : val > meta[3] ? 'H' : '',
          source: sourceName || 'pdf', status: 'ok'
        });
      }
    }
    return { day: drawDay, rows: found };
  }

  /* ---------- Built-in PubMed (Europe PMC) with 30-day IndexedDB Cache ---------- */
  async function searchPubMed(state, query) {
    const key = query.trim().toLowerCase();
    const cached = state.pubmed_cache && state.pubmed_cache[key];
    if (cached && cached.items && cached.items.length && (Date.now() - cached.ts) < 30 * 86400 * 1000) return cached.items;
    const fetchTimed = async (u) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try { return await realFetch(u, { signal: ctrl.signal }); } finally { clearTimeout(t); }
    };
    const sUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=${encodeURIComponent(query)}`;
    const sr = await fetchTimed(sUrl);
    if (!sr.ok) return [];
    const sj = await sr.json();
    const ids = (sj.esearchresult && sj.esearchresult.idlist) || [];
    if (!ids.length) return [];
    await new Promise(r => setTimeout(r, 360));
    const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`;
    const mr = await fetchTimed(sumUrl);
    if (!mr.ok) return [];
    const mj = await mr.json();
    const res = mj.result || {};
    const items = ids.map(id => {
      const x = res[id] || {};
      const authors = Array.isArray(x.authors) && x.authors.length ? x.authors.slice(0, 2).map(a => a.name).join(', ') + (x.authors.length > 2 ? ' et al.' : '') : '';
      return {
        title: (x.title || '').replace(/\.$/, ''),
        journal: x.fulljournalname || x.source || 'PubMed',
        year: String(x.pubdate || '').slice(0, 4),
        authors,
        pmid: String(id),
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        abstract: ''
      };
    }).filter(x => x.title);
    if (items.length) {
      if (!state.pubmed_cache) state.pubmed_cache = {};
      state.pubmed_cache[key] = { ts: Date.now(), items };
      await G.CalerieDB.saveState();
    }
    return items;
  }

  async function handlePlsiApi(urlStr, init = {}) {
    const state = await G.CalerieDB.loadState(true); // always pull latest Forkcast writes from IDB
    const u = new URL(urlStr, location.origin);
    const p = u.pathname;
    const method = (init.method || 'GET').toUpperCase();
    let body = {};
    if (init.body && typeof init.body === 'string') {
      try { body = JSON.parse(init.body); } catch (e) {}
    }

    if (p === '/api/profiles') {
      const ai = state.profile.ai || { provider: 'none' };
      const running = !!(ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url));
      return jsonResp({
        profiles: [{ id: 1, name: state.profile.name || 'Me', dob: state.profile.dob || '', sex: state.profile.sex || 'male' }],
        model: { running, name: running ? (ai.model || ai.provider) : 'Offline Math Engine (No LLM needed)' },
        markers: Object.fromEntries(Object.entries(MARKERS).map(([k, v]) => [k, { label: v[0], unit: v[1], ref: [v[2], v[3]] }])),
        metrics: Object.fromEntries(Object.entries(METRICS).map(([k, v]) => [k, { label: v[0], unit: v[1] }]))
      });
    }

    if (p === '/api/profile' && method === 'POST') {
      if (body.name) state.profile.name = body.name;
      if (body.dob !== undefined) state.profile.dob = body.dob;
      if (body.sex) state.profile.sex = body.sex;
      if (body.maintenance_kcal) state.profile.maintenance_kcal = Number(body.maintenance_kcal);
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, profile: state.profile });
    }

    if (p === '/api/summary') return jsonResp(buildSummary(state));
    if (p === '/api/data') return jsonResp({ labs: state.labs || [], review: (state.labs || []).filter(l => l.status === 'review') });
    if (p === '/api/forkcast') return jsonResp({ synced: true, mode: 'shared-on-device' });

    if (p === '/api/upload' && method === 'POST') {
      let text = '', name = 'upload';
      if (init.body instanceof FormData) {
        const f = init.body.get('file');
        if (f) {
          name = f.name || 'upload';
          if (name.toLowerCase().endsWith('.pdf')) text = await extractPdfText(await f.arrayBuffer());
          else text = await f.text();
        }
      } else if (body.text) {
        text = body.text;
        name = body.name || 'paste';
      }
      const parsed = parseLabText(text, name);
      let added = 0;
      for (const row of parsed.rows) {
        const exists = state.labs.find(l => l.day === row.day && l.marker === row.marker);
        if (exists) exists.value = row.value;
        else { state.labs.push({ id: G.CalerieDB.nextId(), ...row }); added++; }
      }
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, imported: parsed.rows.length, added, day: parsed.day, message: `Parsed ${parsed.rows.length} markers from ${name} (${parsed.day}).` });
    }

    if (p === '/api/experiment' && method === 'POST') {
      const exp = { id: G.CalerieDB.nextId(), ...body, registered: localToday() };
      state.experiments.push(exp);
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, experiment: exp });
    }
    const expDel = p.match(/^\/api\/experiment\/(\d+)$/);
    if (expDel && method === 'DELETE') {
      state.experiments = state.experiments.filter(e => e.id !== Number(expDel[1]));
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true });
    }

    function pickStudyTopics(s) {
      const list = [];
      const seen = new Set();
      const add = (topic, label, facts, query) => {
        if (seen.has(topic)) return;
        seen.add(topic);
        list.push({ topic, label, facts, query });
      };
      for (const b of (s.blood || [])) {
        if (b.flag !== 'in range' || b.word === 'worsening') {
          add(b.key, b.label, `${b.latest} ${b.unit} (${b.flag}${b.word ? ', ' + b.word : ''}, typical ${b.ref[0]}–${b.ref[1]})`, `${b.label} longevity lifestyle intervention human`);
        }
      }
      if (s.clock && s.clock.sensitivity && s.clock.sensitivity.length) {
        for (const sv of s.clock.sensitivity.slice(0, 3)) {
          const b = (s.blood || []).find(x => x.key === sv.marker);
          const lbl = (MARKERS[sv.marker] && MARKERS[sv.marker].label) || sv.marker;
          add(sv.marker, lbl, b ? `Top PhenoAge lever · latest ${b.latest} ${b.unit} (${sv.change} ≈ ${sv.years} yrs)` : `Top PhenoAge lever (${sv.change} ≈ ${sv.years} yrs)`, `${lbl} biological age longevity human`);
        }
      }
      if (!list.length) {
        add('crp', 'hs-CRP', 'Core PhenoAge inflammation marker', 'high sensitivity C-reactive protein longevity exercise diet');
        add('glucose', 'Fasting Glucose', 'Core PhenoAge metabolic marker', 'fasting glucose biological age longevity intervention');
        add('apob', 'ApoB', 'Primary cardiovascular longevity marker', 'apolipoprotein B cardiovascular longevity intervention');
      }
      return list.slice(0, 4);
    }

    function generateBriefMarkdown(s) {
      const lines = [];
      lines.push(`# Personal Longevity Brief · ${localToday()}`);
      if (s.clock && s.clock.points && s.clock.points.length) {
        const p = s.clock.points[s.clock.points.length - 1];
        const dir = p.delta < 0 ? `${Math.abs(p.delta).toFixed(1)} years younger` : `${Math.abs(p.delta).toFixed(1)} years older`;
        lines.push(`## Biological Age (PhenoAge)`);
        lines.push(`- **Latest PhenoAge:** **${p.phenoage.toFixed(1)} years** (${dir} than calendar age ${p.age.toFixed(1)}, draw of ${p.day}).`);
        if (s.clock.sensitivity && s.clock.sensitivity.length) {
          const levers = s.clock.sensitivity.filter(x => x.years < -0.15).slice(0, 3)
            .map(x => `**${(MARKERS[x.marker] && MARKERS[x.marker].label) || x.marker}** (${x.change} → ${x.years.toFixed(1)} yrs)`).join(', ');
          if (levers) lines.push(`- **Biggest levers:** ${levers}.`);
        }
      } else {
        lines.push(`## Biological Age (PhenoAge)`);
        lines.push(`- No complete PhenoAge draw yet. Upload a Quest or Labcorp PDF with **CBC w/ Diff + CMP + hs-CRP** (and set Date of Birth) on the **Data** tab.`);
      }
      const attn = (s.blood || []).filter(b => b.flag !== 'in range' || b.word === 'worsening');
      if (attn.length) {
        lines.push(`## Worth Your Attention`);
        for (const b of attn) {
          lines.push(`- **${b.label}:** ${b.latest} ${b.unit} (${b.flag}; typical ${b.ref[0]}–${b.ref[1]}${b.word ? '; trend: ' + b.word : ''}).`);
        }
      } else if ((s.blood || []).length) {
        lines.push(`## Blood Work`);
        lines.push(`- All **${s.blood.length}** tracked markers are currently in range with no worsening trends.`);
      }
      const imp = [...(s.blood || []).filter(b => b.word === 'improving'), ...(s.body || []).filter(b => b.word === 'improving')];
      if (imp.length) {
        lines.push(`## Improving`);
        lines.push(`- ${imp.map(x => `**${x.label}**`).join(', ')}.`);
      }
      if (s.daily_order && s.daily_order.length) {
        lines.push(`## Daily Order (Last 30 Days)`);
        for (const d of s.daily_order) {
          lines.push(`- **${d.step}** (${d.rule}): ${d.measured ? `${d.hit} of ${d.days} days (${d.pct}%)` : 'not measured yet'}.`);
        }
        if (s.calories && s.calories.intake_30d) {
          lines.push(`- **Calories:** averaging **${s.calories.intake_30d} kcal/day**${s.calories.pct_below != null ? ` (${Math.abs(s.calories.pct_below)}% ${s.calories.pct_below >= 0 ? 'below' : 'above'} maintenance)` : ''}.`);
        }
      }
      if (s.experiments && s.experiments.length) {
        lines.push(`## Active Experiments`);
        for (const ex of s.experiments.slice(0, 4)) {
          lines.push(`- **${ex.name}** (${ex.label}): **${ex.result.verdict}**${ex.result.difference != null ? ` (${ex.result.baseline_mean} → ${ex.result.intervention_mean})` : ''}.`);
        }
      }
      lines.push(`> Computed 100% offline from your own numbers — zero cloud, zero hallucinated figures.`);
      return lines.join('\n');
    }

    if (p === '/api/brief') {
      const s = buildSummary(state);
      if (method === 'POST' || !state.plsi_brief) {
        state.plsi_brief = { markdown: generateBriefMarkdown(s), updated: Math.floor(Date.now() / 1000) };
        await G.CalerieDB.saveState();
      }
      return jsonResp({ markdown: state.plsi_brief.markdown, updated: state.plsi_brief.updated, dropped: '' });
    }

    if (p === '/api/research' && method === 'GET') {
      const s = buildSummary(state);
      const would_study = pickStudyTopics(s);
      const topics = Array.isArray(state.plsi_research_topics) ? state.plsi_research_topics : [];
      return jsonResp({ would_study, topics });
    }

    if (p === '/api/research/run' && method === 'POST') {
      const s = buildSummary(state);
      const would_study = pickStudyTopics(s);
      const nowSec = Math.floor(Date.now() / 1000);
      const existing = new Map((state.plsi_research_topics || []).map(t => [t.topic, t]));
      const results = [];
      for (let i = 0; i < would_study.length; i++) {
        const item = would_study[i];
        let papers = [];
        try { papers = await searchPubMed(state, item.query); } catch (e) { papers = []; }
        results.push({ item, papers });
        if (i < would_study.length - 1) await new Promise(r => setTimeout(r, 400));
      }
      for (const { item, papers } of results) {
        const mdLines = [
          `**Why PLSI picked ${item.label}:** ${item.facts}`,
          papers.length ? `## Peer-Reviewed Studies (PubMed / Europe PMC)` : `## Offline Note`,
        ];
        if (papers.length) {
          for (const pp of papers.slice(0, 4)) {
            mdLines.push(`- **${pp.title}** *(${pp.journal || 'PubMed'}, ${pp.year || ''})*${pp.pmid ? ` — \`PMID ${pp.pmid}\`` : ''}`);
            if (pp.abstract) mdLines.push(`> ${pp.abstract.slice(0, 260).trim()}…`);
          }
        } else {
          mdLines.push(`- Offline or PubMed unreachable right now. Connect to the internet and tap **Run research now** to cache studies for 30 days.`);
        }
        existing.set(item.topic, { topic: item.topic, label: item.label, updated: nowSec, markdown: mdLines.join('\n') });
      }
      state.plsi_research_topics = Array.from(existing.values());
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true, would_study, topics: state.plsi_research_topics });
    }

    if (p === '/api/ask' && method === 'POST') {
      const s = buildSummary(state);
      const ai = state.profile.ai || { provider: 'none' };
      const ctx = `User profile: ${s.profile.name}, DOB ${s.profile.dob || 'unset'}. Latest PhenoAge: ${s.clock.points.length ? JSON.stringify(s.clock.points[s.clock.points.length - 1]) : 'none'}. Biomarkers: ${s.blood.map(b => `${b.label}=${b.latest} ${b.unit}`).join(', ')}.`;
      if (ai.provider && ai.provider !== 'none' && (ai.api_key || ai.ollama_url)) {
        try {
          const r = await G.CalerieAI.callVisionOrTextAI(ai, `${ctx}\n\nQuestion: ${body.question || ''}\nReturn JSON: {"answer":"..."}`);
          if (r && r.text) {
            let ans = r.text;
            try { ans = JSON.parse(ans.match(/\{[\s\S]*\}/)[0]).answer || ans; } catch (e) {}
            return jsonResp({ answer: ans, model: r.model });
          }
        } catch (e) { return jsonResp({ answer: 'AI error: ' + e.message }); }
      }
      return jsonResp({ answer: `Offline mode (no AI key configured). Copy this summary into Claude or ChatGPT:\n\n${ctx}` });
    }

    if (p === '/api/demo' && method === 'POST') {
      // Seed realistic sample blood work so new users can test PhenoAge immediately
      state.profile.dob = state.profile.dob || '1984-05-15';
      const sample = [
        ['2025-11-10', 'albumin', 4.5], ['2025-11-10', 'creatinine', 0.95], ['2025-11-10', 'glucose', 94],
        ['2025-11-10', 'crp', 1.2], ['2025-11-10', 'lymph_pct', 30], ['2025-11-10', 'mcv', 90],
        ['2025-11-10', 'rdw', 12.8], ['2025-11-10', 'alp', 72], ['2025-11-10', 'wbc', 5.8],
        ['2026-06-15', 'albumin', 4.6], ['2026-06-15', 'creatinine', 0.92], ['2026-06-15', 'glucose', 86],
        ['2026-06-15', 'crp', 0.5], ['2026-06-15', 'lymph_pct', 33], ['2026-06-15', 'mcv', 89],
        ['2026-06-15', 'rdw', 12.2], ['2026-06-15', 'alp', 66], ['2026-06-15', 'wbc', 5.2]
      ];
      for (const [day, marker, value] of sample) {
        if (!state.labs.find(l => l.day === day && l.marker === marker)) {
          state.labs.push({ id: G.CalerieDB.nextId(), day, marker, value, unit: MARKERS[marker][1], flag: '', source: 'demo', status: 'ok' });
        }
      }
      await G.CalerieDB.saveState();
      return jsonResp({ ok: true });
    }

    return jsonResp({ ok: true });
  }

  G.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.startsWith('/api/') || url.startsWith(location.origin + '/api/')) {
      return handlePlsiApi(url, init);
    }
    return realFetch(input, init);
  };
})(window);
