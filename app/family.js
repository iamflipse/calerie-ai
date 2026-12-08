/* Calerie.ai Community: Local Groups, Peer-to-Peer Daily Check-ins, Leaderboards, Shared Meals & P2P QR Share.
   100% private and peer-to-peer — zero corporate cloud, zero ads, zero surveillance. */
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

function encodeCode(prefix, obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return `${prefix}:${btoa(bin)}`;
}

function decodeCode(str, prefix) {
  const m = String(str || '').match(new RegExp(prefix + ':([A-Za-z0-9+/=]+)'));
  if (!m) return null;
  const bin = atob(m[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function shareOrCopy(title, text, url) {
  try {
    if (navigator.share) {
      await navigator.share(url ? { title, text, url } : { title, text });
      return true;
    }
  } catch (e) { /* user cancelled or share unavailable */ }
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

function openWhatsApp(text) {
  const url = 'https://wa.me/?text=' + encodeURIComponent(text);
  window.open(url, '_blank', 'noopener');
}

async function renderFamily(el) {
  const day = today();
  const d = await GET('/api/community?date=' + day);
  if (S.tab !== 'family') return;

  const g = d.group;
  const me = d.me;
  const members = d.members || [];
  const allBoard = [me, ...members];
  const checkinCode = encodeCode('CALERIE-CHK', {
    name: me.name, color: me.color, day: me.day,
    steps: me.steps, daylight_min: me.daylight_min,
    protein: me.protein, kcal: me.kcal, streak: me.streak
  });
  const checkinLine = `Calerie.ai (${me.day}) · ${me.name}: ${me.streak}-day streak · ${fmt(me.steps)} steps · ${me.daylight_min}m sun · ${me.protein}g protein`;

  const boardHtml = (title, rows, unit) => {
    const max = Math.max(1, ...rows.map(r => r.value || 0));
    return `<div class="card" style="padding:14px 16px;margin-bottom:10px">
      <div style="font-weight:800;font-size:15px;margin-bottom:8px">${title}</div>
      ${rows.map((r, i) => `<div class="lb ${r.me ? 'me' : ''}">
        <span class="rk">${i + 1}</span>${avatar(r)}
        <span class="nm">${esc(r.name)}${r.me ? ' (you)' : ''}</span>
        <div class="bar"><i style="width:${Math.round(((r.value || 0) / max) * 100)}%;background:${esc(r.color || '#FF6B2C')}"></i></div>
        <b>${fmt(r.value || 0)}${unit}</b>
      </div>`).join('')}
    </div>`;
  };

  el.innerHTML = `<header class="top">
      <h2 class="title">Community</h2>
      <button class="btn sm soft" id="commQrApp">${icon('share')}Share app</button>
    </header>

    ${g ? `<div class="card" style="padding:16px;margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div class="muted small" style="font-weight:700;text-transform:uppercase;letter-spacing:.04em">Local Group${g.city ? ' · ' + esc(g.city) : ''}</div>
            <div style="font-weight:800;font-size:20px;margin-top:2px">${esc(g.name)}</div>
            ${g.meetup ? `<div style="margin-top:6px;font-size:13.5px;color:var(--muted)">Next meetup: <b>${esc(g.meetup)}</b></div>` : ''}
          </div>
          <button class="btn sm soft" id="commEditGrp">Edit</button>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          ${g.whatsapp_url ? `<a class="btn sm" href="${esc(g.whatsapp_url)}" target="_blank" rel="noopener" style="flex:1;text-decoration:none;text-align:center;background:#1F9D61;color:#fff">Open WhatsApp</a>` : ''}
          <button class="btn sm ${g.whatsapp_url ? 'soft' : ''}" id="commInvite" style="flex:1">${icon('share')}Invite QR</button>
          <button class="btn sm soft" id="commImportChk" style="flex:1">+ Check-in</button>
        </div>
      </div>`
    : `<div class="card" style="padding:16px;margin-bottom:12px">
        <div style="font-weight:800;font-size:18px;margin-bottom:4px">Local Group or Household</div>
        <p class="note" style="margin:0 0 12px">Start a local Calerie.ai chapter with friends, family, or a meetup crew — or join one with an invite code. No cloud server, no ads.</p>
        <div style="display:flex;gap:8px">
          <button class="btn" id="commCreateGrp" style="flex:1">Start a group</button>
          <button class="btn soft" id="commJoinGrp" style="flex:1">Join with code</button>
        </div>
      </div>`}

    <div class="section"><h3>Today’s Check-in</h3><span class="link">${allBoard.length} ${allBoard.length === 1 ? 'person' : 'people'}</span></div>
    <div class="card" style="padding:14px 16px;margin-bottom:10px">
      <div style="font-size:13.5px;font-weight:600;margin-bottom:10px">${esc(checkinLine)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="commWaChk" style="flex:1;background:#1F9D61;color:#fff">WhatsApp</button>
        <button class="btn sm soft" id="commShareChk" style="flex:1">${icon('share')}Share</button>
        <button class="btn sm soft" id="commImportChk2" style="flex:1">Paste friend’s</button>
      </div>
      <p class="note" style="margin:8px 0 0">Shares only steps, sunlight, protein &amp; streak. Blood work stays 100% private on your phone.</p>
    </div>

    ${allBoard.map(m => `<div class="card" style="padding:13px 15px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:10px">
        ${avatar(m)}
        <div style="flex:1;min-width:0">
          <div style="font-weight:800;font-size:15px">${esc(m.name)}${m.me ? ' <span class="muted small">(you)</span>' : ''}</div>
          <div class="muted small" style="margin-top:2px;font-weight:600">
            ${fmt(m.steps)} steps · ${m.daylight_min}m sun · ${m.protein}g P · 🔥 ${m.streak}
          </div>
        </div>
        ${m.me ? '' : `<button class="btn sm soft" data-cheer="${esc(m.id)}">👏 ${m.cheers || 0}</button>`}
      </div>
    </div>`).join('')}

    <div class="section"><h3>Leaderboards</h3><span class="link">today</span></div>
    ${boardHtml('Steps', d.boards.steps, '')}
    ${boardHtml('Outdoor Sunlight', d.boards.sunlight, 'm')}
    ${boardHtml('Streak', d.boards.streak, 'd')}

    <div class="section"><h3>Shared Meals</h3><button class="btn sm soft" id="commShareMeal">+ Share meal</button></div>
    ${d.shared_meals.length
      ? d.shared_meals.map(sm => `<div class="card" style="padding:13px 15px;margin-bottom:8px;display:flex;align-items:center;gap:10px">
          <div style="flex:1;min-width:0">
            <div style="font-weight:800;font-size:15px">${esc(sm.name)}</div>
            <div class="muted small" style="margin-top:2px">Shared by ${esc(sm.by)} · ${fmt(sm.kcal)} kcal · P ${r1(sm.protein)}g · C ${r1(sm.carbs)}g · F ${r1(sm.fat)}g</div>
          </div>
          <button class="btn sm soft" data-copymeal="${sm.id}">Copy to today</button>
        </div>`).join('')
      : `<div class="card" style="padding:14px 16px;margin-bottom:10px">
          <p class="note" style="margin:0">Share a high-protein meal with your group or paste a friend’s shared meal code to log it in one tap.</p>
          <button class="btn sm soft" id="commImportMeal" style="margin-top:10px">Paste shared meal code</button>
        </div>`}

    <div class="section"><h3>Peer-to-Peer</h3></div>
    <div class="card" style="padding:16px">
      <div style="font-weight:800;font-size:16px;margin-bottom:4px">Give Calerie.ai to a friend</div>
      <p class="note" style="margin:0 0 12px">No App Store, no gatekeepers. Show your QR code at a meetup or start a local metabolic health group in your city.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" id="commQrApp2" style="flex:1">Show QR</button>
        <button class="btn sm" id="commWaApp" style="flex:1;background:#1F9D61;color:#fff">WhatsApp</button>
        <a class="btn sm soft" href="https://iamflipse.github.io/calerie-ai/#community" target="_blank" rel="noopener" style="flex:1;text-decoration:none;text-align:center">Start a group</a>
      </div>
    </div>`;

  /* ---------- Event wiring ---------- */
  const openGroupEditor = (existing) => {
    const sh = openSheet(`<h2>${existing ? 'Edit Local Group' : 'Start a Local Group'}</h2>
      <div class="card list" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px">
        <label>Group name<input class="inp" id="gname" placeholder="Austin Morning Walkers" value="${esc(existing ? existing.name : '')}" style="height:44px;margin-top:4px"></label>
        <label>City (optional)<input class="inp" id="gcity" placeholder="Austin, TX" value="${esc(existing ? existing.city : '')}" style="height:44px;margin-top:4px"></label>
        <label>Next meetup (optional)<input class="inp" id="gmeet" placeholder="Sat 8:00 AM · Town Lake Trail" value="${esc(existing ? existing.meetup : '')}" style="height:44px;margin-top:4px"></label>
        <label>WhatsApp Group / Community link (optional)<input class="inp" id="gwa" placeholder="https://chat.whatsapp.com/..." value="${esc(existing ? (existing.whatsapp_url || '') : '')}" style="height:44px;margin-top:4px"></label>
        <label>Local leader server URL (optional)<input class="inp" id="gurl" placeholder="https://..." value="${esc(existing ? existing.node_url : '')}" style="height:44px;margin-top:4px"></label>
      </div>
      <button class="btn" id="gsave" style="margin-top:14px">Save group</button>
      ${existing ? '<button class="btn ghost" id="gleave" style="margin-top:8px;color:var(--danger)">Leave group</button>' : ''}`, { panel: true });
    $('#gsave', sh).onclick = async () => {
      const name = $('#gname', sh).value.trim();
      if (!name) return toast('Enter a group name');
      await POST('/api/community/group', {
        name, city: $('#gcity', sh).value.trim(),
        meetup: $('#gmeet', sh).value.trim(),
        whatsapp_url: $('#gwa', sh).value.trim(),
        node_url: $('#gurl', sh).value.trim()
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

  const openJoinGroup = () => {
    const sh = openSheet(`<h2>Join a Local Group</h2>
      <p class="note" style="margin:0 0 10px">Paste the invite code your local group leader shared with you.</p>
      <textarea class="inp" id="jcode" placeholder="CALERIE-GRP:..." style="height:100px"></textarea>
      <button class="btn" id="jgo" style="margin-top:12px">Join group</button>`, { panel: true });
    $('#jgo', sh).onclick = async () => {
      try {
        const grp = decodeCode($('#jcode', sh).value.trim(), 'CALERIE-GRP');
        if (!grp || !grp.name) throw new Error('Invalid group invite code');
        await POST('/api/community/group', grp);
        await closeSheet();
        render();
        toast('Joined ' + grp.name);
      } catch (e) { toast('Could not read that invite code'); }
    };
  };

  const openImportCheckin = () => {
    const sh = openSheet(`<h2>Add Member Check-in</h2>
      <p class="note" style="margin:0 0 10px">Paste a check-in message from a friend or group chat to add them to today’s board and leaderboards.</p>
      <textarea class="inp" id="chktxt" placeholder="Paste check-in message containing CALERIE-CHK:..." style="height:110px"></textarea>
      <button class="btn" id="chkgo" style="margin-top:12px">Add to board</button>`, { panel: true });
    $('#chkgo', sh).onclick = async () => {
      try {
        const parsed = decodeCode($('#chktxt', sh).value.trim(), 'CALERIE-CHK');
        if (!parsed || !parsed.name) throw new Error('Invalid check-in code');
        await POST('/api/community/checkin', parsed);
        await closeSheet();
        render();
        toast(`Added ${parsed.name}'s check-in`);
      } catch (e) { toast('Paste a message that includes a CALERIE-CHK code'); }
    };
  };

  const showAppQr = () => {
    const url = 'https://iamflipse.github.io/calerie-ai/';
    const svg = renderQrSvg(url);
    const sh = openSheet(`<h2>Share Calerie.ai</h2>
      <p class="note" style="margin:0 0 14px">Point a friend’s phone camera at this QR code to open Calerie.ai — no App Store required.</p>
      <div style="background:#fff;padding:18px;border-radius:18px;max-width:240px;margin:0 auto 14px">${svg}</div>
      <button class="btn" id="qrshare">${icon('share')}Share link</button>`, { panel: true });
    $('#qrshare', sh).onclick = () => shareOrCopy('Calerie.ai', 'Open-source personal longevity super intelligence — 100% on your own device.', url);
  };

  const openShareMealSheet = () => {
    const meals = d.today_meals || [];
    const sh = openSheet(`<h2>Share or Import a Meal</h2>
      ${meals.length ? `<p class="note" style="margin:0 0 8px">Tap one of today’s meals to share with your group:</p>
        <div class="card list" style="margin-bottom:14px">${meals.map(m => `<button class="li" data-sm="${m.id}">
          <span class="k">${esc(m.name)}<small>${fmt(m.kcal)} kcal · P ${r1(m.protein)}g</small></span><span class="v">${icon('share')}</span>
        </button>`).join('')}</div>` : '<p class="note" style="margin:0 0 12px">Log a meal today to share it with your group, or paste a friend’s meal code below.</p>'}
      <textarea class="inp" id="impmeal" placeholder="Paste a friend's CALERIE-MEAL:... code" style="height:90px"></textarea>
      <button class="btn soft" id="impmealgo" style="margin-top:10px">Import friend’s meal</button>`, { panel: true });
    sh.onclick = async e => {
      const b = e.target.closest('[data-sm]');
      if (!b) return;
      const m = meals.find(x => String(x.id) === String(b.dataset.sm));
      if (!m) return;
      const payload = { by: me.name, name: m.name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, items: m.items };
      await POST('/api/community/meal', payload);
      const code = encodeCode('CALERIE-MEAL', { by: me.name, name: m.name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat });
      await shareOrCopy(m.name, `Calerie.ai meal (${m.name} · ${fmt(m.kcal)} kcal, ${r1(m.protein)}g P)\n${code}`);
      await closeSheet();
      render();
    };
    $('#impmealgo', sh).onclick = async () => {
      try {
        const sm = decodeCode($('#impmeal', sh).value.trim(), 'CALERIE-MEAL');
        if (!sm || !sm.name) throw new Error('Invalid');
        await POST('/api/community/meal', sm);
        await closeSheet();
        render();
        toast('Imported ' + sm.name);
      } catch (e) { toast('Could not read that meal code'); }
    };
  };

  if ($('#commCreateGrp', el)) $('#commCreateGrp', el).onclick = () => openGroupEditor(null);
  if ($('#commEditGrp', el)) $('#commEditGrp', el).onclick = () => openGroupEditor(g);
  if ($('#commJoinGrp', el)) $('#commJoinGrp', el).onclick = openJoinGroup;
  if ($('#commImportChk', el)) $('#commImportChk', el).onclick = openImportCheckin;
  if ($('#commImportChk2', el)) $('#commImportChk2', el).onclick = openImportCheckin;
  if ($('#commQrApp', el)) $('#commQrApp', el).onclick = showAppQr;
  if ($('#commQrApp2', el)) $('#commQrApp2', el).onclick = showAppQr;
  if ($('#commShareMeal', el)) $('#commShareMeal', el).onclick = openShareMealSheet;
  if ($('#commImportMeal', el)) $('#commImportMeal', el).onclick = openShareMealSheet;

  if ($('#commInvite', el)) {
    $('#commInvite', el).onclick = () => {
      const code = encodeCode('CALERIE-GRP', g);
      const svg = renderQrSvg(code);
      const sh = openSheet(`<h2>Invite to ${esc(g.name)}</h2>
        <p class="note" style="margin:0 0 12px">Share this invite code with your local group members so they can join in one tap.</p>
        ${svg ? `<div style="background:#fff;padding:16px;border-radius:18px;max-width:220px;margin:0 auto 12px">${svg}</div>` : ''}
        <button class="btn" id="grpshare">${icon('share')}Share invite code</button>`, { panel: true });
      $('#grpshare', sh).onclick = () => shareOrCopy(`Join ${g.name} on Calerie.ai`, `Join our Calerie.ai local group (${g.name}):\n${code}`);
    };
  }

  $('#commWaChk', el).onclick = () => openWhatsApp(`${checkinLine}\n${checkinCode}\nhttps://iamflipse.github.io/calerie-ai/`);
  $('#commShareChk', el).onclick = () => shareOrCopy('Calerie.ai Daily Check-in', `${checkinLine}\n${checkinCode}`);
  if ($('#commWaApp', el)) $('#commWaApp', el).onclick = () => openWhatsApp('Check out Calerie.ai — free open-source personal longevity & nutrition tracker (100% private, runs on your own phone, no App Store):\nhttps://iamflipse.github.io/calerie-ai/');

  el.addEventListener('click', async e => {
    const ch = e.target.closest('[data-cheer]');
    if (ch) {
      await POST('/api/community/cheer', { id: ch.dataset.cheer });
      render();
      toast('Cheer sent!');
      return;
    }
    const cm = e.target.closest('[data-copymeal]');
    if (cm) {
      await POST(`/api/community/meal/${cm.dataset.copymeal}/copy`, { day: today() });
      toast('Copied to today’s log');
    }
  });
}

/* Keep stub for Settings Family Sharing button if clicked */
ACT.famShare = () => { S.tab = 'family'; render(); };
