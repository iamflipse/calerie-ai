/* Calerie.ai Offline Smart Meal Parser + Direct Open Food Facts Barcode + Optional BYOK/Ollama AI */
'use strict';
(function (G) {
  const WORD_NUMS = {
    a: 1, an: 1, one: 1, half: 0.5, quarter: 0.25, two: 2, couple: 2,
    three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12
  };
  const UNIT_GRAMS = {
    g: 1, gram: 1, grams: 1, gm: 1,
    kg: 1000,
    oz: 28.3495, ounce: 28.3495, ounces: 28.3495,
    lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592,
    ml: 1, l: 1000, liter: 1000,
    tbsp: 14.3, tablespoon: 14.3, tablespoons: 14.3, tbs: 14.3,
    tsp: 4.8, teaspoon: 4.8, teaspoons: 4.8,
    cup: 240, cups: 240,
    floz: 29.57,
    scoop: 32, scoops: 32,
    slice: 30, slices: 30,
    patty: 113, patties: 113,
    can: 140, cans: 140,
    bowl: 280, bowls: 280,
    handful: 30, handfuls: 30,
    strip: 12, strips: 12,
    link: 45, links: 45,
    clove: 5, cloves: 5,
    piece: 60, pieces: 60,
    serving: 100, servings: 100,
    pouch: 240, pouches: 240
  };

  function parseQty(tok) {
    if (!tok) return null;
    const t = tok.toLowerCase();
    if (WORD_NUMS[t] != null) return WORD_NUMS[t];
    if (/^\d+\/\d+$/.test(t)) {
      const [a, b] = t.split('/').map(Number);
      return b ? a / b : null;
    }
    if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
    return null;
  }

  function cleanPhrase(raw) {
    return raw
      .replace(/^(i\s+ate|i\s+had|ate|had|for\s+(breakfast|lunch|dinner|snack)\s*[:,-]?)\s+/i, '')
      .replace(/\b(of|some|about|around|roughly|approx\.?|approximately)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function splitMealText(text) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return [];
    return cleaned
      .split(/\n|;|,|\s+\+\s+|\s+and\s+|\s+with\s+/i)
      .map(cleanPhrase)
      .filter(s => s.length >= 2);
  }

  function extractQtyUnit(phrase) {
    // Handle patterns like "6oz chicken", "200g rice", "1 1/2 cups oats", "2 eggs"
    let s = phrase.replace(/^(\d+(?:\.\d+)?)\s*(oz|g|grams?|lbs?|lb|ml|cups?|tbsp|tsp)\b/i, '$1 $2');
    const parts = s.split(/\s+/);
    let qty = null;
    let unit = null;
    let idx = 0;

    const q1 = parseQty(parts[0]);
    if (q1 != null) {
      qty = q1;
      idx = 1;
      // Mixed fraction like "1 1/2"
      if (parts[1] && /^\d+\/\d+$/.test(parts[1])) {
        qty += parseQty(parts[1]);
        idx = 2;
      }
      const uCand = (parts[idx] || '').toLowerCase().replace(/\.$/, '');
      if (UNIT_GRAMS[uCand] != null) {
        unit = uCand;
        idx++;
      } else if (uCand === 'fl' && (parts[idx + 1] || '').toLowerCase().startsWith('oz')) {
        unit = 'floz';
        idx += 2;
      }
    }
    const foodQuery = parts.slice(idx).join(' ').trim() || phrase;
    return { qty: qty || 1, hasExplicitQty: qty != null, unit, query: foodQuery };
  }

  function scaleMicro(micro, grams) {
    if (!micro) return null;
    const k = (Number(grams) || 0) / 100;
    const out = {};
    for (const key of G.CalerieDB.MICRO_KEYS) {
      out[key] = micro[key] != null ? Math.round(micro[key] * k * 1000) / 1000 : null;
    }
    return out;
  }

  function buildUsdaItem(food, grams, portionLabel, nameOverride) {
    const g = Math.max(1, Math.round(grams * 10) / 10);
    const k = g / 100;
    const rnd = (v, dec) => v == null ? null : Math.round(v * (dec ? 10 : 1)) / (dec ? 10 : 1);
    return {
      name: nameOverride || food.description.split(',').slice(0, 2).join(', '),
      brand: food.brand || '',
      portion: portionLabel || (g + ' g'),
      grams: g,
      qty: 1,
      kcal: Math.round((food.kcal || 0) * k),
      protein: rnd((food.protein || 0) * k, 1),
      carbs: rnd((food.carbs || 0) * k, 1),
      fat: rnd((food.fat || 0) * k, 1),
      fiber: food.fiber != null ? rnd(food.fiber * k, 1) : null,
      sugar: food.sugar != null ? rnd(food.sugar * k, 1) : null,
      sodium: food.sodium != null ? Math.round(food.sodium * k) : null,
      confidence: 0.9,
      source: 'usda',
      method: '',
      unit: null,
      liquid: !!food.liquid,
      g_per_ml: food.g_per_ml || null,
      micro: scaleMicro(food.micro, g),
      match: {
        fdc_id: food.fdc_id,
        description: food.description,
        dataset: food.dataset,
        brand: food.brand || '',
        liquid: !!food.liquid,
        g_per_ml: food.g_per_ml || null,
        kcal: food.kcal,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        fiber: food.fiber,
        sugar: food.sugar,
        sodium: food.sodium,
        micro: food.micro
      },
      ai: null
    };
  }

  function pickGramsForUnit(food, qty, unit, hasExplicitQty) {
    const portions = food.portions || [];
    if (unit) {
      // Exact weight unit (g, oz, lb, kg)
      if (['g', 'gram', 'grams', 'gm', 'oz', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds', 'kg'].includes(unit)) {
        const g = qty * UNIT_GRAMS[unit];
        return { grams: g, label: `${qty} ${unit}` };
      }
      // Try matching a USDA household portion with that unit name
      const uBase = unit.replace(/s$/, '');
      const pMatch = portions.find(p => p.label.toLowerCase().includes(uBase));
      if (pMatch && pMatch.grams > 0) {
        return { grams: qty * pMatch.grams, label: `${qty} ${unit}` };
      }
      if (UNIT_GRAMS[unit]) {
        return { grams: qty * UNIT_GRAMS[unit], label: `${qty} ${unit}` };
      }
    }
    // No explicit unit (e.g. "2 eggs", "1 banana", "chicken breast")
    if (portions.length) {
      // Prefer a sensible single-item or cup portion
      const pref = portions.find(p => /\b(large|medium|regular|1 |egg|slice|patty|fillet|breast|cup|serving)\b/i.test(p.label)) || portions[0];
      if (pref && pref.grams > 0) {
        return { grams: qty * pref.grams, label: hasExplicitQty ? `${qty} × ${pref.label}` : pref.label };
      }
    }
    return { grams: qty * 100, label: hasExplicitQty ? `${qty} × 100 g` : '100 g' };
  }

  async function parseMealTextOffline(text) {
    const t0 = Date.now();
    const phrases = splitMealText(text);
    const items = [];
    for (const ph of phrases) {
      const { qty, hasExplicitQty, unit, query } = extractQtyUnit(ph);
      let hits = await G.CalerieDB.searchFoods(query, 5);
      // Fallback: try singularizing plural food words ("eggs" -> "egg", "berries" -> "berry") or last noun ("jasmine rice" -> "rice")
      if (!hits.length) {
        const sing = query.replace(/\bies\b/gi, 'y').replace(/\bs\b/gi, '');
        if (sing !== query) hits = await G.CalerieDB.searchFoods(sing, 5);
      }
      if (!hits.length && query.includes(' ')) {
        const tail = query.split(/\s+/).slice(-1)[0].replace(/\bs\b/gi, '');
        if (tail.length >= 3) hits = await G.CalerieDB.searchFoods(tail, 5);
      }
      if (hits.length) {
        const best = hits[0];
        const { grams, label } = pickGramsForUnit(best, qty, unit, hasExplicitQty);
        items.push(buildUsdaItem(best, grams, label, query));
      }
    }
    const name = items.length
      ? items.slice(0, 3).map(i => i.name.charAt(0).toUpperCase() + i.name.slice(1)).join(' & ').slice(0, 60)
      : '';
    return {
      empty: items.length === 0,
      name,
      items,
      health_score: null,
      model: 'Local USDA Parser (Offline)',
      ms: Date.now() - t0,
      notes: []
    };
  }

  /* ---------- Direct Open Food Facts Barcode Lookup ---------- */
  async function lookupBarcode(code) {
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length < 6) throw new Error('Invalid barcode');
    const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`, {
      headers: { 'Accept': 'application/json' }
    });
    if (!resp.ok) throw new Error('Product not found in Open Food Facts.');
    const j = await resp.json();
    if (!j || j.status !== 1 || !j.product) throw new Error('Product not found in Open Food Facts.');
    const p = j.product;
    const n = p.nutriments || {};
    const kcal = n['energy-kcal_100g'] != null ? Number(n['energy-kcal_100g'])
      : (n['energy-kj_100g'] != null ? Math.round(Number(n['energy-kj_100g']) / 4.184) : null);
    const protein = n.proteins_100g != null ? Number(n.proteins_100g) : 0;
    const carbs = n.carbohydrates_100g != null ? Number(n.carbohydrates_100g) : 0;
    const fat = n.fat_100g != null ? Number(n.fat_100g) : 0;
    const fiber = n.fiber_100g != null ? Number(n.fiber_100g) : null;
    const sugar = n.sugars_100g != null ? Number(n.sugars_100g) : null;
    const sodium = n.sodium_100g != null ? Math.round(Number(n.sodium_100g) * 1000) : null;
    const grams = Number(p.serving_quantity) > 0 ? Number(p.serving_quantity) : 100;
    const name = [p.brands ? p.brands.split(',')[0].trim() : '', p.product_name || 'Packaged food'].filter(Boolean).join(' ');
    const micro = {
      vit_a: n['vitamin-a_100g'] != null ? Number(n['vitamin-a_100g']) * 1e6 : null,
      vit_c: n['vitamin-c_100g'] != null ? Number(n['vitamin-c_100g']) * 1000 : null,
      vit_d: n['vitamin-d_100g'] != null ? Number(n['vitamin-d_100g']) * 1e6 : null,
      vit_e: null, vit_k: null,
      b12: n['vitamin-b12_100g'] != null ? Number(n['vitamin-b12_100g']) * 1e6 : null,
      folate: null,
      iron: n.iron_100g != null ? Number(n.iron_100g) * 1000 : null,
      calcium: n.calcium_100g != null ? Number(n.calcium_100g) * 1000 : null,
      magnesium: n.magnesium_100g != null ? Number(n.magnesium_100g) * 1000 : null,
      potassium: n.potassium_100g != null ? Number(n.potassium_100g) * 1000 : null,
      zinc: n.zinc_100g != null ? Number(n.zinc_100g) * 1000 : null,
      omega3: null,
      satfat: n['saturated-fat_100g'] != null ? Number(n['saturated-fat_100g']) : null,
      chol: n.cholesterol_100g != null ? Number(n.cholesterol_100g) * 1000 : null
    };
    return {
      code: clean,
      name,
      dataset: 'Open Food Facts',
      has_nutrition: kcal != null,
      kcal: kcal || 0,
      protein, carbs, fat, fiber, sugar, sodium, micro,
      grams,
      serving: p.serving_size || `${grams} g`,
      liquid: /ml|cl|l\b/i.test(p.serving_size || '')
    };
  }

  /* ---------- Built-in Calerie AI (zero-setup Cloudflare proxy) + Optional BYOK / Ollama ---------- */
  const CALERIE_AI_URL = 'https://ai.calerie.ai/v1/analyze';

  function isAIActive(aiCfg) {
    const prov = (aiCfg && aiCfg.provider) || 'calerie';
    if (prov === 'offline' || prov === 'none') return false;
    if (prov === 'calerie') return true;
    return !!(aiCfg && (aiCfg.api_key || aiCfg.ollama_url));
  }

  async function callVisionOrTextAI(aiCfg, prompt, imageDataUrl) {
    const prov = (aiCfg && aiCfg.provider) || 'calerie';
    if (prov === 'none' || prov === 'offline') return null;

    if (prov === 'calerie') {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 25000);
      try {
        const r = await fetch(CALERIE_AI_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({ prompt, image: imageDataUrl || undefined, json: true })
        });
        if (!r.ok) throw new Error('Calerie AI error ' + r.status);
        const j = await r.json();
        return { text: j.text || (j.message && j.message.content) || '', model: j.model || 'Calerie AI' };
      } finally {
        clearTimeout(timer);
      }
    }

    if (prov === 'ollama' && aiCfg.ollama_url) {
      const base = aiCfg.ollama_url.replace(/\/+$/, '');
      const model = aiCfg.model || 'qwen2.5vl:7b';
      const msg = { role: 'user', content: prompt };
      if (imageDataUrl) msg.images = [imageDataUrl.replace(/^data:image\/[^;]+;base64,/, '')];
      const r = await fetch(base + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [msg], stream: false, format: 'json' })
      });
      if (!r.ok) throw new Error('Ollama error ' + r.status);
      const j = await r.json();
      return { text: j.message && j.message.content || '', model };
    }

    if ((prov === 'openai' || prov === 'openrouter') && aiCfg.api_key) {
      const url = prov === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';
      const model = aiCfg.model || (prov === 'openrouter' ? 'openai/gpt-4o-mini' : 'gpt-4o-mini');
      const content = [{ type: 'text', text: prompt }];
      if (imageDataUrl) content.push({ type: 'image_url', image_url: { url: imageDataUrl } });
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + aiCfg.api_key },
        body: JSON.stringify({ model, messages: [{ role: 'user', content }], response_format: { type: 'json_object' } })
      });
      if (!r.ok) throw new Error(`${prov} error ${r.status}`);
      const j = await r.json();
      return { text: j.choices?.[0]?.message?.content || '', model };
    }

    if (prov === 'gemini' && aiCfg.api_key) {
      const model = aiCfg.model || 'gemini-2.0-flash';
      const parts = [{ text: prompt }];
      if (imageDataUrl) {
        const m = imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
        if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
      }
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiCfg.api_key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } })
      });
      if (!r.ok) throw new Error('Gemini error ' + r.status);
      const j = await r.json();
      return { text: j.candidates?.[0]?.content?.parts?.[0]?.text || '', model };
    }

    if (prov === 'anthropic' && aiCfg.api_key) {
      const model = aiCfg.model || 'claude-3-5-haiku-latest';
      const content = [];
      if (imageDataUrl) {
        const m = imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
        if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
      }
      content.push({ type: 'text', text: prompt });
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': aiCfg.api_key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({ model, max_tokens: 1024, messages: [{ role: 'user', content }] })
      });
      if (!r.ok) throw new Error('Claude error ' + r.status);
      const j = await r.json();
      return { text: j.content?.[0]?.text || '', model };
    }
    return null;
  }

  function extractJson(txt) {
    const s = String(txt || '').trim();
    const m = s.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : s);
  }

  async function analyzeMealWithAI(aiCfg, { text, image }) {
    const t0 = Date.now();
    const prompt = `Return ONLY valid JSON: {"name":"short meal name","items":[{"name":"generic food name","grams":150,"portion":"1 cup","kcal":200,"protein":20,"carbs":10,"fat":8}]}. ` +
      (text ? `Meal description: ${text}` : 'Identify every food item and estimate grams in this photo.');
    const res = await callVisionOrTextAI(aiCfg, prompt, image);
    if (!res) return null;
    const parsed = extractJson(res.text);
    const items = [];
    for (const raw of (parsed.items || [])) {
      const hits = await G.CalerieDB.searchFoods(raw.name || '', 3);
      const grams = Math.max(1, Number(raw.grams) || 100);
      if (hits.length) {
        const it = buildUsdaItem(hits[0], grams, raw.portion || (grams + ' g'), raw.name);
        it.ai = { kcal: Number(raw.kcal) || it.kcal, protein: Number(raw.protein) || it.protein, carbs: Number(raw.carbs) || it.carbs, fat: Number(raw.fat) || it.fat };
        items.push(it);
      } else {
        items.push({
          name: raw.name || 'Food', brand: '', portion: raw.portion || (grams + ' g'), grams, qty: 1,
          kcal: Math.round(Number(raw.kcal) || 0), protein: Number(raw.protein) || 0, carbs: Number(raw.carbs) || 0, fat: Number(raw.fat) || 0,
          fiber: null, sugar: null, sodium: null, confidence: 0.7, source: 'ai', method: '', unit: null, liquid: false, g_per_ml: null, micro: null, match: null, ai: null
        });
      }
    }
    return { empty: items.length === 0, name: parsed.name || 'Meal', items, health_score: null, model: res.model, ms: Date.now() - t0, notes: [] };
  }

  async function analyzeSupplementWithAI(aiCfg, image) {
    const t0 = Date.now();
    const prompt = `Read this Supplement Facts or Nutrition Facts label and return ONLY valid JSON: {"name":"product name","brand":"brand","serving_label":"e.g. 2 scoops","macros":{"kcal":null,"protein":null,"carbs":null,"fat":null},"micro":{"vit_a":null,"vit_c":null,"vit_d":null,"vit_e":null,"vit_k":null,"b12":null,"folate":null,"iron":null,"calcium":null,"magnesium":null,"potassium":null,"zinc":null,"omega3":null,"satfat":null,"chol":null},"other":[{"name":"ingredient","amount":100,"unit":"mg"}]}. Units: vit_a/vit_d/vit_k/b12/folate in mcg, omega3/satfat/protein/carbs/fat in g, kcal in calories, others in mg. Use null if not listed.`;
    const res = await callVisionOrTextAI(aiCfg, prompt, image);
    if (!res) return null;
    const p = extractJson(res.text);
    return {
      name: p.name || '', brand: p.brand || '', serving_label: p.serving_label || '1 serving',
      macros: p.macros || {}, micro: p.micro || {}, other: Array.isArray(p.other) ? p.other : [],
      photo: image, model: res.model, ms: Date.now() - t0, notes: []
    };
  }

  async function analyzeLabelWithAI(aiCfg, image) {
    const t0 = Date.now();
    const prompt = `Read this Nutrition Facts label and return ONLY valid JSON: {"name":"product name","brand":"brand","serving_label":"e.g. 1 bar (40g)","grams":40,"servings_per_container":1,"kcal":180,"protein":10,"carbs":20,"fat":7,"fiber":3,"sugar":5,"sodium":150,"micro":{}}.`;
    const res = await callVisionOrTextAI(aiCfg, prompt, image);
    if (!res) return null;
    const p = extractJson(res.text);
    return {
      name: p.name || 'Packaged food', brand: p.brand || '', serving_label: p.serving_label || '1 serving',
      grams: Number(p.grams) || 100, servings_per_container: Number(p.servings_per_container) || null,
      kcal: Number(p.kcal) || 0, protein: Number(p.protein) || 0, carbs: Number(p.carbs) || 0, fat: Number(p.fat) || 0,
      fiber: p.fiber != null ? Number(p.fiber) : null, sugar: p.sugar != null ? Number(p.sugar) : null,
      sodium: p.sodium != null ? Number(p.sodium) : null, micro: p.micro || {},
      photo: image, model: res.model, ms: Date.now() - t0, notes: []
    };
  }

  /* ---------- 100% Offline OCR Label Reader (Tesseract.js bundled in vendor/ocr/) ---------- */
  let _ocrWorker = null;
  let _ocrLoading = null;

  async function getOcrWorker() {
    if (_ocrWorker) return _ocrWorker;
    if (_ocrLoading) return _ocrLoading;
    _ocrLoading = (async () => {
      const base = new URL('./vendor/ocr/', location.href).href;
      if (!G.Tesseract) {
        await new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = base + 'tesseract.min.js';
          s.onload = res;
          s.onerror = () => rej(new Error('Failed to load offline OCR engine'));
          document.head.appendChild(s);
        });
      }
      const w = await G.Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base.replace(/\/$/, ''),
        workerBlobURL: false,
        cacheMethod: 'none'
      });
      await w.setParameters({ tessedit_pageseg_mode: '6' });
      _ocrWorker = w;
      return w;
    })();
    return _ocrLoading;
  }

  async function buildLabelPasses(dataUrl) {
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = dataUrl;
      });
      const scale = Math.min(2, Math.max(1, 1800 / Math.max(img.width, img.height)));
      const W = Math.round(img.width * scale);
      const H = Math.round(img.height * scale);
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, W, H);
      const src = ctx.getImageData(0, 0, W, H);
      const sd = src.data;
      const gray = new Uint8Array(W * H);
      for (let i = 0, j = 0; i < sd.length; i += 4, j++) {
        gray[j] = (0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2]) | 0;
      }
      // Integral image for fast O(1) local mean illumination estimation
      const integ = new Float64Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) {
        let rowSum = 0;
        const rowOff = (y + 1) * (W + 1);
        const prevOff = y * (W + 1);
        const gOff = y * W;
        for (let x = 0; x < W; x++) {
          rowSum += gray[gOff + x];
          integ[rowOff + x + 1] = integ[prevOff + x + 1] + rowSum;
        }
      }
      const makePass = (mode) => {
        const out = ctx.createImageData(W, H);
        const od = out.data;
        const rad = mode === 'bin' ? Math.max(12, Math.round(Math.min(W, H) * 0.025)) : Math.max(18, Math.round(Math.min(W, H) * 0.035));
        for (let y = 0; y < H; y++) {
          const y1 = Math.max(0, y - rad), y2 = Math.min(H - 1, y + rad);
          const r1 = y1 * (W + 1), r2 = (y2 + 1) * (W + 1);
          const gRow = y * W;
          for (let x = 0; x < W; x++) {
            const x1 = Math.max(0, x - rad), x2 = Math.min(W - 1, x + rad);
            const area = (x2 - x1 + 1) * (y2 - y1 + 1);
            const mean = (integ[r2 + x2 + 1] - integ[r1 + x2 + 1] - integ[r2 + x1] + integ[r1 + x1]) / area;
            const gVal = gray[gRow + x];
            let v;
            if (mode === 'bin') {
              v = gVal < mean * 0.88 ? 0 : 255;
            } else {
              const ratio = mean > 8 ? gVal / mean : 1;
              v = Math.round(Math.max(0, Math.min(1, (ratio - 0.70) / 0.26)) * 255);
            }
            const o = (gRow + x) * 4;
            od[o] = od[o + 1] = od[o + 2] = v;
            od[o + 3] = 255;
          }
        }
        ctx.putImageData(out, 0, 0);
        return c.toDataURL('image/png');
      };
      return [makePass('bin'), makePass('flat')];
    } catch (e) {
      return [dataUrl];
    }
  }

  async function ocrImageOffline(dataUrl) {
    const passes = await buildLabelPasses(dataUrl);
    const w = await getOcrWorker();
    const texts = [];
    for (const img of passes) {
      const { data } = await w.recognize(img);
      if (data && data.text) texts.push(data.text);
    }
    return texts;
  }

  function numAfter(text, regex) {
    const m = text.match(regex);
    if (!m) return null;
    const v = parseFloat(String(m[1]).replace(/,/g, ''));
    return isNaN(v) ? null : v;
  }

  function convertMicro(val, unit, targetUnit, key) {
    if (val == null || isNaN(val)) return null;
    let u = (unit || '').toLowerCase().replace(/\s+/g, '');
    // Common Tesseract OCR confusions for mcg
    if (u === 'meg' || u === 'mog' || u === 'meq' || u === 'mcq' || u === 'ncg' || u === 'µg' || u === 'ug') u = 'mcg';
    if (u === 'mq' || u === 'rng') u = 'mg';
    if (u === '1u' || u === 'lu') u = 'iu';
    if (key === 'vit_d' && u === 'iu') return Math.round(val * 0.025 * 100) / 100;
    if (key === 'vit_a' && u === 'iu') return Math.round(val * 0.3 * 100) / 100;
    if (key === 'vit_e' && u === 'iu') return Math.round(val * 0.67 * 100) / 100;
    if (targetUnit === 'mcg') {
      if (u === 'mg') return val * 1000;
      if (u === 'g') return val * 1e6;
      return val;
    }
    if (targetUnit === 'mg') {
      if (u === 'g') return val * 1000;
      if (u === 'mcg') return Math.round((val / 1000) * 1000) / 1000;
      return val;
    }
    if (targetUnit === 'g') {
      if (u === 'mg') return Math.round((val / 1000) * 1000) / 1000;
      return val;
    }
    return val;
  }

  function extractMicrosFromOcr(texts) {
    const list = Array.isArray(texts) ? texts : [String(texts || '')];
    const U_MCG = '(mcg|meg|mog|meq|mcq|µg|ug|mg|iu|1u)';
    const U_MG = '(mg|mq|g|mcg|meg|mog|µg|ug|iu)';
    const VIT = 'v[il1t]{1,2}t?am[il1]n';
    const specs = [
      ['vit_a', 'mcg', new RegExp(`(?:${VIT}|tamin)\\s*a\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MCG}\\b`, 'i')],
      ['vit_c', 'mg', new RegExp(`(?:${VIT}|tamin)\\s*c\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MG}\\b`, 'i')],
      ['vit_d', 'mcg', new RegExp(`(?:${VIT}|tamin)\\s*d[23]?\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MCG}\\b`, 'i')],
      ['vit_e', 'mg', new RegExp(`(?:${VIT}|tamin)\\s*e\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MG}\\b`, 'i')],
      ['vit_k', 'mcg', new RegExp(`(?:${VIT}|tamin)\\s*k[12]?\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MCG}\\b`, 'i')],
      ['b12', 'mcg', new RegExp(`(?:(?:${VIT}|tamin)\\s*)?b[\\s-]*12\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MCG}\\b`, 'i')],
      ['folate', 'mcg', new RegExp(`(?:folat[ec]|folic\\s*acid)\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MCG}\\b`, 'i')],
      ['iron', 'mg', new RegExp(`\\biron\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MG}\\b`, 'i')],
      ['calcium', 'mg', new RegExp(`\\bcal[ce][il1]?um\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*(mg|mq|g)\\b`, 'i')],
      ['magnesium', 'mg', new RegExp(`\\bmagnes[il1]um\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*(mg|mq|g)\\b`, 'i')],
      ['potassium', 'mg', new RegExp(`\\bpotass[il1]um\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*(mg|mq|g)\\b`, 'i')],
      ['zinc', 'mg', new RegExp(`\\bz[il1]nc\\s*[^0-9\\n|]{0,14}(\\d+(?:[.,]\\d+)?)\\s*${U_MG}\\b`, 'i')],
      ['omega3', 'g', /(?:omega[\s-]*3|epa\s*\+?\s*dha|fish\s*oil)\s*[^0-9\n|]{0,18}(\d+(?:[.,]\d+)?)\s*(mg|g)\b/i],
      ['satfat', 'g', /saturated\s*fat\s*[^0-9\n|]{0,14}(\d+(?:[.,]\d+)?)\s*(g|mg)\b/i],
      ['chol', 'mg', /cholesterol\s*[^0-9\n|]{0,14}(\d+(?:[.,]\d+)?)\s*(mg|g)\b/i]
    ];
    const MAX_SANE = {
      vit_a: 15000, vit_c: 5000, vit_d: 1000, vit_e: 2000, vit_k: 2000,
      b12: 10000, folate: 5000, iron: 200, calcium: 3000, magnesium: 2000,
      potassium: 5000, zinc: 200, omega3: 15, satfat: 100, chol: 2000
    };
    const micro = {};
    for (const [k, targetUnit, rx] of specs) {
      const cands = [];
      for (const text of list) {
        const m = text.match(rx);
        if (m) {
          const raw = parseFloat(m[1].replace(',', '.'));
          let unit = m[2];
          // Prevent OCR reading "140 mg" as "14 g" -> 14000 mg
          const conv = convertMicro(raw, unit, targetUnit, k);
          const cap = MAX_SANE[k] || 1e9;
          if (conv != null && conv > 0 && conv <= cap) cands.push(conv);
          else if (raw > 0 && raw <= cap && (targetUnit === 'mg' || targetUnit === 'mcg')) cands.push(raw);
        }
      }
      if (cands.length) {
        // Prefer values with >=2 digits (e.g. 80 over dropped-digit 8), but smallest plausible among those
        const multi = cands.filter(v => v >= 10);
        const pool = multi.length ? multi : cands;
        pool.sort((a, b) => a - b);
        micro[k] = pool[0];
      }
    }
    return { micro, found: Object.keys(micro).length };
  }

  async function rotateDataUrl90(dataUrl) {
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = dataUrl; });
      const c = document.createElement('canvas');
      c.width = img.height; c.height = img.width;
      const ctx = c.getContext('2d');
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      return c.toDataURL('image/jpeg', 0.92);
    } catch (e) { return dataUrl; }
  }

  async function analyzeSupplementOfflineOcr(image) {
    const t0 = Date.now();
    let texts = await ocrImageOffline(image);
    let { micro, found } = extractMicrosFromOcr(texts);
    if (found === 0) {
      const rot = await rotateDataUrl90(image);
      const rotTexts = await ocrImageOffline(rot);
      const rotRes = extractMicrosFromOcr(rotTexts);
      if (rotRes.found > 0) { texts = rotTexts; micro = rotRes.micro; found = rotRes.found; image = rot; }
    }
    const combined = texts.join('\n');
    const servM = combined.match(/serving\s*size\s*[:\-]?\s*(\d+(?:\.\d+)?\s*(?:tablets?|capsules?|softgels?|gummies?|gummy|scoops?|drops?|packets?|lozenges?|chews?|ml|g))/i)
      || combined.match(/serving\s*size\s*[:\-]?\s*([A-Za-z0-9\s()\/.-]{2,24})/i);
    const serving_label = servM ? servM[1].trim() : '1 serving';

    const KNOWN_OTHER = [
      ['Thiamin', /\b(?:thiamin|vitamin\s*b1)\b/i],
      ['Riboflavin', /\b(?:riboflavin|vitamin\s*b2)\b/i],
      ['Niacin', /\b(?:niacin|vitamin\s*b3)\b/i],
      ['Vitamin B6', /\b(?:vitamin\s*b[6s]|pyridoxine)\b/i],
      ['Biotin', /\b[bc]iotin\b/i],
      ['Pantothenic Acid', /\bpantothenic\s*acid\b/i],
      ['Iodine', /\biodine\b/i],
      ['Selenium', /\bselenium\b/i],
      ['Copper', /\bcopper\b/i],
      ['Manganese', /\bmanganese\b/i],
      ['Chromium', /\bchromium\b/i],
      ['Molybdenum', /\bmolybdenum\b/i],
      ['Chloride', /\bch[il1]orid[eg]\b/i],
      ['Boron', /\bboron\b/i],
      ['Choline', /\bcholine\b/i],
      ['CoQ10', /\b(?:coq10|coenzyme\s*q10)\b/i],
      ['Creatine', /\bcreatine\b/i],
      ['Ashwagandha', /\bashwagandha\b/i],
      ['Turmeric Extract', /\bturmeric\b/i],
      ['Beet Root Powder', /\bbeet\s*\(?root\)?/i]
    ];
    const otherMap = new Map();
    const U_ANY = '(mcg|meg|mog|meq|µg|ug|mg|g|iu)';
    for (const [label, nameRx] of KNOWN_OTHER) {
      for (const text of texts) {
        const lines = text.split(/\r?\n/);
        for (const ln of lines) {
          if (!nameRx.test(ln)) continue;
          const m = ln.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${U_ANY}\\b`, 'i'));
          if (m) {
            let unit = m[2].toLowerCase();
            if (unit === 'meg' || unit === 'mog' || unit === 'meq' || unit === 'µg' || unit === 'ug') unit = 'mcg';
            if (!otherMap.has(label)) otherMap.set(label, { name: label, amount: parseFloat(m[1]), unit });
          }
        }
      }
    }
    const other = Array.from(otherMap.values()).slice(0, 14);
    const macros = {};
    const mkcal = numAfter(combined, /calories\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)/i);
    const mprot = numAfter(combined, /protein\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i);
    const mcarb = numAfter(combined, /total\s*carb(?:ohydrate)?s?\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i);
    const mfat = numAfter(combined, /total\s*fat\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i);
    if (mkcal != null && mkcal > 0 && mkcal <= 2000) macros.kcal = Math.round(mkcal);
    if (mprot != null && mprot > 0 && mprot <= 200) macros.protein = Math.round(mprot * 10) / 10;
    if (mcarb != null && mcarb > 0 && mcarb <= 300) macros.carbs = Math.round(mcarb * 10) / 10;
    if (mfat != null && mfat > 0 && mfat <= 150) macros.fat = Math.round(mfat * 10) / 10;
    const hasMacros = Object.keys(macros).length > 0;
    const notes = found || other.length || hasMacros
      ? [`Read ${hasMacros ? Object.keys(macros).length + ' macro + ' : ''}${found} tracked vitamin/mineral value${found === 1 ? '' : 's'}${other.length ? ` + ${other.length} other ingredient${other.length === 1 ? '' : 's'}` : ''} offline on your phone.`]
      : ['Could not read clear numbers from that photo — hold closer to the Supplement Facts panel in good light, or enter the numbers below.'];
    return {
      name: '', brand: '', serving_label, macros, micro, other,
      photo: image, model: 'Offline OCR (on-device)', ms: Date.now() - t0, notes
    };
  }

  async function analyzeLabelOfflineOcr(image) {
    const t0 = Date.now();
    const texts = await ocrImageOffline(image);
    const text = texts.join('\n');
    const kcal = numAfter(text, /calories\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)/i) || 0;
    const fat = numAfter(text, /total\s*fat\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i) || 0;
    const carbs = numAfter(text, /total\s*carb(?:ohydrate)?s?\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i) || 0;
    const protein = numAfter(text, /protein\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i) || 0;
    const fiber = numAfter(text, /(?:dietary\s*)?fib(?:er|re)\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i);
    const sugar = numAfter(text, /(?:total\s*)?sugars?\b[^0-9\n]{0,16}(\d+(?:\.\d+)?)\s*g?/i);
    const sodium = numAfter(text, /sodium\b[^0-9\n]{0,16}(\d+(?:,\d+)?(?:\.\d+)?)\s*(?:mg)?/i);
    const servM = text.match(/serving\s*size\s*[:\-]?\s*([^\n]{2,40})/i);
    const serving_label = servM ? servM[1].trim() : '1 serving';
    const gM = serving_label.match(/(\d+(?:\.\d+)?)\s*(?:g|ml)\b/i) || text.match(/\((\d+(?:\.\d+)?)\s*g\)/i);
    const grams = gM ? parseFloat(gM[1]) : 100;
    const spc = numAfter(text, /(\d+(?:\.\d+)?)\s*servings?\s*per\s*container/i) || numAfter(text, /servings?\s*per\s*container[^0-9\n]{0,12}(\d+(?:\.\d+)?)/i);
    const { micro } = extractMicrosFromOcr(texts);
    const foundAny = kcal > 0 || protein > 0 || carbs > 0 || fat > 0;
    return {
      name: '', brand: '', serving_label, grams, servings_per_container: spc,
      kcal, protein, carbs, fat, fiber, sugar, sodium, micro,
      photo: image, model: 'Offline OCR (on-device)', ms: Date.now() - t0,
      notes: foundAny ? ['Read offline on your phone — double-check the numbers against the pack.']
        : ['Could not read clear numbers — try a sharper, well-lit close-up of the Nutrition Facts panel, or enter them below.']
    };
  }

  G.CalerieAI = {
    isAIActive,
    parseMealTextOffline,
    lookupBarcode,
    callVisionOrTextAI,
    analyzeMealWithAI,
    analyzeSupplementWithAI,
    analyzeLabelWithAI,
    analyzeSupplementOfflineOcr,
    analyzeLabelOfflineOcr
  };
})(window);
