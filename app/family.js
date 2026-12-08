/* Calerie.ai Group / Community: Local WhatsApp Chapters, 1-Tap Check-ins, Shared Meals & P2P QR Share.
   100% private, zero copy-paste codes, zero corporate cloud. */
'use strict';

function renderQrSvg(text) {
  try {
    if (typeof window.qrcode !== 'function') return '';
    const qr = window.qrcode(0, 'M');
    qr.addData(String(text));
    qr.make();
    return qr.createSvgTag({ scalable: true, margin: 2 });
  } catch (e) {
    return '';
  }
}

function b64uEncode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uDecode(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function openWhatsApp(text) {
  // Direct location navigation guarantees Android WebView's shouldOverrideUrlLoading opens WhatsApp natively
  window.location.href = 'https://wa.me/?text=' + encodeURIComponent(text);
}

async function shareOrCopy(title, text, url) {
  try {
    if (navigator.share) {
      await navigator.share(url ? { title, text, url } : { title, text });
      return true;
    }
  } catch (e) {}
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
      toast('Copied to clipboard');
      return true;
    }
  } catch (e) {}
  toast('Ready to share');
  return false;
}

const APP_SHARE_BASE = 'https://iamflipse.github.io/calerie-ai/app/';

async function renderFamily(el) {
  const day = today();
  const d = await GET('/api/community?date=' + day);
  if (S.tab !== 'family') return;

  const g = d.group;
  const me = d.me;
  const todayMeals = d.today_meals || [];
  const prettyDay = dparse(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const checkinText = `Calerie.ai · ${prettyDay}\n🔥 ${me.streak}-day streak · ${fmt(me.steps)} steps · ${me.daylight_min}m sun · ${me.protein}g protein`;

  el.innerHTML = `<header class="top">
      <h2 class="title">Group</h2>
      <button class="btn sm soft" id="commQrApp">${icon('share')}Share app</button>
    </header>

    ${g ? `<div class="comm-hero">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div class="eyebrow">Local Group${g.city ? ' · ' + esc(g.city) : ''}</div>
            <h3>${esc(g.name)}</h3>
            ${g.meetup ? `<div class="sub">Next meetup · <strong style="color:#fff">${esc(g.meetup)}</strong></div>` : ''}
          </div>
          <button class="btn sm soft" id="commEditGrp" style="min-height:34px;padding:0 12px;font-size:12.5px">Edit</button>
        </div>
        <div class="comm-row" style="margin-top:16px">
          ${g.whatsapp_url ? `<a class="btn sm wa-btn" href="${esc(g.whatsapp_url)}" style="text-decoration:none;text-align:center">Open WhatsApp</a>` : ''}
          <button class="btn sm soft" id="commInvite">Invite QR</button>
        </div>
      </div>`
    : `<div class="comm-hero">
        <div class="eyebrow">Local Chapter · Zero Cloud</div>
        <h3>Your Local Group</h3>
        <div class="sub">Link your local Calerie.ai WhatsApp group or household so your crew has 1-tap check-ins, meetups, and meal sharing.</div>
        <div class="comm-row" style="margin-top:16px">
          <button class="btn sm" id="commCreateGrp" style="background:#FFFFFF;color:#111316">Set up my group</button>
        </div>
      </div>`}

    <div class="section"><h3>Today’s Check-in</h3><span class="link">${esc(prettyDay)}</span></div>
    <div class="card" style="padding:16px;margin-bottom:12px">
      <div class="comm-stats">
        <div class="comm-stat"><b>${me.streak}d</b><small>Streak</small></div>
        <div class="comm-stat"><b>${fmt(me.steps)}</b><small>Steps</small></div>
        <div class="comm-stat"><b>${me.daylight_min}m</b><small>Sun</small></div>
        <div class="comm-stat"><b>${me.protein}g</b><small>Protein</small></div>
      </div>
      <div class="comm-row">
        <button class="btn sm wa-btn" id="commWaChk">Drop in WhatsApp</button>
        <button class="btn sm soft" id="commShareChk">Share</button>
      </div>
      <p class="note" style="margin:10px 2px 0;font-size:12px">Drops a clean 1-line check-in to your group chat. Blood work never leaves your phone.</p>
    </div>

    <div class="section"><h3>Share a Meal</h3><span class="link">${todayMeals.length ? todayMeals.length + ' today' : ''}</span></div>
    ${todayMeals.length
      ? `<div class="card list" style="margin-bottom:12px">${todayMeals.map(m => `<button class="li" data-sharemeal="${m.id}">
          <span class="k">${esc(m.name)}<small>${fmt(m.kcal)} kcal · P ${r1(m.protein)}g · C ${r1(m.carbs)}g · F ${r1(m.fat)}g</small></span>
          <span class="v" style="color:var(--good);font-weight:700;font-size:13px">WhatsApp ${icon('right')}</span>
        </button>`).join('')}</div>`
      : `<div class="card" style="padding:14px 16px;margin-bottom:12px">
          <p class="note" style="margin:0">Log a meal on Home to drop a 1-tap copyable meal card into your WhatsApp group.</p>
        </div>`}

    <div class="section"><h3>Peer-to-Peer</h3></div>
    <div class="card" style="padding:16px">
      <div style="font-weight:800;font-size:16px;margin-bottom:4px">Give Calerie.ai to a friend</div>
      <p class="note" style="margin:0 0 12px">No App Store, no gatekeepers. Show your QR code at a meetup or start a local group in your city.</p>
      <div class="comm-row">
        <button class="btn sm" id="commQrApp2">Show QR</button>
        <button class="btn sm wa-btn" id="commWaApp">WhatsApp</button>
        <a class="btn sm soft" href="https://iamflipse.github.io/calerie-ai/#community" style="text-decoration:none;text-align:center">Lead a group</a>
      </div>
    </div>`;

  /* ---------- Event wiring ---------- */
  const openGroupEditor = (existing) => {
    const sh = openSheet(`<h2>${existing ? 'Edit Local Group' : 'Set Up Your Local Group'}</h2>
      <div class="card list" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
        <label>Group name<input class="inp" id="gname" placeholder="Austin Morning Walkers" value="${esc(existing ? existing.name : '')}" style="height:44px;margin-top:4px"></label>
        <label>City (optional)<input class="inp" id="gcity" placeholder="Austin, TX" value="${esc(existing ? existing.city : '')}" style="height:44px;margin-top:4px"></label>
        <label>Next meetup (optional)<input class="inp" id="gmeet" placeholder="Sat 8:00 AM · Town Lake Trail" value="${esc(existing ? existing.meetup : '')}" style="height:44px;margin-top:4px"></label>
        <label>WhatsApp Group link<input class="inp" id="gwa" placeholder="https://chat.whatsapp.com/..." value="${esc(existing ? (existing.whatsapp_url || '') : '')}" style="height:44px;margin-top:4px"></label>
      </div>
      <button class="btn" id="gsave" style="margin-top:14px">Save group</button>
      ${existing ? '<button class="btn ghost" id="gleave" style="margin-top:8px;color:var(--danger)">Leave group</button>' : ''}`, { panel: true });
    $('#gsave', sh).onclick = async () => {
      const name = $('#gname', sh).value.trim();
      if (!name) return toast('Enter a group name');
      await POST('/api/community/group', {
        name, city: $('#gcity', sh).value.trim(),
        meetup: $('#gmeet', sh).value.trim(),
        whatsapp_url: $('#gwa', sh).value.trim()
      });
      await closeSheet();
      render();
      toast('Group saved');
    };
    if (existing && $('#gleave', sh)) {
      $('#gleave', sh).onclick = async () => {
        await POST('/api/community/group', { clear: true });
        await closeSheet();
        render();
        toast('Left group');
      };
    }
  };

  const showAppQr = () => {
    const url = 'https://iamflipse.github.io/calerie-ai/';
    const svg = renderQrSvg(url);
    const sh = openSheet(`<h2>Share Calerie.ai</h2>
      <p class="note" style="margin:0 0 14px">Point a friend’s phone camera at this QR code — works on iPhone &amp; Android with no App Store.</p>
      <div style="background:#fff;padding:18px;border-radius:18px;max-width:240px;margin:0 auto 14px">${svg}</div>
      <div class="comm-row">
        <button class="btn sm wa-btn" id="qrwa">WhatsApp</button>
        <button class="btn sm soft" id="qrshare">Share link</button>
      </div>`, { panel: true });
    $('#qrwa', sh).onclick = () => openWhatsApp('Check out Calerie.ai — free open-source personal longevity & nutrition tracker (100% private, runs on your phone):\n' + url);
    $('#qrshare', sh).onclick = () => shareOrCopy('Calerie.ai', 'Open-source personal longevity super intelligence — 100% on your own device.', url);
  };

  if ($('#commCreateGrp', el)) $('#commCreateGrp', el).onclick = () => openGroupEditor(null);
  if ($('#commEditGrp', el)) $('#commEditGrp', el).onclick = () => openGroupEditor(g);
  if ($('#commQrApp', el)) $('#commQrApp', el).onclick = showAppQr;
  if ($('#commQrApp2', el)) $('#commQrApp2', el).onclick = showAppQr;

  if ($('#commInvite', el)) {
    $('#commInvite', el).onclick = () => {
      const link = APP_SHARE_BASE + '?group=' + encodeURIComponent(b64uEncode({
        name: g.name, city: g.city || '', meetup: g.meetup || '', whatsapp_url: g.whatsapp_url || ''
      }));
      const svg = renderQrSvg(link);
      const sh = openSheet(`<h2>Invite to ${esc(g.name)}</h2>
        <p class="note" style="margin:0 0 12px">Scan this QR code or send the 1-tap invite link in WhatsApp — members join automatically.</p>
        ${svg ? `<div style="background:#fff;padding:16px;border-radius:18px;max-width:220px;margin:0 auto 12px">${svg}</div>` : ''}
        <div class="comm-row">
          <button class="btn sm wa-btn" id="grpwa">Send in WhatsApp</button>
          <button class="btn sm soft" id="grpshare">Copy link</button>
        </div>`, { panel: true });
      $('#grpwa', sh).onclick = () => openWhatsApp(`Join ${g.name} on Calerie.ai${g.meetup ? ' (' + g.meetup + ')' : ''}:\n${link}`);
      $('#grpshare', sh).onclick = () => shareOrCopy(`Join ${g.name}`, `Join ${g.name} on Calerie.ai:`, link);
    };
  }

  $('#commWaChk', el).onclick = () => openWhatsApp(checkinText);
  $('#commShareChk', el).onclick = () => shareOrCopy('Calerie.ai Check-in', checkinText);
  if ($('#commWaApp', el)) $('#commWaApp', el).onclick = () => openWhatsApp('Check out Calerie.ai — free open-source personal longevity & nutrition tracker (100% private, runs on your phone):\nhttps://iamflipse.github.io/calerie-ai/');

  el.addEventListener('click', e => {
    const b = e.target.closest('[data-sharemeal]');
    if (!b) return;
    const m = todayMeals.find(x => String(x.id) === String(b.dataset.sharemeal));
    if (!m) return;
    const link = APP_SHARE_BASE + '?meal=' + encodeURIComponent(b64uEncode({
      name: m.name, kcal: Math.round(m.kcal || 0),
      protein: r1(m.protein || 0), carbs: r1(m.carbs || 0), fat: r1(m.fat || 0)
    }));
    openWhatsApp(`${m.name} — ${fmt(m.kcal)} kcal · ${r1(m.protein)}g P · ${r1(m.carbs)}g C · ${r1(m.fat)}g F\nLog in 1 tap: ${link}`);
  });
}

/* Auto-handle 1-tap ?group= and ?meal= links on boot */
async function handleCommunityLinks() {
  try {
    const sp = new URLSearchParams(location.search);
    const grp = sp.get('group');
    const meal = sp.get('meal');
    if (grp) {
      const g = b64uDecode(grp);
      if (g && g.name) {
        await POST('/api/community/group', g);
        history.replaceState({ depth: 0 }, '', location.pathname);
        S.tab = 'family'; render();
        toast('Joined ' + g.name, 3000);
      }
    } else if (meal) {
      const m = b64uDecode(meal);
      if (m && m.name) {
        const it = {
          name: m.name, brand: '', portion: '1 serving', grams: 100, qty: 1,
          kcal: Number(m.kcal) || 0, protein: Number(m.protein) || 0, carbs: Number(m.carbs) || 0, fat: Number(m.fat) || 0,
          fiber: null, sugar: null, sodium: null, source: 'manual', micro: null, match: null, ai: null
        };
        await POST('/api/meals', { day: today(), name: m.name, source: 'manual', servings: 1, items: [it] });
        history.replaceState({ depth: 0 }, '', location.pathname);
        await loadDay(today()); render();
        toast(`Logged ${m.name} (${fmt(m.kcal)} kcal)`, 3000);
      }
    }
  } catch (e) { console.warn('Link import error:', e); }
}

ACT.famShare = () => { S.tab = 'family'; render(); };
