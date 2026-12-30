/* Screens, the guided workout, saved history and the message bridge for a host app. */
(function () {
  'use strict';
  const { muscles: MD, exercises: ED, bodies, mistakes: WRONG, moods: MOODS } = window.HR_DATA;
  const R = window.HR.routine, P = window.HR.pose, S = window.HR.sound, { unlock, tone, chime, say } = S;
  const ALL = ED.exercises, MAIN = ALL.filter(e => !e.kind); // MAIN leaves out warm-ups and stretches
  const $ = id => document.getElementById(id);
  const app = $('app'), panel = $('panel');
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const muscle = Object.fromEntries(MD.muscles.map(m => [m.id, m]));
  const EQUIP = { none: 'Aletsiz', dumbbell: 'Dambıl', barbell: 'Bar', pullup: 'Barfiks demiri', kettlebell: 'Kettlebell', bench: 'Sehpa' };
  const MODES = {
    aletsiz: { name: 'Aletsiz', text: 'Yalnız vücut ağırlığın', cover: 'pushup' },
    aletli: { name: 'Aletli', text: 'Dambıl, bar ve kettlebell', cover: 'shoulder-press' }
  };
  const BODIES = { m: { name: 'Erkek' }, f: { name: 'Kadın' } };
  const FAV = 'favori';
  const KINDS = {
    isinma: { name: 'Isınma', text: 'Antrenmandan önce eklemlerini ve kaslarını hazırlar', start: 'Isınmayı başlat', skip: 'Isınmayı atla', calm: 'Rahat bir tempoda', done: 'Isınma bitti, sıra antrenmanda' },
    esneme: { name: 'Esneme', text: 'Antrenmandan sonra kaslarını gevşetir', start: 'Esnemeyi başlat', skip: 'Esnemeyi bitir', calm: 'Acıtmadan, rahat nefes al', done: 'Esneme bitti' }
  };
  const JOINTS = Object.fromEntries(Object.entries(R.PLACES).filter(p => !p[1].muscles)); // the places that can be marked for good, in the settings
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const modeOf = ex => (ex.equipment === 'none' ? 'aletsiz' : 'aletli');
  const find = id => ALL.find(e => e.id === id);
  const ranked = ex => Object.entries(ex.muscles).sort((a, b) => b[1] - a[1]);
  const today = () => R.iso(new Date());
  const state = { region: null, query: '', ex: null, from: 'bugun', scroll: {}, ask: null, wrong: null, booting: true };
  let viewer = null, timer = 0;

  if (params.get('embed') === '1') app.classList.add('embed');
  if (params.get('controls') === '0') app.classList.add('bare');

  // ---- saved data; the app still works when storage is blocked
  const KEY = 'hareket-rehberi.v1';
  const store = { log: [], mode: null, plan: null, check: null, workout: null, flow: null, favs: [], mine: [], profile: { goal: 'form', level: 'orta', days: 3, body: 'm', sound: true, voice: true, prep: true, sore: [], set: false } };
  /** Copies only known values, so old or broken data cannot harm the app. */
  function setProfile(p) {
    const q = store.profile; if (!p || typeof p !== 'object') return;
    if (has(R.GOALS, p.goal)) q.goal = p.goal;
    if (has(R.LEVELS, p.level)) q.level = p.level;
    if (has(BODIES, p.body)) q.body = p.body;
    if (Number.isInteger(p.days) && p.days >= 2 && p.days <= 6) q.days = p.days;
    if (Array.isArray(p.sore)) q.sore = Object.keys(JOINTS).filter(j => p.sore.includes(j));
    ['sound', 'voice', 'prep', 'set'].forEach(k => { if (typeof p[k] === 'boolean') q[k] = p[k]; });
    S.tones = q.sound; S.voice = q.voice;
  }
  /** The daily answer: { date, feel, places, strong, skip: not answered, go: wants to train anyway }. */
  function cleanCheck(c, date) {
    if (!c || typeof c !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(date || c.date)) return null;
    const places = Object.keys(R.PLACES).filter(p => Array.isArray(c.places) && c.places.includes(p));
    return { date: date || c.date, feel: has(R.FEELS, c.feel) ? c.feel : null, places, strong: !!c.strong && !!places.length, skip: !!c.skip, go: !!c.go };
  }
  const checked = () => (store.check && store.check.date === today() ? store.check : null);
  const feel = () => (checked() || {}).feel || null, sore = () => (checked() || { places: store.profile.sore }).places;
  const now = () => Object.assign({}, store.profile, { feel: feel() });
  const doseIn = (w, ex) => R.dose(ex, w.profile || now(), w.group === 'hafif');
  const isMain = id => MAIN.some(e => e.id === id);
  const cleanIds = list => (Array.isArray(list) ? list : []).filter((id, i, a) => isMain(id) && a.indexOf(id) === i);
  const cleanMine = list => (Array.isArray(list) ? list : []).filter(r => r && typeof r.id === 'string' && typeof r.name === 'string')
    .map(r => ({ id: r.id.slice(0, 40), name: r.name.slice(0, 40), ids: cleanIds(r.ids).slice(0, 20) })).filter(r => r.ids.length);
  /** What a workout adds to the log: only exercises with at least one finished set. */
  function entryOf(w) {
    const sets = Object.fromEntries(w.ids.map((id, n) => [id, w.done[n]]).filter(p => p[1] && p[1].length)), e = { date: w.date, group: w.group, mode: w.mode, ex: Object.keys(sets), sets };
    if (w.title) e.title = w.title; return e;
  }
  let notice = '';
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    store.log = R.cleanLog(s.log, MAIN); setProfile(s.profile); store.favs = cleanIds(s.favs); store.mine = cleanMine(s.mine); store.check = cleanCheck(s.check);
    if (has(MODES, s.mode)) store.mode = s.mode;
    const okIds = p => p && (has(R.GROUPS, p.group) || p.group === R.FREE) && Array.isArray(p.ids) && p.ids.length && p.ids.every(isMain);
    if (okIds(s.plan)) store.plan = Object.assign({ skip: [] }, s.plan);
    if (okIds(s.workout) && s.workout.ids[s.workout.i]) {
      const w = s.workout, goal = ex => { const d = doseIn(w, ex); return d.reps || d.seconds; };
      // Workouts saved before sets were recorded only know how many were done.
      if (!Array.isArray(w.done)) w.done = w.ids.map((id, n) => Array.from({ length: (w.sets || [])[n] || 0 }, () => [goal(find(id)), 0]));
      if (!Array.isArray(w.use)) w.use = w.ids.map(id => ({ v: goal(find(id)), kg: 0 }));
      if (w.date === today() || Date.now() - w.start < 6 * 36e5) store.workout = w;
      else { // left halfway on an earlier day: keep what was done
        const old = R.cleanLog([entryOf(w)], MAIN).filter(e => e.ex.length); store.log.push(...old);
        if (old.length) notice = 'Yarım kalan antrenmanın Geçmiş bölümüne eklendi';
      }
    }
    const f = s.flow;
    if (f && has(KINDS, f.kind) && f.date === today() && Array.isArray(f.ids) && f.ids.every(id => (find(id) || {}).kind === f.kind) && f.ids[f.p]) store.flow = Object.assign(f, { end: +f.end || 0, hold: +f.hold || 0 });
  } catch (_) { /* first visit or no storage */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (_) { /* kept in memory */ } }
  if (notice) save();

  // ---- small helpers
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const k in props) {
      if (k === 'class') n.className = props[k];
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    }
    n.append(...kids.filter(k => k !== null && k !== undefined));
    return n;
  }
  const svg = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; };
  const icon = (d, cls) => svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path' + (cls ? ' class="' + cls + '"' : '') + ' d="' + d + '"/></svg>');
  const I = { next: 'M9 5l7 7-7 7', cross: 'M6 6l12 12M18 6L6 18', tick: 'M5 12.5l4.5 4.5L19 7.5', swap: 'M4 9h13l-3.5-3.5M20 15H7l3.5 3.5', play: 'M8 5l11 7-11 7z', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', voice: 'M4 10v4h3l5 4V6L7 10zM15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11' };
  const btn = (cls, text, onclick, extra) => el('button', Object.assign({ class: cls, type: 'button', onclick }, extra), ...[].concat(text));
  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
  const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { /* not allowed */ } };
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.primary, .quiet, .chip, .option'); if (!b || reduced) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, s = el('span', { class: 'ripple' });
    s.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
    b.append(s); setTimeout(() => s.remove(), 650);
  });

  // Keeps the phone's screen on during a workout, where the browser allows it.
  let lock = null;
  async function awake(on) {
    try { if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) await lock.release(); } catch (_) { lock = null; }
  }

  // Same colour ramp as the 3D shader.
  function heatColor(t) {
    const stops = [[0.3, [255, 209, 128]], [0.62, [250, 150, 92]], [0.95, [224, 78, 66]]];
    if (t <= stops[0][0]) return 'rgb(' + stops[0][1] + ')';
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
      const k = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return 'rgb(' + stops[i - 1][1].map((v, j) => Math.round(v + (stops[i][1][j] - v) * k)) + ')';
    }
    return 'rgb(' + stops[2][1] + ')';
  }

  // ---- bridge: talk to a host app (WebView) or a parent page (iframe)
  function send(event, data) {
    const msg = Object.assign({ source: 'hareket-rehberi', event }, data);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    else if (window.HareketHost && window.HareketHost.postMessage) window.HareketHost.postMessage(JSON.stringify(msg)); // Flutter channel
    else if (window.parent !== window) window.parent.postMessage(msg, '*');
  }
  const api = {
    open: m => { if (find(m.id)) go(m.id); },
    home: () => go('bugun'),
    equipment: m => { if (has(MODES, m.value)) { setMode(m.value); state.ask = null; go(m.value); } },
    check: m => { const c = cleanCheck(m.value, today()); if (c) { store.check = c; store.plan = null; state.ask = null; save(); route(); } },
    history: m => { store.log = R.cleanLog(m.value, MAIN); store.plan = null; save(); route(); },
    profile: m => { setProfile(Object.assign({}, m.value, { set: true })); store.plan = null; state.ask = null; save(); showBody(); route(); },
    play: () => viewer && viewer.play(),
    pause: () => viewer && viewer.pause(),
    seek: m => viewer && viewer.seek(m.value),
    speed: m => setSpeed(m.value),
    view: m => viewer && viewer.setView(m.value),
    rotate: m => viewer && viewer.setAutoRotate(m.value)
  };
  function receive(e) {
    let m = e.data;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) { return; } }
    if (m && m.target === 'hareket-rehberi' && has(api, m.command)) api[m.command](m);
  }
  window.addEventListener('message', receive);
  document.addEventListener('message', receive); // React Native on Android
  window.HareketRehberi = { command: (command, data) => { if (has(api, command)) api[command](data || {}); }, exercises: ALL, muscles: MD };

  // ---- navigation (the hash also makes the phone's back button work)
  const TABS = ['bugun', 'hareketler', 'gecmis'];
  function go(name) { if (location.hash === '#' + name) route(); else location.hash = '#' + name; }
  function route() {
    if (state.booting) return; // the opening ends with route()
    clearInterval(timer); endCount();
    const name = location.hash.slice(1) || 'bugun', ex = find(name), f = store.flow;
    if (f && f.end && name !== f.kind) { f.hold = Math.max(1000, f.end - Date.now()); f.end = 0; save(); } // left halfway: it waits there
    if (name !== 'antrenman' && !has(KINDS, name)) awake(false);
    if (ex) return showDetail(ex);
    if (has(MODES, name)) { setMode(name); return showMoves(); }
    if (has(KINDS, name)) { if (f && f.kind === name) return showFlow(); if (!store.mode) setMode('aletsiz'); state.region = name; return showMoves(); }
    if (name === 'hareketler') return showMoves();
    if (name === 'gecmis') return showHistory();
    if (name === 'antrenman' && store.workout) return showWorkout();
    showToday();
  }
  function setMode(mode) { if (store.mode !== mode) { store.mode = mode; store.plan = null; save(); } }

  /** Swaps the page: screen name, tab, heading and panel content. mood: how the figure stands, from data/moods.json. */
  function screen(name, tab, title, hint, content, mood) {
    const old = app.dataset.screen; if (state.tab) state.scroll[state.tab] = old === 'detail' || old === 'workout' ? state.scroll[state.tab] : panel.scrollTop;
    clearForm();
    app.dataset.screen = name; state.tab = tab; app.classList.toggle('asking', !!content.querySelector('.bars') && name === 'today'); app.dataset.ask = '';
    if (name !== 'detail') state.ex = null;
    document.title = (name === 'detail' || name === 'workout' ? title + ' | ' : '') + 'Hareket Rehberi';
    if (tab) {
      state.from = tab; $('title').textContent = title; $('hint').textContent = hint;
      $('tabs').style.setProperty('--tab', TABS.indexOf(tab)); placeTabs();
      document.querySelectorAll('[data-tab]').forEach(b => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    }
    panel.replaceChildren(content);
    panel.scrollTop = (tab && old !== name && old !== 'done' && name !== 'done' && state.scroll[tab]) || 0;
    if (old && old !== 'splash' && !$('sheet').open) panel.focus({ preventScroll: true });
    if (viewer) { insets(); viewer.setSpots([]); if (tab) viewer.setMood(mood); if (tab && viewer.ex.id) viewer.showIdle(); if (tab) { viewer.play(); viewer.setSpeed(1); } }
    if (tab && old !== name) send('home', { tab, equipment: store.mode });
  }
  function placeTabs() { $('tabs').style.setProperty('--step', ($('tabs').clientWidth - 24) / 3 + 'px'); }
  function light(map, view) {
    if (!viewer) return; viewer.setMuscles(map);
    if (view && reduced) viewer.setView(view); else if (!reduced) viewer.setAutoRotate(true);
  }

  /** Switch whose thumb slides before the content changes. options: { id: { name } } */
  function choose(label, options, value, onpick) {
    const ids = Object.keys(options), box = el('div', { class: 'seg', role: 'group', 'aria-label': label, style: '--n:' + ids.length + ';--i:' + Math.max(0, ids.indexOf(String(value))) });
    ids.forEach((id, i) => box.append(btn('', options[id].name, () => {
      if (box.children[i].getAttribute('aria-pressed') === 'true') return;
      box.style.setProperty('--i', i); [...box.children].forEach((b, j) => b.setAttribute('aria-pressed', i === j)); onpick(id);
    }, { 'aria-pressed': String(id === String(value)) })));
    return box;
  }
  const modeSwitch = onchange => choose('Alet seçimi', MODES, store.mode, id => { setMode(id); setTimeout(onchange, reduced ? 0 : 160); });
  function modeQuestion(onpick) {
    return el('div', { class: 'choices' }, ...Object.entries(MODES).map(([id, m]) =>
      btn('choice', [still(find(m.cover), 'cover'), el('strong', {}, m.name), el('span', {}, m.text + ', ' + MAIN.filter(e => modeOf(e) === id).length + ' hareket')], () => { setMode(id); onpick(); })));
  }
  function options(map, value, onpick) {
    return el('div', { class: 'options' }, ...Object.entries(map).map(([id, o]) => btn('option', [el('strong', {}, o.name), el('span', {}, o.text)], () => onpick(id), { 'aria-pressed': String(id === value) })));
  }

  // ---- the 3D figure: man or woman
  function showBody(turn) {
    if (!viewer || viewer.kind === store.profile.body) return;
    viewer.setBody(store.profile.body); for (const k in stills) delete stills[k];
    if (turn && !reduced) viewer.goal.yaw += 360;
  }
  const bodySwitch = after => choose('3D model', BODIES, store.profile.body, id => { store.profile.body = id; save(); showBody(true); if (after) after(); });

  // ---- settings, a sheet that slides up
  function openSettings() {
    const p = store.profile, first = !p.set, watch = () => JSON.stringify([p.goal, p.level, p.body, p.days, p.sore, p.prep]), before = watch(), needs = p.level + p.sore, box = $('sheet');
    let loaded = false;
    const names = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { name: v.name }]));
    const row = (title, note, control) => { const n = el('p', { class: 'soft' }, note); return el('section', {}, el('h3', {}, title), control(t => { n.textContent = t; }), n); };
    const flip = (key, text, after) => {
      const b = el('button', { class: 'toggle', type: 'button', role: 'switch', 'aria-checked': String(p[key]), onclick: () => { p[key] = !p[key]; b.setAttribute('aria-checked', p[key]); setProfile(p); save(); if (p[key] && after) { unlock(); setTimeout(after, 60); } } }, el('span', {}, text), el('i', {}));
      return b;
    };
    const joint = id => { const b = btn('chip', JOINTS[id].name, () => {
      p.sore = Object.keys(JOINTS).filter(j => (j === id) !== p.sore.includes(j)); const c = checked();
      if (c) { c.places = Object.keys(R.PLACES).filter(j => (j === id ? p.sore.includes(id) : c.places.includes(j))); c.strong = c.strong && !!c.places.length; } b.setAttribute('aria-pressed', p.sore.includes(id)); }, { 'aria-pressed': String(p.sore.includes(id)) }); return b; };
    box.replaceChildren(el('div', { class: 'sheet-body' },
      el('div', { class: 'row' }, el('h2', { id: 'sheetTitle' }, 'Ayarlar'), btn('close', icon(I.cross), () => box.close(), { 'aria-label': 'Ayarları kapat' })),
      row('Hedefin', R.GOALS[p.goal].text, tell => choose('Hedef', names(R.GOALS), p.goal, id => { p.goal = id; tell(R.GOALS[id].text); })),
      row('Seviyen', R.LEVELS[p.level].text, tell => choose('Seviye', names(R.LEVELS), p.level, id => { p.level = id; tell(R.LEVELS[id].text); })),
      row('Haftada kaç gün', 'Haftalık hedefin buna göre dolar.', () => choose('Haftalık gün sayısı', { 2: { name: '2' }, 3: { name: '3' }, 4: { name: '4' }, 5: { name: '5' }, 6: { name: '6' } }, p.days, id => { p.days = +id; })),
      row('Ağrıyan ya da hassas yerin', 'Seçtiğin yeri zorlayan hareketler rutinine girmez. Ağrın geçmiyorsa bir doktora ya da fizyoterapiste görün.', () => el('div', { class: 'chips', role: 'group', 'aria-label': 'Hassas yerlerin' }, ...Object.keys(JOINTS).map(joint))),
      row('3D model', 'Hareketleri bu model gösterir.', () => bodySwitch()),
      el('div', { class: 'toggles' }, flip('prep', 'Isınma ve esneme ekle'), flip('voice', 'Sesli yönlendir', () => { if (!say('Sesli yönlendirme açık')) chime(); }), flip('sound', 'Uyarı seslerini çal', chime),
        S.canSpeak() ? null : el('p', { class: 'soft' }, 'Bu cihazda Türkçe okuyan bir ses yok. Yerine kısa sesler çalar.')),
      backup(() => { loaded = true; }),
      btn('primary', 'Tamam', () => box.close())));
    box.onclose = () => {
      if (!store.mode || (state.ask && state.ask.list.includes('goal'))) return; // the first questions are still open
      p.set = true; if (watch() === before && !loaded) { save(); if (first) { route(); $('settings').focus({ preventScroll: true }); } return; }
      if (p.level + p.sore !== needs && !(store.plan && store.plan.mine)) store.plan = null;
      save(); showBody(); send('profile', { value: { goal: p.goal, level: p.level, days: p.days, body: p.body, sore: p.sore } }); route(); $('settings').focus({ preventScroll: true }); toast('Ayarların kaydedildi');
    };
    box.showModal();
  }

  /** Copy the records as text, or add a copied text to what is here. Nothing is ever removed. */
  const TAG = 'HAREKET1.';
  function pack() {
    const bytes = new TextEncoder().encode(JSON.stringify({ log: store.log, favs: store.favs, mine: store.mine, profile: store.profile }));
    let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return TAG + btoa(s);
  }
  function merge(text) {
    let b; const t = text.replace(/\s/g, '');
    try { if (!t.startsWith(TAG)) return -1; b = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(TAG.length)), c => c.charCodeAt(0)))); } catch (_) { return -1; }
    const key = e => JSON.stringify([e.date, e.group, e.ex, e.sets]), have = new Set(store.log.map(key)), added = R.cleanLog(b.log, MAIN).filter(e => !have.has(key(e)));
    if (!store.log.length) setProfile(b.profile);
    store.log.push(...added); store.favs = cleanIds([...store.favs, ...cleanIds(b.favs)]);
    store.mine.push(...cleanMine(b.mine).filter(r => !store.mine.some(m => m.id === r.id))); store.plan = null; save();
    return added.length;
  }
  function backup(onload) {
    const info = el('p', { class: 'soft', role: 'status' }, 'Kayıtların yalnız bu cihazda durur. Yedeği kopyalayıp notlarına yapıştırırsan başka bir cihaza taşıyabilirsin.');
    const area = el('textarea', { class: 'field', rows: '3', spellcheck: 'false', autocomplete: 'off' }), slot = el('div', { class: 'stack' });
    const copy = btn('quiet', 'Yedeği kopyala', async () => {
      const text = pack(); slot.replaceChildren();
      try { await navigator.clipboard.writeText(text); info.textContent = 'Yedek kopyalandı. Notlarına yapıştırıp sakla.'; } catch (_) {
        area.value = text; area.readOnly = true; area.setAttribute('aria-label', 'Yedek metni'); slot.append(area); area.select(); info.textContent = 'Seçili metnin tamamını kopyalayıp sakla.';
      }
    });
    const open = btn('quiet', 'Yedeği yükle', () => {
      area.value = ''; area.readOnly = false; area.placeholder = 'Kopyaladığın yedeği buraya yapıştır'; area.setAttribute('aria-label', 'Yedek metnini yapıştır');
      slot.replaceChildren(area, btn('quiet', 'Kayıtlarıma ekle', () => {
        const n = merge(area.value); if (n < 0) { info.textContent = 'Bu metin bir yedek değil. Kopyaladığın metnin tamamını yapıştır.'; return; }
        slot.replaceChildren(); onload(); info.textContent = n ? n + ' antrenman kaydı eklendi.' : 'Yedekteki bütün kayıtlar zaten burada.';
      })); area.focus();
    });
    return el('section', {}, el('h3', {}, 'Yedek'), el('div', { class: 'pair even' }, copy, open), info, slot);
  }

  // ---- today: what to train, given yesterday
  const entriesOn = date => store.log.filter(e => e.date === date);
  const dayFrom = n => { const d = new Date(); d.setDate(d.getDate() + n); return R.iso(d); };
  const feelOn = date => (date === today() ? feel() : null); // tomorrow may feel different
  const adviceFor = date => R.suggest(store.log, date, store.mode || 'aletsiz', ALL, sore(), feelOn(date));
  const picked = (g, date, more) => R.pick(g, store.mode, store.log, date, ALL, Object.assign({ level: store.profile.level, favs: store.favs, sore: sore(), feel: feelOn(date) }, more));
  const nameOf = p => (p.group === R.FREE ? p.title || 'Kendi rutinin' : R.groupName(p.group, p.mode));
  const musclesOf = p => (p.group === R.FREE ? R.entryLoad({ ex: p.ids }, ALL) : R.GROUPS[p.group].muscles);
  const moodOf = p => R.FEELS[(p.profile || now()).feel] || R.FEELS.iyi;
  const prepFor = (p, kind) => (store.profile.prep ? R.prep(kind, musclesOf(p), ALL, sore(), 4 + (kind === 'esneme' && moodOf(p).stretch || 0)) : []);
  function makePlan(group) {
    const s = adviceFor(today()), g = group || s.group;
    store.plan = { date: today(), mode: store.mode, group: g, chosen: !!group && g !== s.group, asked: !!group, ids: picked(g, today()), skip: [] }; save();
  }
  /** Puts a list the person chose in today's place. mine: id of a saved routine. */
  function usePlan(ids, title, mine, group) {
    if (store.workout) return toast('Önce yarım kalan antrenmanını bitir');
    store.plan = { date: today(), mode: store.mode, group: group || R.FREE, title, mine, chosen: true, asked: true, ids: ids.slice(), skip: [] }; save();
    if (app.dataset.screen === 'today') { showToday(); panel.scrollTop = 0; } else { state.scroll.bugun = 0; go('bugun'); }
  }

  /** What still has to be asked: every day how the person feels, on the first visit also equipment, goal and level. */
  function questions() {
    const chosen = store.plan && store.plan.date === today() && store.plan.asked, fresh = !store.profile.set && !store.log.length && !store.plan;
    const daily = !checked() && !store.workout && !chosen && !entriesOn(today()).some(e => e.group !== R.REST);
    return [...(daily ? ['feel', 'pain'] : []), ...(store.mode ? [] : ['gear']), ...(fresh ? ['goal', 'level'] : [])];
  }
  const moodEx = id => ({ id: 'mood-' + id, muscles: {}, motion: MOODS[id] });
  const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'İyi geceler' : h < 11 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar'; };
  const URGENT = 'Göğüs ağrın baskı gibiyse, koluna ya da çenene yayılıyorsa veya nefesin daralıyorsa hemen 112\'yi ara.';
  /** Opens the questions, one at a time. again: change today's answer. */
  function openAsk(again) {
    const c = checked() || {}; state.ask = { again, list: again ? ['feel', 'pain'] : questions(), n: 0, feel: c.feel || null, places: sore().slice(), strong: !!c.strong, skip: false }; showAsk();
  }
  function closeAsk() {
    const a = state.ask; state.ask = null;
    if (a.list.includes('feel')) {
      store.check = cleanCheck(a, today()); if (!(store.plan && store.plan.mine)) store.plan = null;
      send('check', { value: { feel: store.check.feel, places: store.check.places, strong: store.check.strong } });
    }
    if (a.list.includes('level')) { store.profile.set = true; store.plan = null; }
    save(); showToday(); panel.scrollTop = 0;
  }
  function showAsk() {
    const a = state.ask, step = a.list[a.n], last = a.n === a.list.length - 1, total = a.list.length;
    const move = by => { a.n += by; if (a.n < total) showAsk(); else closeAsk(); }, rests = () => a.feel === 'hasta' || a.strong;
    const onward = () => [last && !rests() ? 'Rutinimi hazırla' : 'Devam et', icon(I.next)];
    const bar = barsOf('Soru ' + (a.n + 1) + ', toplam ' + total, a.list.map((_, i) => (i <= a.n ? 1 : 0)));
    const back = a.n ? btn('link', 'Önceki soru', () => { if (a.skip) { a.skip = false; a.n = 0; showAsk(); } else move(-1); }) : null;
    const page = (title, hint, body, mood) => { screen('today', 'bugun', title, hint, el('div', { class: 'today questions' }, bar, ...body.filter(Boolean)), mood); app.dataset.ask = step; if (viewer) insets(); drainSoon(); };
    if (step === 'feel') {
      const reply = el('p', { class: 'reply', role: 'status' }), next = btn('primary', onward(), () => { a.skip = false; move(1); });
      const paint = () => {
        reply.textContent = a.feel ? R.FEELS[a.feel].reply : 'Sana en yakın olanı seç.'; next.disabled = !a.feel;
        [...list.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.feel === a.feel)); if (viewer) viewer.setMood(MOODS[a.feel]);
      };
      const list = el('div', { class: 'moods', role: 'group', 'aria-label': 'Bugün nasıl hissediyorsun?' }, ...Object.keys(R.FEELS).map(id =>
        btn('mood', [still(moodEx(id), 'mood'), R.FEELS[id].name], () => { a.feel = id; buzz(20); paint(); }, { 'data-feel': id })));
      page(greeting(), 'Rutinini yazmadan önce sana birkaç şey soracağım.', [el('h2', {}, 'Bugün nasıl hissediyorsun?'), list, reply, next,
        a.again ? btn('link', 'Vazgeç', () => { state.ask = null; showToday(); }) : btn('link', 'Bugün sorma', () => { a.skip = true; a.feel = null; a.places = store.profile.sore.slice(); a.strong = false; move(2); })], MOODS[a.feel]);
      paint(); light({});
    } else if (step === 'pain') {
      const extra = el('div', { class: 'strength' }), next = btn('primary', '', () => move(1)), old = store.check && store.check.date !== today() && store.check.places.length && R.daysAgo(store.check.date, today()) < 8 ? store.check : null;
      const paint = view => {
        [...list.children].forEach(b => b.setAttribute('aria-pressed', a.places.includes(b.dataset.place)));
        if (!a.places.length) a.strong = false;
        const label = () => next.replaceChildren(...(a.places.length ? onward() : [last && !rests() ? 'Ağrım yok, rutinimi hazırla' : 'Ağrım yok', icon(I.next)])); label();
        if (!a.places.length) extra.replaceChildren();
        else {
          const note = el('p', { role: 'status' }), tell = () => { note.textContent = a.strong ? 'Bugün antrenman yazmayacağım, önce dinlen.' : 'Buraları zorlayan hareketleri yazmayacağım.'; }; tell();
          extra.replaceChildren(el('h2', {}, 'Ne kadar ağrıyor?'), choose('Ağrının gücü', { hafif: { name: 'Hafif' }, guclu: { name: 'Güçlü' } }, a.strong ? 'guclu' : 'hafif', id => { a.strong = id === 'guclu'; tell(); label(); }), note, ...(a.places.includes('gogus') ? [el('p', { class: 'urgent' }, URGENT)] : []));
        }
        if (viewer) { const map = {}; a.places.forEach(p => (R.PLACES[p].muscles || []).forEach(m => { map[m] = 1; })); viewer.setMuscles(map); viewer.setSpots(a.places); if (view) viewer.setView(view); }
      };
      a.toggle = id => { const on = !a.places.includes(id); a.places = Object.keys(R.PLACES).filter(p => (p === id ? on : a.places.includes(p))); buzz(20); paint(on && R.PLACES[id].view); };
      const list = el('div', { class: 'chips', role: 'group', 'aria-label': 'Ağrıyan yerlerin' }, ...Object.keys(R.PLACES).map(id => btn('chip', R.PLACES[id].name, () => a.toggle(id), { 'data-place': id })));
      page('Ağrın var mı?', viewer ? 'Ağrıyan yere modelde dokun ya da aşağıdan seç.' : 'Ağrıyan yerleri aşağıdan seç.', [el('h2', {}, 'Neresi ağrıyor?'),
        old ? el('p', { class: 'reply', style: 'min-height:0;margin-top:6px' }, (R.daysAgo(old.date, today()) === 1 ? 'Dün' : 'Geçen sefer') + ' işaretlediğin: ' + old.places.map(p => R.lower(R.PLACES[p].name)).join(', ') + '.') : null, list, extra, next, back]);
      light({}); paint();
    } else if (step === 'gear') { page('Neyle çalışacaksın?', 'Elindeki imkâna göre seç, sonra değiştirebilirsin.', [el('h2', {}, 'Aletli mi, aletsiz mi?'), modeQuestion(() => move(1)), back]); light(R.GROUPS.tumvucut.muscles); }
    else if (step === 'goal') { page('Neye çalışıyorsun?', 'Set, tekrar ve dinlenme buna göre ayarlanır.', [el('h2', {}, 'Hedefin ne?'), options(R.GOALS, null, id => { store.profile.goal = id; save(); move(1); }), back]); light(R.GROUPS.tumvucut.muscles); }
    else {
      const list = options(R.LEVELS, store.profile.level, id => { store.profile.level = id; [...list.children].forEach((b, i) => b.setAttribute('aria-pressed', Object.keys(R.LEVELS)[i] === id)); });
      page('Son soru', 'Hareketlerin zorluğunu buna göre seçeceğim.', [el('h2', {}, 'Ne kadar deneyimlisin?'), list, el('div', { class: 'row model-row' }, el('h3', {}, '3D modelin'), bodySwitch()), btn('primary', onward(), () => move(1)), back]); light(R.GROUPS.tumvucut.muscles);
    }
  }

  /** What today's answer changed in this routine, read from the routine itself. */
  function changes(p) {
    const f = moodOf(p), ex = find(p.ids[0]), a = R.dose(ex, Object.assign({}, now(), { feel: null }), p.group === 'hafif'), b = doseIn(p, ex), own = p.group === R.FREE || p.group === 'hafif';
    const n = own ? 0 : p.ids.length - picked(p.group, today(), { feel: null }).length;
    const more = [f.count > 0 && n > 0 ? 'bir hareket' : '', b.sets > a.sets ? 'birer set' : ''].filter(Boolean).join(' ve '), less = [f.count < 0 && n < 0 ? 'hareketleri' : '', b.sets < a.sets ? 'setleri' : ''].filter(Boolean).join(' ve ');
    const list = [more && more + ' ekledim', less && less + ' azalttım',
      b.rest > a.rest ? 'dinlenmeleri uzattım' : '', f.stretch && store.profile.prep ? 'esnemeyi çoğalttım' : ''].filter(Boolean).join(', ');
    return list && list[0].toLocaleUpperCase('tr') + list.slice(1) + '.';
  }
  function checkCard(p) {
    const c = checked(), again = text => btn('link', text, () => openAsk(true));
    if (!c || c.skip) return el('section', { class: 'ask tune' }, el('div', {}, el('h2', {}, 'Bugün nasılsın?'), el('p', { class: 'soft' }, 'Söylersen rutinini ona göre yazarım.')), btn('quiet', 'Söyle', () => openAsk(true)));
    const hard = p.ids.filter(id => !R.safe(find(id), c.places)).length;
    const pain = c.places.length ? (hard ? yours(c.places) + ' zorlayabilecek ' + hard + ' hareket var, dilersen değiştir.' : yours(c.places) + ' zorlayan hareketleri çıkardım.') : 'Ağrın yok.';
    return el('section', { class: 'ask check' }, still(moodEx(c.feel || 'iyi'), 'mood'), el('div', {}, el('h2', {}, c.feel ? R.FEELS[c.feel].now : 'Bugün için'), el('p', {}, [changes(p), pain].filter(Boolean).join(' ')), again('Cevabımı değiştir')));
  }
  /** Ill, strong pain or nothing left to do: rest instead of a routine. */
  function showRest(c) {
    const ill = c.feel === 'hasta', saved = () => entriesOn(today()).some(e => e.group === R.REST), none = !ill && !c.strong;
    const ids = c.strong ? [] : R.prep('esneme', { lower_back: 0.8, lats: 0.7, chest: 0.6, glutes: 0.5, hamstrings: 0.5 }, ALL, c.places);
    const mark = btn('primary', '', () => { store.log.push({ date: today(), group: R.REST, mode: store.mode, ex: [], sets: {} }); save(); paint(); toast('Dinlenme günü geçmişine eklendi'); });
    const paint = () => { mark.disabled = saved(); mark.replaceChildren(...(saved() ? [icon(I.tick, 'tick'), 'Dinlenme günü kaydedildi'] : ['Bugün dinleniyorum'])); }; paint();
    screen('today', 'bugun', ill ? 'Geçmiş olsun' : 'Bugün dinlen', ill ? 'Bugün antrenman yazmadım, vücudun toparlansın.' : none ? 'Seçtiğin yerleri zorlamayan hareket kalmadı.' : 'Ağrın güçlüyken antrenman yazmıyorum.', el('div', { class: 'today rest' },
      el('section', { class: 'ask' }, el('h2', {}, ill ? 'Dinlenirken' : 'Ağrın için'), ill ? el('p', { class: 'soft' }, 'Bol su iç, iyi uyu. Ateşin varken ya da nefesin daralıyorsa spor yapma, bir doktora danış.') : null,
        c.places.length ? el('p', { class: 'soft' }, yours(c.places) + ' zorlama. Ağrı birkaç günde azalmazsa ya da şişlik, uyuşma veya güç kaybı varsa bir doktora görün.') : null, c.places.includes('gogus') ? el('p', { class: 'urgent' }, URGENT) : null),
      ids.length ? el('section', { class: 'ask tune' }, el('div', {}, el('h2', {}, 'Yumuşak esneme'), el('p', { class: 'soft' }, 'İstersen ' + ids.length + ' hareket, ' + flowTime(ids) + ' dakika')), btn('quiet', 'Başlat', () => { unlock(); startFlow('esneme', ids, 'bugun'); })) : null,
      weekStrip(), mark, el('div', { class: 'stack' }, btn('quiet', 'Cevabımı değiştir', () => openAsk(true)), none ? null : btn('quiet', 'Yine de rutinimi göster', () => { c.go = true; store.plan = null; save(); showToday(); panel.scrollTop = 0; }))), ill ? MOODS.hasta : null);
    const map = {}; c.places.forEach(p => (R.PLACES[p].muscles || []).forEach(m => { map[m] = 1; })); light(map); if (viewer) viewer.setSpots(c.places); drainSoon();
  }

  function weekStrip() {
    const goal = store.profile.days, w = R.weeks(store.log, today(), 1)[0], full = w >= goal;
    return el('div', { class: 'week', role: 'img', 'aria-label': 'Bu hafta ' + w + ' gün çalıştın, hedefin ' + goal + ' gün' }, el('strong', {}, 'Bu hafta'),
      el('span', { class: 'pips' }, ...Array.from({ length: goal }, (_, i) => el('i', { class: i < w ? 'on' : '', style: '--n:' + i }))), el('span', {}, full ? 'Hedef tamam' : w + ' / ' + goal));
  }

  function showToday() {
    if (state.ask) return showAsk();
    if (questions().length) return openAsk();
    const advice = adviceFor(today());
    const done = entriesOn(today()).filter(e => e.group !== R.REST);
    if (!store.plan || store.plan.date !== today() || store.plan.mode !== store.mode) makePlan();
    const w = store.workout;
    if (done.length && !w && !store.plan.asked) return showResting(done);
    const c = checked(); if (c && !w && !store.plan.asked && (!store.plan.ids.length || (!c.go && (c.strong || c.feel === 'hasta')))) return showRest(c);
    if (!store.plan.ids.length && !w) return showRest(cleanCheck({ places: sore() }, today()));
    const p = w || store.plan, own = p.group === R.FREE;
    const title = own ? nameOf(p) : p.group === 'hafif' ? 'Bugün hafif geç' : 'Bugün ' + R.lower(nameOf(p));
    const mind = ' Önerim: ' + R.lower(R.groupName(advice.group, p.mode)) + '.';
    const hint = w ? 'Yarım kalan antrenmanın seni bekliyor.' : own ? 'Bu rutini sen seçtin.' + mind : p.chosen ? 'Bu bölgeyi sen seçtin.' + mind : advice.reason;

    const known = entriesOn(dayFrom(-1)).length > 0;
    const ask = known || done.length || w ? null : el('section', { class: 'ask' }, el('h2', {}, 'Dün ne çalıştın?'),
      el('div', { class: 'chips' }, ...[...R.SPLIT, 'tumvucut', R.REST].map(id => btn('chip', id === R.REST ? 'Dinlendim' : R.GROUPS[id].name, () => {
        store.log.push({ date: dayFrom(-1), group: id, mode: store.mode, ex: [], sets: {} }); store.plan = null; save();
        toast('Öneri güncellendi'); showToday();
      }))));
    const tune = store.profile.set || w ? null : el('section', { class: 'ask tune' }, el('div', {}, el('h2', {}, 'Rutini sana göre ayarla'), el('p', { class: 'soft' }, 'Hedefini, seviyeni ve modelini seç.')), btn('quiet', 'Ayarla', openSettings));
    const start = () => {
      unlock(); if (w) return go(store.flow && store.flow.next === 'antrenman' ? store.flow.kind : 'antrenman');
      const warm = prepFor(p, 'isinma'); begin(); if (warm.length) startFlow('isinma', warm, 'antrenman'); else go('antrenman');
    };

    screen('today', 'bugun', title, hint, el('div', { class: 'today' }, weekStrip(), w ? null : checkCard(p), tune,
      planHead(w ? 'Devam eden antrenman' : 'Bugünün rutini', p, w ? null : modeSwitch(showToday)),
      btn('primary', [w ? 'Antrenmana devam et' : 'Antrenmana başla', icon(I.next)], start),
      planList(p, !w), ...(w ? [el('div', { class: 'block stack' }, btn('quiet', 'Antrenmanı burada bitir', complete))]
        : [el('div', { class: 'stack edit-row' }, btn('quiet', [icon(I.edit), 'Rutini düzenle'], () => openEditor({ id: p.mine, name: p.title || '', ids: p.ids, group: p.group }))), ask, regionPicker('Başka bir bölge seç', p.group), ownPicker(p.mine)])));
    light(musclesOf(p), own ? null : R.GROUPS[p.group].view); drainSoon();
  }
  function planHead(title, p, side) {
    const extra = ['isinma', 'esneme'].reduce((s, k) => s + flowTime(prepFor(p, k)), 0), hurts = sore(), told = p === store.plan && checked() && !checked().skip; // the card above already says it
    const spared = !told && hurts.length && p.ids.every(id => R.safe(find(id), hurts));
    return el('div', {}, el('div', { class: 'row' }, el('div', {}, el('h2', {}, title),
      el('p', { class: 'soft' }, p.ids.length + ' hareket, yaklaşık\u00a0' + Math.round((R.minutes(p.ids, ALL, p.profile || now(), p.group === 'hafif') + extra) / 5) * 5 + '\u00a0dk')), side), spared ? el('p', { class: 'soft spared' }, yours(hurts) + ' zorlayan hareketleri çıkardım.') : null);
  }
  const yours = list => { const s = list.map((j, i) => (i ? R.lower(R.PLACES[j].your) : R.PLACES[j].your)); return s.length > 1 ? s.slice(0, -1).join(', ') + ' ve ' + s[s.length - 1] : s[0]; };
  /** Warm-up or stretching as one row that opens to show what is in it. */
  function prepRow(p, kind) {
    const ids = prepFor(p, kind); if (!ids.length) return null;
    return el('li', { class: 'prep', style: '--n:' + (kind === 'isinma' ? 0 : p.ids.length + 1) }, el('details', {}, el('summary', {}, still(find(ids[0])), el('span', {}, el('strong', {}, KINDS[kind].name), el('span', {}, ids.length + ' hareket, ' + flowTime(ids) + ' dakika')), icon(I.next)),
      el('ul', {}, ...ids.map(id => el('li', {}, btn('', find(id).name, () => go(id)), el('span', {}, R.doseText(find(id).dose)))))));
  }
  function planList(p, live) {
    return el('ul', { class: 'plan' }, live || p === store.workout ? prepRow(p, 'isinma') : null, ...p.ids.map((id, n) => {
      const ex = find(id), d = doseIn(p, ex);
      return el('li', { style: '--n:' + (n + 1) },
        btn('open', [still(ex), el('span', {}, el('strong', {}, ex.name), el('span', {}, d.sets + ' set, ' + R.doseText(d)))], () => go(id)),
        live ? btn('swap', icon(I.swap), () => swap(n), { 'aria-label': ex.name + ' yerine başka hareket getir' }) : null);
    }), live || p === store.workout ? prepRow(p, 'esneme') : null);
  }
  function regionPicker(title, current) {
    return el('section', { class: 'block' }, el('h2', {}, title),
      el('div', { class: 'chips' }, ...[...R.SPLIT, 'tumvucut', 'hafif'].map(id => btn('chip', R.groupName(id, store.mode), () => { makePlan(id); showToday(); panel.scrollTop = 0; }, { 'aria-pressed': String(id === current) }))));
  }
  function ownPicker(current) {
    return el('section', { class: 'block' }, el('h2', {}, 'Kendi rutinlerin'), store.mine.length ? null : el('p', { class: 'soft lead' }, 'Sevdiğin hareketlerden bir rutin kur, istediğin gün tek dokunuşla aç.'),
      el('div', { class: 'chips' }, ...store.mine.map(r => btn('chip', r.name, () => usePlan(r.ids, r.name, r.id), { 'aria-pressed': String(r.id === current) })), btn('chip add', [icon(I.plus), 'Yeni rutin'], () => openEditor({ name: '', ids: [] }))));
  }
  /** Today's work is done: show what tomorrow brings instead of the same muscles again. */
  function showResting(done) {
    const t = tomorrow(), p = { group: t, mode: store.mode, profile: { goal: store.profile.goal, level: store.profile.level }, ids: picked(t, dayFrom(1)) }, sum = {};
    done.forEach(e => { const l = R.entryLoad(e, ALL); for (const m in l) sum[m] = Math.max(sum[m] || 0, l[m]); });
    const ids = R.prep('esneme', sum, ALL, sore());
    screen('today', 'bugun', 'Bugünlük tamam', [...new Set(done.map(e => R.label(e, ALL)))].join(', ') + ' çalıştın, şimdi dinlenme zamanı.', el('div', { class: 'today resting' },
      weekStrip(), ids.length ? el('section', { class: 'ask tune' }, el('div', {}, el('h2', {}, 'Çalışan kaslarını esnet'), el('p', { class: 'soft' }, ids.length + ' hareket, ' + flowTime(ids) + ' dakika')), btn('quiet', 'Başlat', () => { unlock(); startFlow('esneme', ids, 'bugun'); })) : null,
      planHead('Yarın: ' + R.lower(R.groupName(t, store.mode)), p, modeSwitch(showToday)), planList(p, false),
      regionPicker('Bugün devam etmek istersen', null), ownPicker(null)));
    light(sum); drainSoon();
  }
  function tomorrow() { return adviceFor(dayFrom(1)).group; }
  function swap(n) {
    const p = store.plan, old = p.ids[n], free = p.group === R.FREE;
    const pickNew = skip => (free ? R.similar(find(old), ALL, skip, sore()) : picked(p.group, today(), { count: 1, skip })[0]);
    let id = pickNew([...p.ids, ...p.skip]);
    if (!id) { p.skip = []; id = pickNew(p.ids); }
    if (!id) id = R.filler(p.mode, {}, ALL, [...p.ids, ...p.skip], sore());
    if (!id) return toast('Bu bölge için başka hareket yok');
    p.skip.push(old); p.ids[n] = id; save();
    const top = panel.scrollTop; showToday(); panel.scrollTop = top; toast(find(old).name + ' yerine ' + find(id).name);
  }

  /** Sheet to change today's list or build a routine of one's own. r: { id, name, ids, group } */
  function openEditor(r) {
    const box = $('sheet'); let ids = r.ids.slice(), sure = false;
    const name = el('input', { type: 'text', class: 'field', maxlength: '40', placeholder: 'Örneğin Salı rutini', 'aria-label': 'Rutinin adı', autocomplete: 'off', value: r.name });
    const search = el('input', { type: 'search', class: 'field', placeholder: 'Hareket, kas veya alet ara', 'aria-label': 'Eklenecek hareketi ara', autocomplete: 'off', oninput: () => fill() });
    const list = el('ul', { class: 'edit' }), pool = el('ul', { class: 'edit' }), sum = el('p', { class: 'soft', role: 'status' });
    const act = (key, d, label, on, fn) => btn('', icon(d), fn, Object.assign({ 'aria-label': label, 'data-k': key }, on ? {} : { disabled: '' }));
    const row = (ex, ...acts) => el('li', {}, still(ex), el('span', {}, el('strong', {}, ex.name), el('span', {}, EQUIP[ex.equipment] + ', ' + R.lower(muscle[ranked(ex)[0][0]].name))), ...acts);
    const paint = focus => {
      sum.textContent = ids.length ? ids.length + ' hareket, yaklaşık ' + R.minutes(ids, ALL, now()) + ' dk' : 'Aşağıdan en az bir hareket ekle.'; ok.disabled = !ids.length;
      const move = (n, by) => { const id = ids.splice(n, 1)[0]; ids.splice(n + by, 0, id); paint(id + (by < 0 ? 'up' : 'down')); };
      list.replaceChildren(...ids.map((id, n) => { const ex = find(id); return row(ex, act(id + 'up', I.up, ex.name + ', yukarı taşı', n > 0, () => move(n, -1)), act(id + 'down', I.down, ex.name + ', aşağı taşı', n < ids.length - 1, () => move(n, 1)), act(id + 'x', I.cross, ex.name + ', çıkar', true, () => { ids.splice(n, 1); paint(); search.focus({ preventScroll: true }); })); }));
      fill(); if (focus) { const b = list.querySelector('[data-k="' + focus + '"]'); if (b) (b.disabled ? b.parentNode.querySelector('button:not(:disabled)') : b).focus({ preventScroll: true }); }
    };
    const fill = () => {
      const q = fold(search.value).split(/\s+/).filter(Boolean), found = MAIN.filter(e => !ids.includes(e.id) && (q.length ? q.every(x => words[e.id].includes(x)) : modeOf(e) === store.mode));
      pool.replaceChildren(...found.map(ex => row(ex, act(ex.id + '+', I.plus, ex.name + ', ekle', true, () => { ids.push(ex.id); const top = box.scrollTop, h = list.offsetHeight; paint(); box.scrollTop = top + list.offsetHeight - h; })))); drainSoon();
      if (!found.length) pool.append(el('li', { class: 'none' }, 'Eşleşen hareket yok.'));
    };
    const ok = btn('primary', r.id ? 'Kaydet ve bugün yap' : 'Bugün bunu yap', () => {
      let title = name.value.trim(), id = r.id; if (id && !title) title = r.name;
      if (title) { const saved = store.mine.find(m => m.id === id); if (saved) Object.assign(saved, { name: title, ids: ids.slice() }); else store.mine.push({ id: id = 'r' + Date.now(), name: title, ids: ids.slice() }); }
      const same = !title && has(R.GROUPS, r.group) && R.fit(R.entryLoad({ ex: ids }, ALL), R.GROUPS[r.group]) >= 0.55;
      box.close(); usePlan(ids, title, title ? id : undefined, same ? r.group : undefined); toast(title ? title + ' kaydedildi' : 'Bugünün rutini değişti');
    });
    const drop = r.id ? btn('quiet', 'Bu rutini sil', () => {
      if (!sure) { sure = true; drop.textContent = 'Silmek için bir daha dokun'; return; }
      store.mine = store.mine.filter(m => m.id !== r.id); if (store.plan && store.plan.mine === r.id) store.plan = null; save(); box.close(); showToday(); toast('Rutin silindi');
    }) : null;
    box.onclose = null; box.replaceChildren(el('div', { class: 'sheet-body editor' },
      el('div', { class: 'row' }, el('h2', { id: 'sheetTitle' }, r.ids.length ? 'Rutini düzenle' : 'Yeni rutin'), btn('close', icon(I.cross), () => box.close(), { 'aria-label': 'Kapat, değişiklikleri bırak' })),
      el('section', {}, el('h3', {}, 'Adı'), name, el('p', { class: 'soft' }, 'Ad verirsen rutinlerine kaydedilir. Vermezsen yalnız bugün için geçerli olur.')),
      el('section', {}, el('h3', {}, 'Seçtiklerin'), sum, list), el('section', {}, el('h3', {}, 'Hareket ekle'), search, pool), el('div', { class: 'stack foot' }, ok, drop)));
    paint(); box.showModal(); box.scrollTop = 0;
  }

  // ---- countdowns, shared by rests, timed sets, warm-ups and stretches
  const LEAD = 4; // seconds to get into position
  const left = t => Math.max(0, Math.ceil((t - Date.now()) / 1000));
  const fmt = v => String(v).replace('.', ',');
  /** What a countdown shows: the number, how full the ring is, and the part it is in. o: { seconds, side, lead } */
  function face(ms, o) {
    const s = Math.max(0, Math.ceil(ms / 1000)), whole = o.seconds * (o.side ? 2 : 1);
    const part = o.lead && s > whole ? 'lead' : o.side && s <= o.seconds ? 'other' : 'main', base = part === 'lead' ? whole : part === 'main' && o.side ? o.seconds : 0;
    return { part, n: s - base, v: Math.max(0, Math.min(1, (ms / 1000 - base) / (part === 'lead' ? LEAD : o.seconds))) };
  }
  function ringOf(label, n, v) {
    const b = el('b', { role: 'timer', 'aria-label': label }, String(n));
    return el('div', { class: 'ring', style: '--v:' + v }, svg('<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="bg" cx="60" cy="60" r="54"/><circle class="fg" cx="60" cy="60" r="54" pathLength="100"/></svg>'), b);
  }
  /** Running ring. o: { ms(): time left, seconds, side, lead, label, part(now, before), end() } */
  function clock(o) {
    const ring = ringOf(o.label, '', 1), b = ring.lastChild; let shown, part;
    const tick = () => {
      const ms = o.ms(); if (ms <= 0) { clearInterval(timer); return o.end(); }
      const f = face(ms, o); ring.style.setProperty('--v', f.v);
      if (f.part !== part) { const before = part; part = f.part; shown = undefined; if (o.part) o.part(part, before); }
      if (f.n !== shown) { if (shown !== undefined && f.n < 4) tone(520, 0, 0.1); shown = f.n; b.textContent = f.n; ring.classList.toggle('soon', f.n < 4); }
    };
    tick(); timer = setInterval(tick, 200); return ring;
  }
  /** Shows and says the parts of a timed exercise: get ready, go, other side. */
  const partOf = (note, ex, text) => (now, before) => {
    note.textContent = now === 'lead' ? 'Hazırlan' : ex.dose.side ? (now === 'other' ? 'Şimdi diğer taraf' : 'İlk taraf') : text;
    if (viewer) viewer.setSide(now === 'other', true);
    if (now === 'lead' && !before) say(ex.name); else if (before) { tone(880, 0, 0.22); buzz(40); say(now === 'other' ? 'Taraf değiştir' : 'Başla'); }
  };
  function figure(ex) {
    state.ex = ex; if (!viewer) return;
    if (viewer.ex.id !== ex.id) { viewer.setExercise(ex); setSpeed(1); viewer.setAutoRotate(!reduced); }
    viewer.play();
  }
  const barsOf = (label, list) => el('div', { class: 'bars', role: 'img', 'aria-label': label }, ...list.map(v => el('i', { style: '--v:' + v })));
  const howTo = ex => el('details', {}, el('summary', {}, 'Nasıl yapılır', icon(I.next)), el('ol', { class: 'steps' }, ...ex.steps.map(s => el('li', {}, el('span', {}, s)))));

  // ---- warm-up and stretching: one after the other, on their own
  const span = ex => ex.dose.seconds * (ex.dose.side ? 2 : 1) + LEAD;
  function flowTime(ids) { return ids.length ? Math.max(1, Math.round(ids.reduce((s, id) => s + span(find(id)), 0) / 60)) : 0; }
  /** next: where to go afterwards. While waiting, "hold" is the time left (0: not started); while running, "end" is when it is over. */
  function startFlow(kind, ids, next) { store.flow = { date: today(), kind, ids, p: 0, end: 0, hold: 0, next }; save(); go(kind); }
  function showFlow() {
    const f = store.flow, ex = find(f.ids[f.p]), K = KINDS[f.kind], next = f.ids[f.p + 1] && find(f.ids[f.p + 1]), many = f.ids.length > 1;
    const o = { seconds: ex.dose.seconds, side: ex.dose.side, lead: true, label: 'Kalan süre' }, note = el('p', { class: 'dose' }, R.doseText(ex.dose));
    clearInterval(timer); awake(true); figure(ex); let main;
    if (f.end && f.end <= Date.now()) f.end = f.hold = 0; // the page was closed while it ran
    if (f.end) {
      main = [clock(Object.assign(o, { ms: () => f.end - Date.now(), part: partOf(note, ex, K.calm), end: () => { chime(); nextFlow(); } })),
        btn('quiet wide', 'Süreyi durdur', () => { f.hold = Math.max(1000, f.end - Date.now()); f.end = 0; save(); showFlow(); })];
    } else {
      const s = face(f.hold || ex.dose.seconds * (ex.dose.side ? 2 : 1) * 1000, o); if (viewer) viewer.setSide(s.part === 'other', true);
      main = [ringOf(o.label, s.n, s.v), btn('primary', [icon(I.play), f.hold || f.p ? 'Devam et' : many ? K.start : 'Başlat'], () => { unlock(); f.end = Date.now() + (f.hold || span(ex) * 1000); f.hold = 0; save(); showFlow(); })];
    }
    screen('workout', null, ex.name, '', el('div', { class: 'work' }, many ? barsOf(K.name + ', ' + (f.p + 1) + '. hareket, toplam ' + f.ids.length, f.ids.map((_, n) => (n < f.p ? 1 : 0))) : null,
      el('h1', {}, ex.name), note, ...main,
      el('div', { class: 'after' }, next ? btn('', 'Sonrakine geç: ' + next.name, nextFlow) : null, btn('', many ? K.skip : 'Vazgeç', () => endFlow())), howTo(ex)));
    state.ex = ex;
  }
  function nextFlow() {
    const f = store.flow; f.p++; f.hold = 0; if (f.p >= f.ids.length) return endFlow(true);
    f.end = Date.now() + span(find(f.ids[f.p])) * 1000; save(); showFlow();
  }
  function endFlow(done) {
    const f = store.flow, K = KINDS[f.kind], to = f.next === 'antrenman' && !store.workout ? 'bugun' : f.next; store.flow = null; save();
    if (done) { buzz([60, 50, 60]); say(f.ids.length > 1 ? K.done : 'Süre doldu'); toast(f.ids.length > 1 ? K.done : 'Süre doldu'); }
    history.replaceState(null, '', '#' + to); route();
  }

  // ---- guided workout, one set at a time
  const lastOf = id => R.sessions(store.log, id).pop();
  function begin() {
    const p = store.plan, profile = { goal: store.profile.goal, level: store.profile.level, feel: feel() }, w = { date: today(), group: p.group, title: p.title, mode: p.mode, profile, ids: p.ids.slice(), i: 0, start: Date.now(), done: p.ids.map(() => []), rest: 0, run: 0, auto: false };
    w.use = p.ids.map(id => { const d = doseIn(w, find(id)), l = lastOf(id); return { v: d.reps || d.seconds, kg: l ? l.sets[l.sets.length - 1][1] : 0 }; });
    store.workout = w; save();
  }

  /** A number with a minus and a plus button; it can also be typed. */
  function stepper(label, value, step, min, max, onchange) {
    const input = el('input', { type: 'text', inputmode: 'decimal', value: fmt(value), 'aria-label': label, autocomplete: 'off' });
    const set = v => {
      value = Math.max(min, Math.min(max, Math.round(v * 100) / 100)); input.value = fmt(value); onchange(value);
      if (!reduced && input.animate) input.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
    };
    input.addEventListener('change', () => { const v = parseFloat(input.value.replace(',', '.')); set(isFinite(v) ? v : value); });
    input.addEventListener('focus', () => input.select());
    return el('div', { class: 'stepper' }, el('span', {}, label), el('div', {},
      btn('', icon(I.minus), () => set(value - step), { 'aria-label': label + ', azalt' }), input, btn('', icon(I.plus), () => set(value + step), { 'aria-label': label + ', artır' })));
  }

  function showWorkout(fresh) {
    const w = store.workout, ex = find(w.ids[w.i]), d = doseIn(w, ex), total = d.sets, did = w.done[w.i].length, use = w.use[w.i];
    clearInterval(timer); awake(true);
    if (w.rest && left(w.rest) <= 0) w.rest = 0;
    if (w.run && left(w.run) <= 0) return finishSet(d.seconds); // time ran out while the page was closed
    figure(ex); if (viewer && !w.run) viewer.setSide(false, true);
    const dots = el('ol', { class: 'sets', 'aria-label': total + ' setin ' + did + ' tanesi bitti' }, ...Array.from({ length: total }, (_, n) =>
      el('li', { class: n < did ? 'ok' + (fresh && n === did - 1 ? ' new' : '') : n === did && !w.rest ? 'now' : '' }, n < did ? icon(I.tick, fresh && n === did - 1 ? 'tick' : '') : String(n + 1))));
    const note = el('p', { class: 'dose' }, w.rest ? 'Sırada: ' + ex.name + ', ' + (did + 1) + '. set' : R.doseText(d)), again = w.auto && did > 0;
    let main;
    if (w.rest) {
      main = [clock({ ms: () => w.rest - Date.now(), seconds: d.rest, label: 'Kalan dinlenme', end: () => {
        buzz([80, 60, 80]); chime(); w.rest = 0; save(); if (again) return go1();
        showWorkout(); setTimeout(() => say(ex.name + ', ' + (did + 1) + '. set'), 500);
      } }), el('div', { class: 'pair' }, btn('quiet', '+15 saniye', () => { w.rest += 15000; save(); }), btn('primary', 'Dinlenmeyi geç', () => { unlock(); w.rest = 0; save(); if (again) go1(); else showWorkout(); }))];
    } else if (w.run) {
      main = [clock({ ms: () => w.run - Date.now(), seconds: d.seconds, side: d.side, lead: true, label: 'Kalan süre', part: partOf(note, ex, R.doseText(d)), end: () => { chime(); finishSet(d.seconds); } }),
        btn('quiet wide', 'Seti erken bitir', () => {
          const gone = d.seconds * (d.side ? 2 : 1) - left(w.run); if (gone <= 0) { w.run = 0; w.auto = false; save(); return showWorkout(); }
          finishSet(gone > d.seconds ? gone - d.seconds : gone);
        })];
    } else if (count) main = countView(note);
    else if (d.seconds) main = [dots, btn('primary', [icon(I.play), d.seconds + ' saniyeyi başlat'], () => { unlock(); w.auto = true; go1(); })];
    else {
      const one = (ex.motion.props || []).includes('dumbbell-one');
      const kg = R.weighted(ex) ? stepper(ex.equipment === 'barbell' ? 'Bar toplam, kg' : ex.equipment === 'kettlebell' ? 'Kettlebell, kg' : one ? 'Dambıl, kg' : 'Her dambıl, kg', use.kg, R.STEP[ex.equipment], 0, 400, v => { use.kg = v; save(); }) : null;
      main = [dots, el('div', { class: 'steppers' }, stepper('Tekrar', use.v, 1, 1, 200, v => { use.v = v; save(); }), kg), el('div', { class: 'stack' }, btn('primary', [icon(I.tick), 'Seti bitirdim'], () => { unlock(); w.auto = false; finishSet(); }),
        viewer ? btn('quiet', [icon(I.voice), 'Modelle birlikte say'], () => { unlock(); w.auto = true; go1(); }) : null)];
    }
    /** Starts the set by itself: counting for repetitions, the clock for seconds. */
    function go1() { if (d.seconds) { w.run = Date.now() + span(Object.assign({}, ex, { dose: d })) * 1000; save(); showWorkout(); } else startCount(); }

    const nextEx = w.ids[w.i + 1] && find(w.ids[w.i + 1]), last = lastOf(ex.id);
    const tip = w.rest ? (again ? 'Dinlenme bitince sonraki set kendiliğinden başlar.' : '') : w.run || count ? '' : last ? 'Geçen sefer ' + R.setsText(ex, last.sets) + '. ' + R.advise(ex, last, d) : !w.i && !did && !store.profile.prep ? 'Önce 3-5 dakika hafif tempoda ısın.' : '';
    const after = w.rest ? [btn('', [icon(I.undo), 'Son seti geri al'], undo), again ? btn('', 'Kendim başlatayım', () => { w.auto = false; save(); showWorkout(); }) : null] : count ? [] : [btn('', nextEx ? 'Sonrakine geç: ' + nextEx.name : 'Antrenmanı bitir', () => step())];
    screen('workout', null, ex.name, '', el('div', { class: 'work' }, barsOf((w.i + 1) + '. hareket, toplam ' + w.ids.length, w.ids.map((id, n) => (n < w.i ? 1 : n === w.i ? Math.min(1, did / total) : 0))),
      el('h1', {}, w.rest ? 'Dinlen' : ex.name), note, tip ? el('p', { class: 'tip' }, tip) : null, ...main, el('div', { class: 'after' }, ...after), howTo(ex)));
    state.ex = ex;
  }

  // ---- counting along: the figure sets the pace, one repetition per round of its motion
  let count = null;
  function startCount() {
    const w = store.workout, ex = find(w.ids[w.i]); endCount(); save();
    const c = count = { goal: Math.round(w.use[w.i].v), per: ex.motion.count || (ex.dose.side ? 0.5 : 1), side: ex.dose.side, rounds: 0, reps: 0, lead: 3 }, NUM = ['Başla', 'Bir', 'İki', 'Üç'];
    showWorkout(); viewer.restart(); viewer.pause();
    const beat = () => { if (!say(NUM[c.lead])) tone(c.lead ? 520 : 880, 0, c.lead ? 0.1 : 0.3); };
    beat(); timer = setInterval(() => { c.lead--; beat(); if (!c.lead) { clearInterval(timer); viewer.restart(); viewer.play(); } c.paint(); }, 1000);
  }
  function endCount() { if (!count) return; count = null; clearInterval(timer); if (viewer) viewer.play(); }
  function countView(note) {
    const c = count, ring = ringOf('Yapılan tekrar', '', 0), b = ring.lastChild, acts = el('div', { class: 'pair' }), hold = btn('quiet', '', () => (viewer.playing ? viewer.pause() : viewer.play()));
    const stop = btn('primary', '', () => { const w = store.workout, n = c.reps; endCount(); if (n) return finishSet(n); w.auto = false; save(); showWorkout(); });
    acts.append(hold, stop);
    c.paint = () => {
      b.textContent = c.lead || c.reps; ring.style.setProperty('--v', c.lead ? 0 : c.reps / c.goal); hold.hidden = !!c.lead; stop.className = c.reps ? 'primary' : 'quiet';
      note.textContent = c.lead ? 'Hazırlan' : viewer.playing ? c.goal + ' tekrar, ' + (c.side ? 'her taraf' : 'modelle aynı anda') : 'Durakladı';
      hold.textContent = viewer.playing || c.lead ? 'Duraklat' : 'Devam et'; stop.textContent = c.reps ? 'Burada bitir' : 'Vazgeç';
    };
    c.paint(); return [ring, acts];
  }
  function onCycle() {
    const c = count; if (!c || c.lead) return;
    const n = Math.min(c.goal, Math.floor(++c.rounds * c.per)); if (n === c.reps) return;
    c.reps = n; if (n >= c.goal) { endCount(); return finishSet(n, n + '. '); }
    c.paint(); if (!say(c.goal > 5 && c.goal - n === 2 ? n + ', son iki' : String(n))) tone(620, 0, 0.09);
  }

  /** v: seconds held or repetitions counted; left out when they come from the stepper. said: words to speak first. */
  function finishSet(v, said) {
    const w = store.workout, d = doseIn(w, find(w.ids[w.i])), use = w.use[w.i]; let fresh = '';
    clearInterval(timer); buzz(40); w.run = 0; w.done[w.i].push([v === undefined ? use.v : v, use.kg]);
    if (w.done[w.i].length >= d.sets) {
      if (w.i === w.ids.length - 1) return complete();
      w.i++; fresh = '. Sırada ' + find(w.ids[w.i]).name;
    }
    say((said || '') + 'Dinlen' + fresh); w.rest = Date.now() + d.rest * 1000; save(); showWorkout(true);
  }
  function undo() {
    const w = store.workout; clearInterval(timer); w.rest = 0;
    if (!w.done[w.i].length && w.i) w.i--;
    w.done[w.i].pop(); save(); showWorkout();
  }
  function step() {
    const w = store.workout; clearInterval(timer); w.rest = w.run = 0; w.auto = false;
    if (w.i === w.ids.length - 1) return complete();
    w.i++; save(); showWorkout();
  }
  function complete() {
    const w = store.workout, entry = entryOf(w), count = Object.values(entry.sets).reduce((a, b) => a + b.length, 0);
    clearInterval(timer); awake(false); store.workout = null; if (store.flow && store.flow.next === 'antrenman') store.flow = null;
    if (!entry.ex.length) { save(); toast('Hiç set yapılmadı, kaydedilmedi'); return go('bugun'); }
    const goal = store.profile.days, medals = () => R.badges(store.log, today(), goal, ALL).filter(b => b.v >= b.goal).map(b => b.name), had = medals();
    const best = R.records(entry, store.log), kg = R.volume(entry, ALL), min = w.start ? Math.round((Date.now() - w.start) / 60000) : 0;
    store.log.push(entry); store.plan = null; save(); send('workout', { entry });
    history.replaceState(null, '', '#bugun');
    const t = tomorrow(), week = R.weeks(store.log, today(), 1)[0], ids = prepFor(w, 'esneme');
    const facts = [...medals().filter(n => !had.includes(n)).map(n => ['Yeni rozet', n]), ...best.map(b => ['Yeni en iyin: ' + find(b.id).name, R.setsText(find(b.id), [b.set])]), kg ? ['Kaldırdığın toplam ağırlık', kg.toLocaleString('tr-TR') + '\u00a0kg'] : null, min > 1 ? ['Süre', min + ' dakika'] : null, ['Bu hafta', week >= goal ? 'hedefin tamam' : week + ' / ' + goal + ' gün']].filter(Boolean);
    screen('done', 'bugun', 'Eline sağlık', 'Çalışan kasların modelde renkli.', el('div', { class: 'done' },
      el('div', { class: 'medal' }, icon(I.tick, 'tick')),
      el('h2', {}, entry.ex.length + ' hareket, ' + count + ' set bitti'),
      el('dl', { class: 'facts-list' }, ...facts.map(([a, b], n) => el('div', { style: '--n:' + n }, el('dt', {}, a), el('dd', {}, b)))),
      el('p', { class: 'soft' }, 'Yarın ' + (t === 'hafif' ? 'hafif bir gün' : R.lower(R.groupName(t, w.mode))) + ' öneriyorum. Bugün çalışan kasların en az bir gün dinlensin.'),
      el('div', { class: 'stack' }, ids.length ? btn('primary', ['Esnemeye geç, ' + flowTime(ids) + ' dakika', icon(I.next)], () => { unlock(); startFlow('esneme', ids, 'bugun'); }) : null, btn(ids.length ? 'quiet' : 'primary', 'Bugünlük bu kadar', () => showToday()))));
    light(R.entryLoad(entry, ALL)); buzz([60, 50, 60, 50, 120]); say('Eline sağlık, antrenman bitti');
  }

  // ---- all exercises
  const load = e => Math.max(0, ...ranked(e).filter(([id]) => muscle[id].region === state.region).map(m => m[1]));
  // "Gögüs", "gogus" and "GÖĞÜS" all find the same thing.
  const fold = s => R.lower(s).replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ALSO = { squat: 'çömelme', lunge: 'öne adım hamle', row: 'çekiş', press: 'itiş', curl: 'kol kaldırma pazu', plank: 'köprü', fly: 'açış', triceps: 'arka kol', basamaga: 'basamak' };
  const words = Object.fromEntries(ALL.map(e => [e.id, fold([...Object.keys(ALSO).filter(k => fold(e.name + ' ' + e.altName).includes(k)).map(k => ALSO[k]), e.name, e.altName, EQUIP[e.equipment], e.level, e.kind ? KINDS[e.kind].name + (e.kind === 'esneme' ? ' germe stretching' : ' warm up') : '', ...ranked(e).filter(m => m[1] >= 0.5).flatMap(m => [muscle[m[0]].name, MD.regions.find(r => r.id === muscle[m[0]].region).name])].join(' '))]));
  function matches() {
    if (state.query.trim()) {
      const q = fold(state.query).split(/\s+/).filter(Boolean), rank = e => (fold(e.name).includes(q[0]) ? 0 : 2) + (e.kind ? 1 : 0);
      return ALL.filter(e => q.every(w => words[e.id].includes(w))).sort((a, b) => rank(a) - rank(b));
    }
    if (has(KINDS, state.region)) return ALL.filter(e => e.kind === state.region);
    const list = MAIN.filter(e => modeOf(e) === store.mode);
    if (state.region === FAV) return list.filter(e => store.favs.includes(e.id));
    return state.region ? list.filter(e => load(e) >= 0.5).sort((a, b) => load(b) - load(a)) : list;
  }
  function setRegion(id) {
    state.region = id; if (id) { state.query = ''; if ($('search')) $('search').value = ''; }
    const r = MD.regions.find(x => x.id === id), map = {};
    $('hint').textContent = r ? r.name + ' seçili' : id === FAV ? 'Kalp koyduğun hareketler' : has(KINDS, id) ? KINDS[id].text : 'Çalıştırmak istediğin kasa dokun';
    MD.muscles.forEach(m => { if (m.region === id) map[m.id] = 1; });
    if (viewer) { viewer.setMuscles(map); if (r) viewer.setView(r.view); else if (!reduced) viewer.setAutoRotate(true); }
    panel.querySelectorAll('.chip[data-region]').forEach(c => {
      const on = c.dataset.region === (id || '');
      c.setAttribute('aria-pressed', on);
      if (on) c.parentNode.scrollTo({ left: c.offsetLeft - c.parentNode.clientWidth / 2 + c.offsetWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
    });
    fillList();
  }
  function fillList() {
    const box = $('list'); if (!box) return;
    const found = matches(), r = MD.regions.find(x => x.id === state.region), q = state.query.trim(), kind = !q && has(KINDS, state.region) && KINDS[state.region];
    $('listTitle').textContent = q ? 'Arama' : r ? r.name : kind ? kind.name : state.region === FAV ? 'Favoriler' : 'Hepsi'; $('listCount').textContent = found.length + ' hareket';
    panel.querySelector('.list-head .seg').hidden = !!q || !!kind; // a search looks through both kinds
    box.replaceChildren(); // frees the pictures so they can be used again
    if (!found.length) {
      const text = q ? '"' + q + '" ile eşleşen hareket yok. Kas ya da alet adıyla da arayabilirsin.' : state.region === FAV ? MODES[store.mode].name + ' favorin yok. Bir hareketi açıp kalbe dokun.' : r.name + ' için ' + R.lower(MODES[store.mode].name) + ' hareket yok.';
      return box.append(el('div', { class: 'empty' }, text, btn('quiet', 'Hepsini göster', () => { state.query = ''; $('search').value = ''; setRegion(null); })));
    }
    if (kind) {
      const ids = found.filter(e => R.safe(e, sore())).map(e => e.id);
      box.append(btn('quiet wide', [icon(I.play), 'Sırayla yap, ' + flowTime(ids) + ' dakika'], () => { unlock(); startFlow(state.region, ids, 'hareketler'); }));
    }
    const about = ex => (ex.kind && q ? KINDS[ex.kind].name : q ? EQUIP[ex.equipment] + ', ' + R.lower(muscle[ranked(ex)[0][0]].name) : ranked(ex).slice(0, 2).map(m => muscle[m[0]].name).join(', '));
    box.append(el('ul', { class: 'grid' }, ...found.map(ex => el('li', {}, btn('tile', [still(ex), el('strong', {}, ex.name), el('span', {}, about(ex))], () => go(ex.id))))));
    drainSoon();
  }
  function showMoves() {
    if (!store.mode) {
      screen('moves', 'hareketler', 'Hareketler', 'Her hareketi 3D izle', el('div', {}, el('h2', {}, 'Aletli mi, aletsiz mi?'), modeQuestion(showMoves)));
      light({}); drainSoon(); return;
    }
    const chip = (id, name) => btn('chip', name, () => setRegion(state.region === id ? null : id), { 'data-region': id || '', 'aria-pressed': 'false' });
    const top = state.tab === 'hareketler' || app.dataset.screen === 'moves' ? 0 : state.scroll.hareketler;
    if (state.region === FAV && !store.favs.length) state.region = null;
    const search = el('input', { type: 'search', id: 'search', placeholder: 'Hareket, kas veya alet ara', 'aria-label': 'Hareket ara', autocomplete: 'off', enterkeyhint: 'search', oninput: () => { state.query = search.value; if (state.region && state.query.trim()) setRegion(null); else fillList(); } });
    search.value = state.query;
    screen('moves', 'hareketler', 'Hareketler', 'Çalıştırmak istediğin kasa dokun', el('div', {},
      el('div', { class: 'search' }, svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.2 15.2L20 20"/></svg>'), search),
      el('div', { class: 'chips filters', role: 'group', 'aria-label': 'Hareket türü ve vücut bölgesi' }, chip(null, 'Tümü'), store.favs.length ? chip(FAV, 'Favoriler') : null, ...Object.keys(KINDS).map(k => chip(k, KINDS[k].name)), ...MD.regions.map(r => chip(r.id, r.name))),
      el('div', { class: 'row list-head' }, el('div', {}, el('h2', { id: 'listTitle' }), el('p', { class: 'soft', id: 'listCount' })), modeSwitch(fillList)),
      el('div', { id: 'list' })));
    setRegion(state.region); if (top) panel.scrollTop = top;
  }

  // ---- one exercise
  const shortDate = date => { const p = date.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }); };
  /** Best set over time: a line once there are two sessions, a sentence before that. */
  function progress(ex) {
    const list = R.sessions(store.log, ex.id).slice(-12); if (!list.length) return null;
    const heavy = list.some(s => s.top[1] > 0), val = s => (heavy ? s.top[1] : s.top[0]), v = list.map(val), hi = Math.max(...v), lo = Math.min(...v);
    const best = list.reduce((a, b) => (b.top[1] > a.top[1] || (b.top[1] === a.top[1] && b.top[0] > a.top[0]) ? b : a));
    const unit = heavy ? 'kg' : ex.dose.seconds ? 'saniye' : 'tekrar', out = el('section', { class: 'block' }, el('h2', {}, 'Gelişimin'), el('p', { class: 'soft' }, 'En iyi setin ' + R.setsText(ex, [best.top]) + ' (' + shortDate(best.date) + ').'));
    if (list.length > 1) {
      const X = i => 14 + i / (list.length - 1) * 292, Y = n => (hi === lo ? 52 : 84 - (n - lo) / (hi - lo) * 56), last = list.length - 1;
      const text = (i, a) => '<text x="' + X(i) + '" y="' + (Y(v[i]) - 12) + '" text-anchor="' + a + '">' + fmt(v[i]) + ' ' + unit + '</text>';
      out.append(svg('<svg class="trend" viewBox="0 0 320 124" role="img" aria-label="Her antrenmandaki en iyi set, ' + unit + ': ' + v.map(fmt).join(', ') + '"><path class="base" d="M14 100H306"/><path class="line" pathLength="1" d="M' + v.map((n, i) => X(i).toFixed(1) + ' ' + Y(n).toFixed(1)).join('L') + '"/>' +
        v.map((n, i) => '<circle cx="' + X(i) + '" cy="' + Y(n) + '" r="' + (i === last ? 6 : 3.5) + '"' + (i === last ? ' class="end"' : '') + '/>').join('') + text(0, 'start') + text(last, 'end') +
        '<text class="day" x="14" y="118">' + shortDate(list[0].date) + '</text><text class="day" x="306" y="118" text-anchor="end">' + shortDate(list[last].date) + '</text></svg>'));
    }
    return out;
  }
  /** Shows a common mistake on the figure. "Doğru" and "Yanlış" then switch between the two forms from the same side. */
  function showForm(ex, i, wrong) {
    const m = WRONG[ex.id][i]; state.wrong = { ex, i, wrong };
    viewer.setVariant(P.spoil(ex.motion, wrong ? m : { yaw: m.yaw })); viewer.setAutoRotate(false); viewer.play();
    app.classList.toggle('wrong', wrong); paintStage(); $('compare').hidden = false; $('phase').textContent = wrong ? ex.mistakes[i] : 'Doğrusu böyle';
    $('compare').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.form === 'wrong') === wrong));
    panel.querySelectorAll('.mistakes button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === i)); insets();
  }
  function clearForm() { if (!state.wrong) return; state.wrong = null; app.classList.remove('wrong'); $('compare').hidden = true; paintStage(); if (viewer) insets(); }
  function showDetail(ex) {
    if (!store.mode) setMode(modeOf(ex));
    const list = ex.kind ? ALL.filter(e => e.kind === ex.kind) : state.from === 'bugun' && store.plan && store.plan.ids.includes(ex.id) ? store.plan.ids.map(find) : matches().includes(ex) ? matches() : MAIN.filter(e => modeOf(e) === modeOf(ex));
    const next = list[(list.indexOf(ex) + 1) % list.length], d = R.dose(ex, now()), hurt = sore().filter(j => !R.safe(ex, [j]));
    const logged = () => entriesOn(today()).some(e => e.ex.includes(ex.id));
    const mark = btn('quiet', '', () => {
      if (logged()) store.log.forEach(e => { if (e.date === today()) { e.ex = e.ex.filter(id => id !== ex.id); if (e.sets) delete e.sets[ex.id]; } });
      else { let e = entriesOn(today()).find(x => x.group === R.FREE && !x.title); if (!e) store.log.push(e = { date: today(), group: R.FREE, mode: modeOf(ex), ex: [], sets: {} }); e.ex.push(ex.id); buzz(40); }
      store.log = store.log.filter(e => e.group !== R.FREE || e.ex.length); save(); paint();
      toast(logged() ? 'Geçmişe eklendi' : 'Geçmişten çıkarıldı');
    });
    const paint = () => { mark.setAttribute('aria-pressed', logged()); mark.replaceChildren(...(logged() ? [icon(I.tick, 'tick'), 'Bugün yaptım'] : ['Bugün yaptım olarak ekle'])); };
    paint();
    const fav = btn('fav', icon(I.heart), () => {
      const on = !store.favs.includes(ex.id); store.favs = on ? [...store.favs, ex.id] : store.favs.filter(id => id !== ex.id); save();
      fav.setAttribute('aria-pressed', on); toast(on ? 'Favorilere eklendi, rutinine daha sık girecek' : 'Favorilerden çıkarıldı');
    }, { 'aria-label': 'Favorilere ekle', 'aria-pressed': String(store.favs.includes(ex.id)) });
    const wrongs = viewer && WRONG[ex.id] || [], mistake = (s, i) => el('li', {}, wrongs[i]
      ? btn('', [icon(I.cross), el('span', {}, s), icon(I.play)], () => showForm(ex, i, true), { 'data-i': i, 'aria-pressed': 'false' }) : el('p', {}, icon(I.cross), el('span', {}, s)));
    const facts = ex.kind ? ex.altName + '. ' + KINDS[ex.kind].name + ' hareketi. ' + R.doseText(ex.dose) + '.' : ex.altName + '. ' + EQUIP[ex.equipment] + '. Seviye: ' + R.lower(ex.level) + '. Sana göre ' + d.sets + ' set, ' + R.doseText(d) + '.';
    const go2 = next === ex ? null : btn(ex.kind ? 'quiet' : 'primary', ['Sıradaki: ' + next.name, icon(I.next)], () => go(next.id));
    screen('detail', null, ex.name, '', el('div', { class: 'detail' },
      el('div', { class: 'row' }, el('h1', {}, ex.name), ex.kind ? null : fav), el('p', { class: 'facts' }, facts),
      hurt.length ? el('p', { class: 'ask hurt' }, yours(hurt) + ' zorlayabilir. Ağrıdığını ya da hassas olduğunu söylediğin için ' + (ex.kind ? 'önerilerime' : 'rutinine') + ' eklemiyorum.') : null,
      el('section', { class: 'block' }, el('h2', {}, ex.kind === 'esneme' ? 'Esneyen kaslar' : 'Çalışan kaslar'),
        el('ul', { class: 'muscles' }, ...ranked(ex).map(([id, v]) => el('li', {}, el('span', {}, muscle[id].name),
          el('i', { style: '--w:' + Math.round(v * 100) + '%;--c:' + heatColor(v), role: 'img', 'aria-label': v >= 0.8 ? 'Çok çalışır' : v >= 0.5 ? 'Orta çalışır' : 'Az çalışır' }))))),
      ex.kind ? null : progress(ex),
      el('section', { class: 'block' }, el('h2', {}, 'Nasıl yapılır'), el('ol', { class: 'steps' }, ...ex.steps.map(s => el('li', {}, el('span', {}, s))))),
      el('section', { class: 'block' }, el('h2', {}, 'Sık yapılan hatalar'), wrongs.some(Boolean) ? el('p', { class: 'soft lead' }, 'Birine dokun, model yanlışını göstersin.') : null, el('ul', { class: 'mistakes' }, ...ex.mistakes.map(mistake))),
      el('p', { class: 'note' }, 'Keskin bir ağrı hissedersen hareketi bırak.'),
      el('div', { class: 'stack' }, ex.kind ? btn('primary', [icon(I.play), R.doseText(ex.dose) + ', başlat'], () => { unlock(); startFlow(ex.kind, [ex.id], ex.id); }) : mark, go2)));
    state.ex = ex;
    if (viewer) {
      viewer.setExercise(ex); setSpeed(1); viewer.play(); viewer.setAutoRotate(!reduced);
      $('canvas').setAttribute('aria-label', ex.name + ' hareketini yapan 3D model. Sürükleyerek veya ok tuşlarıyla döndür.');
    }
    send('open', { id: ex.id, name: ex.name });
  }

  // ---- history
  function weekBars() {
    const w = R.weeks(store.log, today(), 8), goal = store.profile.days, top = Math.max(goal, ...w), run = R.weekStreak(store.log, today(), goal);
    if (!w.slice(0, 7).some(Boolean)) return null;
    return el('section', { class: 'block' }, el('h2', {}, 'Son 8 hafta'), el('p', { class: 'soft' }, run > 1 ? run + ' haftadır hedefini tutturuyorsun.' : 'Çizgi haftalık hedefin, ' + goal + ' gün.'),
      el('div', { class: 'weeks', role: 'img', 'aria-label': 'Haftalara göre antrenman günü, eskiden yeniye: ' + w.join(', '), style: '--goal:' + goal / top }, el('div', {}, ...w.map((n, i) => el('i', { class: n >= goal ? 'full' : '', style: '--v:' + n / top + ';--n:' + i }, n ? el('b', {}, String(n)) : null)))),
      el('div', { class: 'row soft weeks-ends' }, el('span', {}, '7 hafta önce'), el('span', {}, 'Bu hafta')));
  }
  function badgeList() {
    const list = R.badges(store.log, today(), store.profile.days, ALL);
    return el('section', { class: 'block' }, el('h2', {}, 'Rozetler'), el('ul', { class: 'badges' }, ...list.map(b => {
      const done = b.v >= b.goal, part = b.goal >= 1000 ? '%' + Math.floor(b.v / b.goal * 100) : b.v + '/' + b.goal;
      return el('li', { class: done ? 'won' : '', style: '--v:' + b.v / b.goal }, el('i', { role: 'img', 'aria-label': done ? 'Kazanıldı' : part }, done ? icon(I.tick) : part), el('span', {}, b.name));
    })));
  }
  function showHistory() {
    const t = today(), sum = {}, worked = store.log.filter(e => e.group !== R.REST);
    const week = worked.filter(e => { const d = R.daysAgo(e.date, t); return d >= 0 && d < 7; });
    week.forEach(e => { const l = R.entryLoad(e, ALL); for (const m in l) sum[m] = Math.min(1, (sum[m] || 0) + l[m] * 0.6); });
    const weak = MD.regions.map(r => [r.name, Math.max(...MD.muscles.filter(m => m.region === r.id).map(m => sum[m.id] || 0))]).sort((a, b) => a[1] - b[1])[0];
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return d; });
    const sorted = store.log.map((e, i) => [e, i]).sort((a, b) => (a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : b[1] - a[1]));
    const dayText = date => { const n = R.daysAgo(date, t); if (n === 0) return 'Bugün'; if (n === 1) return 'Dün'; const p = date.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }); };
    const remove = (e, cls, text) => btn(cls, text, () => { store.log = store.log.filter(x => x !== e); store.plan = null; save(); const top = panel.scrollTop; showHistory(); panel.scrollTop = top; toast('Kayıt silindi'); }, { 'aria-label': R.label(e, ALL) + ' kaydını sil' });
    const card = e => {
      const kg = R.volume(e, ALL), head = el('div', {}, el('strong', {}, R.label(e, ALL)), el('span', {}, dayText(e.date) + (e.ex.length ? ', ' + e.ex.length + ' hareket' : '') + (kg ? ', ' + kg.toLocaleString('tr-TR') + ' kg' : '')));
      if (!e.ex.length) return el('li', {}, head, remove(e, 'drop', icon(I.cross)));
      const redo = btn('quiet', 'Bunu bugün yap', () => { if (!store.workout && has(MODES, e.mode)) setMode(e.mode); usePlan(e.ex, R.label(e, ALL)); });
      return el('li', {}, el('details', {}, el('summary', {}, head, icon(I.next)), el('ul', {}, ...e.ex.map(id => { const s = (e.sets || {})[id]; return el('li', {}, btn('', find(id).name, () => go(id)), el('span', {}, s ? R.setsText(find(id), s) : 'yapıldı')); })), el('div', { class: 'pair even' }, redo, remove(e, 'quiet', 'Kaydı sil'))));
    };
    screen('history', 'gecmis', 'Son 7 gün', week.length ? 'Renkli yerler çalıştığın kaslar. ' + weak[0] + (weak[1] ? ' en az çalışan bölgen.' : ' henüz hiç çalışmadı.') : 'Çalıştığın kaslar burada renklenecek.', el('div', {}, weekStrip(),
      el('ul', { class: 'days' }, ...days.map(d => { const key = R.iso(d), hit = worked.some(e => e.date === key); return el('li', { class: (hit ? 'hit' : '') + (key === t ? ' is-today' : '') }, d.toLocaleDateString('tr-TR', { weekday: 'short' }), el('i', { 'aria-label': d.getDate() + (hit ? ', antrenman yapıldı' : '') }, String(d.getDate()))); })),
      weekBars(), worked.length ? badgeList() : null,
      el('section', { class: 'block' }, el('h2', {}, 'Antrenmanlar'), sorted.length ? el('ul', { class: 'log' }, ...sorted.map(([e]) => card(e)))
        : el('div', { class: 'empty' }, 'Henüz kayıt yok. Bugünün rutinini bitirince burada görünür.', btn('quiet', 'Bugünün rutinine git', () => go('bugun'))))));
    light(sum);
  }

  // ---- small pictures of exercises, drawn one by one by the 3D viewer
  const stills = {}, queue = []; let draining = false;
  function still(ex, kind) {
    const key = ex.id + (kind || ''), old = stills[key];
    if (old && !old.isConnected) return old;
    const c = el('canvas', { width: kind === 'mood' ? 200 : kind ? 392 : 360, height: kind === 'mood' ? 322 : kind ? 350 : 360, 'aria-hidden': 'true', style: 'background:#3E727D' });
    if (old && old.drawn) { c.getContext('2d').drawImage(old, 0, 0); c.drawn = true; } else if (viewer) queue.push([ex, c]);
    if (!old) stills[key] = c;
    return c;
  }
  function drainSoon() { if (viewer && queue.length && !draining) { draining = true; setTimeout(drain, 60); } }
  function draw(ex, c) {
    const peak = ex.motion.keys.reduce((a, b) => (b.effort > a.effort ? b : a));
    viewer.still(ex, ex.id === 'deadlift' ? 0.2 : peak.t, c, '#3E727D'); c.drawn = true;
  }
  function drain() {
    const job = queue.shift(); draining = !!job; if (!job) return;
    if (job[1].isConnected) { draw(...job); return setTimeout(drain, 16); }
    for (const k in stills) if (stills[k] === job[1]) delete stills[k]; // left the screen before its turn
    drain();
  }

  // ---- stage controls
  function insets() {
    if (state.booting) return viewer.setInsets(24, 210);
    const wide = getComputedStyle(panel).borderTopLeftRadius === '0px', embed = app.classList.contains('embed'), s = app.dataset.screen;
    if (app.classList.contains('bare')) viewer.setInsets(8, 8);
    else if (s === 'detail' || s === 'workout') viewer.setInsets(66, (wide || embed ? 124 : 138) + (state.wrong ? 56 : 0));
    else viewer.setInsets($('head').offsetTop + $('head').offsetHeight + 8, wide || embed ? 30 : 38);
  }
  function setSpeed(v) {
    if (!viewer) return; viewer.setSpeed(v);
    const s = viewer.speed; $('speed').textContent = String(s).replace('.', ',') + 'x'; $('speed').setAttribute('aria-label', 'Hız: ' + (s === 1 ? 'normal' : s < 1 ? 'yavaş' : 'hızlı'));
  }
  function paintStage() { if (viewer) viewer.setBackground(getComputedStyle(app).getPropertyValue('--stage').trim()); }

  function start() {
    if (has(BODIES, params.get('body'))) store.profile.body = params.get('body');
    viewer = new window.HR.Viewer($('canvas'), { bodies, kind: store.profile.body, reducedMotion: reduced });
    window.HareketRehberi.viewer = viewer;
    app.classList.add('ready'); paintStage();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintStage);
    new MutationObserver(paintStage).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    let label = '';
    viewer.on('phase', t => {
      if (!state.ex) return; if (state.wrong) label = '';
      const s = $('scrub'); s.value = Math.round(t * 1000); s.style.setProperty('--p', (t * 100).toFixed(1) + '%');
      const ph = state.ex.phases.filter(p => p.t <= t).pop();
      if (ph && !state.wrong && ph.label !== label) { label = ph.label; $('phase').textContent = label; send('phase', { id: state.ex.id, label }); }
    });
    viewer.on('cycle', onCycle);
    viewer.on('state', on => { app.classList.toggle('paused', !on); $('play').setAttribute('aria-label', on ? 'Duraklat' : 'Oynat'); if (count && count.paint) count.paint(); });
    $('compare').querySelectorAll('button').forEach(b => b.addEventListener('click', () => showForm(state.wrong.ex, state.wrong.i, b.dataset.form === 'wrong')));
    viewer.on('rotate', on => { $('rotate').setAttribute('aria-pressed', on); if (on) markView(null); });
    viewer.on('tap', p => {
      if (state.ex) return viewer.playing ? viewer.pause() : viewer.play();
      if (state.ask && state.ask.list[state.ask.n] === 'pain' && app.dataset.ask === 'pain') {
        const m = viewer.pick(p.x, p.y), spot = viewer.pickSpot(p.x, p.y) || (m === 'lower_back' ? 'bel' : /shoulders/.test(m) ? 'omuz' : Object.keys(R.PLACES).find(k => (R.PLACES[k].muscles || []).includes(m)));
        if (spot) state.ask.toggle(spot); return;
      }
      const id = state.tab === 'hareketler' && store.mode && viewer.pick(p.x, p.y); if (!id) return;
      const region = muscle[id].region; setRegion(state.region === region ? null : region);
      send('muscle', { id, region });
    });
    const markView = name => document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === name));
    document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { viewer.setView(b.dataset.view); markView(b.dataset.view); }));
    $('canvas').addEventListener('pointermove', e => { if (e.buttons) markView(null); });
    $('rotate').addEventListener('click', () => viewer.setAutoRotate(!viewer.autoRotate));
    $('play').addEventListener('click', () => (viewer.playing ? viewer.pause() : viewer.play()));
    $('speed').addEventListener('click', () => setSpeed(viewer.speed === 1 ? 0.5 : viewer.speed === 0.5 ? 0.25 : 1));
    $('scrub').addEventListener('input', e => { viewer.pause(); viewer.seek(e.target.value / 1000); });
  }

  window.addEventListener('resize', () => { placeTabs(); if (viewer) insets(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && app.dataset.screen === 'workout') awake(true); });
  $('back').addEventListener('click', () => {
    const f = store.flow; S.hush();
    if (f && location.hash === '#' + f.kind && f.next !== 'antrenman') { store.flow = null; save(); return go(f.next); } // a single timer or a loose stretch round
    go(app.dataset.screen === 'workout' ? 'bugun' : state.from);
  });
  $('settings').addEventListener('click', openSettings);
  $('sheet').addEventListener('click', e => { if (e.target === $('sheet')) $('sheet').close(); }); // tap outside
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { S.hush(); go(b.dataset.tab); }));
  window.addEventListener('hashchange', route);

  // ---- opening: the figure wakes up from the feet to the head while the first pictures are drawn
  const WAKE = [['calves'], ['quads', 'hamstrings', 'adductors'], ['glutes'], ['abs', 'obliques', 'lower_back'], ['chest', 'lats'], ['shoulders', 'rear_shoulders', 'traps'], ['biceps', 'triceps', 'forearms']];
  function launch() {
    try { start(); } catch (err) {
      console.error(err);
      $('stageMsg').textContent = 'Bu cihaz 3D modeli gösteremiyor. Tarayıcını güncelle; anlatımlar aşağıda.';
    }
    send('ready', { exercises: ALL.map(e => ({ id: e.id, name: e.name, region: e.region, equipment: e.equipment, kind: e.kind || 'hareket' })) });
  }
  function enter() {
    const was = viewer && app.dataset.screen === 'splash' && !reduced ? spotOf() : null; state.booting = false; if (viewer) viewer.spin = 20;
    route(); if (notice) toast(notice); if (!was) return;
    const is = spotOf(), set = (k, v) => app.style.setProperty(k, v); // the figure glides from the opening to its place on the page
    set('--ox', is.x + 'px'); set('--oy', is.y + 'px'); set('--dx', was.x - is.x + 'px'); set('--dy', was.y - is.y + 'px'); set('--ds', was.size / is.size);
    app.classList.add('opening'); setTimeout(() => app.classList.remove('opening'), 800);
  }
  /** Middle of the figure on the canvas in CSS pixels, and how large it is drawn. */
  function spotOf() { const w = $('canvas').clientWidth, h = $('canvas').clientHeight, i = viewer.insets; return { x: w / 2, y: (h + i.top - i.bottom) / 2, size: h / viewer.cam.dist }; }
  function splash() {
    launch(); if (!viewer) return enter();
    const deep = location.hash.slice(1), quick = !!store.workout || (!!deep && !TABS.includes(deep)), pause = reduced ? 40 : quick ? 70 : 190, asks = questions(); let n = 0, rush = false;
    insets(); viewer.spin = 75; viewer.cam.yaw = viewer.goal.yaw = -90; viewer.setAutoRotate(!reduced);
    if (asks.includes('feel')) Object.keys(MOODS).forEach(id => still(moodEx(id), 'mood'));
    if (asks.includes('gear')) Object.values(MODES).forEach(m => still(find(m.cover), 'cover'));
    if (!asks.length && store.plan) store.plan.ids.forEach(id => still(find(id)));
    const all = queue.length, gauge = v => { $('gauge').style.setProperty('--v', v); $('gauge').setAttribute('aria-valuenow', Math.round(v * 100)); };
    app.addEventListener('pointerdown', () => { rush = true; }, { once: true });
    const beat = () => {
      if (n === WAKE.length) return enter();
      while (queue.length > all * (1 - (n + 1) / WAKE.length)) draw(...queue.shift());
      const map = {}; WAKE.slice(0, n + 1).forEach((g, i) => g.forEach(m => { map[m] = i === n ? 1 : 0.42; })); viewer.setMuscles(map); n++;
      gauge(0.3 + 0.7 * n / WAKE.length); if (n === 2 && !quick) $('bootText').textContent = 'Kaslar uyanıyor'; else if (n === WAKE.length) $('bootText').textContent = 'Hazır';
      setTimeout(beat, rush ? 0 : n === WAKE.length ? pause * 2 : pause);
    };
    setTimeout(beat, pause);
  }
  if (app.dataset.screen === 'splash') { // lets the first picture appear; the timer is for a page opened in the background
    let begun = false; const once = () => { if (!begun) { begun = true; splash(); } }; setTimeout(once, 250); requestAnimationFrame(() => setTimeout(once, 0));
  }
  else { launch(); enter(); }
})();
