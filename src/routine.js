/* Decides what to train today from what was trained on the days before, how much of it
   suits the person's goal and level, and what the saved sets say about progress.
   Pure functions: no screen, no storage. A log entry is
   { date: 'YYYY-MM-DD', group: 'bacak', mode: 'aletli', ex: ['squat', ...],
     sets: { squat: [[12, 0], [10, 0]] },         // [repetitions or seconds, kg]
     title: 'Salı rutini' }                       // only for a person's own routines
   "sore" is a list of places to spare, see PLACES; "feel" is how the person feels today, see FEELS. */
(function (root) {
  'use strict';

  const GROUPS = {
    itis: { name: 'Göğüs ve arka kol', view: 'front', muscles: { chest: 1, triceps: 0.9, shoulders: 0.35 } },
    cekis: { name: 'Sırt ve pazu', bare: 'Sırt ve bel', view: 'back', muscles: { lats: 1, traps: 0.8, rear_shoulders: 0.6, lower_back: 0.7, biceps: 0.9 } },
    bacak: { name: 'Bacak ve kalça', view: 'front', muscles: { quads: 1, glutes: 1, hamstrings: 0.9, adductors: 0.5, calves: 0.5 } },
    omuzkarin: { name: 'Omuz ve karın', view: 'front', muscles: { shoulders: 1, abs: 1, obliques: 0.8 } },
    tumvucut: { name: 'Tüm vücut', view: 'front', muscles: { chest: 0.8, lats: 0.8, lower_back: 0.6, quads: 0.9, glutes: 0.8, shoulders: 0.8, abs: 0.8 } },
    hafif: { name: 'Hafif gün', view: 'back', fixed: ['bird-dog', 'glute-bridge', 'superman', 'side-plank'], muscles: { lower_back: 0.5, glutes: 0.5, abs: 0.4, obliques: 0.4 } }
  };
  const SPLIT = ['bacak', 'itis', 'cekis', 'omuzkarin'];
  const REST = 'dinlenme', FREE = 'serbest';
  // reps: multiplies the dose in exercises.json; rest: seconds between sets.
  const GOALS = {
    form: { name: 'Formda kal', text: 'Dengeli tekrar, orta dinlenme', reps: 1, sets: 0, rest: 45 },
    kas: { name: 'Kas yap', text: 'Daha çok set, uzun dinlenme', reps: 0.85, sets: 1, rest: 75 },
    kondisyon: { name: 'Kondisyon', text: 'Çok tekrar, kısa dinlenme', reps: 1.3, sets: 0, rest: 30 }
  };
  // count: exercises per day.
  const LEVELS = {
    yeni: { name: 'Başlangıç', text: 'Spora yeni başlıyorum ya da uzun ara verdim', reps: 0.8, sets: -1, rest: 15, count: 4 },
    orta: { name: 'Orta', text: 'Birkaç aydır düzenli çalışıyorum', reps: 1, sets: 0, rest: 0, count: 5 },
    ileri: { name: 'İleri', text: 'Uzun süredir çalışıyorum', reps: 1.2, sets: 1, rest: 0, count: 6 }
  };
  // How the person feels today. count: exercises more or fewer; stretch: extra stretches; calm: nothing hard or fast; keen: likes fast ones.
  const FEELS = {
    enerjik: { name: 'Enerjik', now: 'Bugün enerjiksin', reply: 'Güzel. Rutinini biraz zorlaştıracağım.', count: 1, sets: 1, reps: 1, rest: 0, keen: true },
    iyi: { name: 'İyi', now: 'Bugün iyisin', reply: 'Her zamanki temponla devam ederiz.', count: 0, sets: 0, reps: 1, rest: 0 },
    stresli: { name: 'Stresli', now: 'Stresli bir gün', reply: 'Dinlenmeleri uzatacağım, sonuna da daha çok esneme koyacağım.', count: 0, sets: 0, reps: 1, rest: 15, stretch: 2 },
    yorgun: { name: 'Yorgun', now: 'Bugün yorgunsun', state: 'yorgunsun', reply: 'Hareketleri azaltıp dinlenmeleri uzatacağım.', count: -1, sets: -1, reps: 0.9, rest: 15, calm: true },
    hasta: { name: 'Hasta', now: 'Bugün hastasın', state: 'hastasın', reply: 'Bugün antrenman yazmayacağım, dinlenmen daha iyi.', count: -1, sets: -1, reps: 0.8, rest: 30, calm: true }
  };
  // Where it can hurt, from head to foot. The data marks what strains a joint; a place with "muscles" rules out what works them hard.
  const PLACES = {
    boyun: { name: 'Boyun', your: 'Boynunu', view: 'back' },
    omuz: { name: 'Omuz', your: 'Omzunu', view: 'front' },
    gogus: { name: 'Göğüs', your: 'Göğsünü', view: 'front', muscles: ['chest'] },
    sirt: { name: 'Sırt', your: 'Sırtını', view: 'back', muscles: ['lats', 'traps'] },
    kol: { name: 'Kol', your: 'Kolunu', view: 'front', muscles: ['biceps', 'triceps', 'forearms'] },
    bilek: { name: 'El bileği', your: 'El bileğini', view: 'front' },
    bel: { name: 'Bel', your: 'Belini', view: 'back' },
    karin: { name: 'Karın', your: 'Karnını', view: 'front', muscles: ['abs', 'obliques'] },
    kalca: { name: 'Kalça', your: 'Kalçanı', view: 'back', muscles: ['glutes'] },
    bacak: { name: 'Bacak', your: 'Bacağını', view: 'front', muscles: ['quads', 'hamstrings', 'adductors', 'calves'] },
    diz: { name: 'Diz', your: 'Dizini', view: 'front' },
    ayak: { name: 'Ayak bileği', your: 'Ayak bileğini', view: 'front' }
  };
  // Share of the load still felt 0, 1, 2 and 3 days later.
  const FADE = [1, 0.7, 0.3, 0.1];

  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const num = s => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; };
  const daysAgo = (date, today) => Math.round(num(today) - num(date));
  const lower = s => s.toLocaleLowerCase('tr');
  const groupName = (id, mode) => (mode === 'aletsiz' && GROUPS[id].bare) || GROUPS[id].name;
  /** Does the exercise spare every sore place? Warm-ups and stretches are gentle on muscles, so only joints count there. */
  const safe = (ex, sore) => !(sore || []).some(p => (ex.strains || []).includes(p) || (!ex.kind && ((PLACES[p] || {}).muscles || []).some(m => ex.muscles[m] >= 0.5)));

  /** Load per muscle (0..1) of one log entry. */
  function entryLoad(entry, exercises) {
    const out = {}, list = (entry.ex || []).map(id => exercises.find(e => e.id === id)).filter(Boolean);
    if (list.length) list.forEach(e => { for (const m in e.muscles) out[m] = Math.min(1, Math.max(out[m] || 0, e.muscles[m]) + (out[m] ? 0.1 : 0)); });
    else if (GROUPS[entry.group]) Object.assign(out, GROUPS[entry.group].muscles);
    return out;
  }
  function fatigue(log, today, exercises) {
    const out = {};
    log.forEach(e => {
      const f = FADE[daysAgo(e.date, today)]; if (!f) return;
      const l = entryLoad(e, exercises); for (const m in l) out[m] = Math.max(out[m] || 0, l[m] * f);
    });
    return out;
  }
  const fit = (load, group) => { let a = 0, b = 0; for (const m in group.muscles) { a += group.muscles[m] * (load[m] || 0); b += group.muscles[m]; } return a / b; };

  /** Name of what an entry trained, also for exercises logged one by one. plain: ignore the person's own title. */
  function label(entry, exercises, plain) {
    if (entry.group === REST) return 'Dinlenme';
    if (entry.title && !plain) return entry.title;
    if (GROUPS[entry.group]) return groupName(entry.group, entry.mode);
    const l = entryLoad(entry, exercises);
    return GROUPS[SPLIT.slice().sort((a, b) => fit(l, GROUPS[b]) - fit(l, GROUPS[a]))[0]].name;
  }

  /** Are there still two exercises for this group once the sore joints are spared? */
  const able = (id, mode, exercises, sore) => exercises.filter(e => !e.kind && (e.equipment === 'none') === (mode === 'aletsiz') && safe(e, sore) &&
    Object.keys(e.muscles).some(m => e.muscles[m] * (GROUPS[id].muscles[m] || 0) >= 0.6)).length >= 2;

  /** Picks the group for today and says why. */
  function suggest(log, today, mode, exercises, sore, feel) {
    const worked = log.filter(e => e.group !== REST && daysAgo(e.date, today) > 0).sort((a, b) => (a.date < b.date ? 1 : -1));
    const on = d => worked.filter(e => daysAgo(e.date, today) === d);
    const hard = d => on(d).some(e => e.group !== 'hafif'); // a light day already counts as recovery
    let streak = 0; while (hard(streak + 1)) streak++;
    const names = list => [...new Set(list.map(e => lower(label(e, exercises, true))))].join(', ');

    if (!worked.length) {
      const rested = log.some(e => e.group === REST);
      return { group: 'tumvucut', reason: rested ? 'Dün dinlendin, tüm vücutla güzel bir başlangıç yap.' : 'Tüm vücudu tanıtan dengeli bir başlangıç.' };
    }
    if (streak >= 3) return { group: 'hafif', reason: streak + ' gün üst üste çalıştın. Bugün hafif geç ya da dinlen.' };
    if (streak === 2 && FEELS[feel] && FEELS[feel].calm) return { group: 'hafif', reason: 'İki gün üst üste çalıştın, bugün de ' + FEELS[feel].state + '. Hafif geçelim.' };

    const tired = fatigue(log.filter(e => daysAgo(e.date, today) > 0), today, exercises);
    const since = id => { const e = worked.find(w => (SPLIT.includes(w.group) ? w.group === id : fit(entryLoad(w, exercises), GROUPS[id]) >= 0.55)); return e ? Math.min(8, daysAgo(e.date, today)) : 8; };
    const score = id => since(id) / 5 - 2 * fit(tired, GROUPS[id]) - SPLIT.indexOf(id) * 0.001;
    const group = SPLIT.filter(id => !sore || !sore.length || able(id, mode, exercises, sore)).sort((a, b) => score(b) - score(a))[0];
    if (!group) return { group: 'hafif', reason: 'Hassas yerlerini korumak için bugün hafif geçelim.' };
    const last = daysAgo(worked[0].date, today), gap = since(group);
    let reason;
    if (last === 1 && !hard(1)) reason = 'Dün hafif geçtin, yeni bir bölgeye hazırsın.';
    else if (last === 1) reason = 'Dün ' + names(on(1)) + ' çalıştın, o kaslar dinlensin.';
    else reason = 'Son antrenmanın ' + last + ' gün önceydi, kasların dinlendi.';
    if (last === 1 && gap >= 3 && gap < 8) reason += ' Bu bölge ' + gap + ' gündür boş.';
    return { group, reason };
  }

  /** The core exercise whose muscles are the most rested; when sore joints leave none, any other safe one. */
  function filler(mode, tired, exercises, skip, sore) {
    const cost = e => Object.keys(e.muscles).reduce((s, m) => s + e.muscles[m] * (tired[m] || 0), 0);
    const open = exercises.filter(e => !e.kind && !skip.includes(e.id) && safe(e, sore) && (mode === 'aletli' || e.equipment === 'none')).sort((a, b) => cost(a) - cost(b)), core = open.filter(e => e.region === 'karin');
    const list = core.length || !(sore || []).length ? core : open;
    return list.length ? list[0].id : undefined;
  }

  /** Chooses exercises for a group. opts: { count, skip: ids that must not come back, level, favs: ids to prefer, sore, feel }. */
  function pick(groupId, mode, log, today, exercises, opts) {
    const { count: wanted, skip = [], level = 'orta', favs = [], sore = [], feel } = opts || {}, mood = FEELS[feel] || FEELS.iyi;
    const group = GROUPS[groupId], count = wanted || (group.fixed ? 4 : LEVELS[level].count + mood.count), open = mood.calm ? exercises.filter(e => !e.pulse && e.level !== 'İleri') : exercises;
    if (group.fixed && !skip.length) { const f = group.fixed.filter(id => safe(exercises.find(e => e.id === id), sore)); if (f.length > 2) return f; }
    const tired = fatigue(log.filter(e => daysAgo(e.date, today) > 0), today, exercises);
    const recent = new Set(); log.forEach(e => { const d = daysAgo(e.date, today); if (d > 0 && d <= 5) (e.ex || []).forEach(id => recent.add(id)); });
    const pool = open.filter(e => !e.kind && safe(e, sore) && (e.equipment === 'none') === (mode === 'aletsiz' || !!group.fixed) && !skip.includes(e.id) && !(level === 'yeni' && e.level === 'İleri'));
    const taste = e => (favs.includes(e.id) ? 0.1 : 0) - (level === 'yeni' ? (e.level === 'Orta' ? 0.1 : 0) : level === 'ileri' ? (e.level === 'Başlangıç' ? 0.08 : 0) : e.level === 'İleri' ? 0.15 : 0);
    const covered = {}, out = [], main = e => Object.keys(e.muscles).reduce((a, b) => (e.muscles[b] > e.muscles[a] ? b : a));
    while (out.length < count) {
      let best = null, top = out.length < 4 ? 0.16 : 0.09;
      pool.forEach(e => {
        if (out.includes(e)) return;
        let s = 0, all = 0;
        for (const m in e.muscles) {
          const l = e.muscles[m]; all += l;
          s += (group.muscles[m] || 0) * l / (1 + 2 * (covered[m] || 0));
          if (!group.muscles[m]) s -= 0.45 * l * (tired[m] || 0);
        }
        s /= 0.6 + all * 0.4; if (mood.keen && e.pulse && s > 0.12) s += 0.12;
        s += taste(e) - (recent.has(e.id) ? 0.12 : 0);
        if (groupId === 'tumvucut' && out.some(o => main(o) === main(e))) s *= 0.6; // vary the main muscle
        if (s > top) { top = s; best = e; }
      });
      if (!best) break;
      out.push(best); for (const m in best.muscles) covered[m] = (covered[m] || 0) + best.muscles[m];
    }
    // A group with few exercises is rounded up with core work.
    while (count > 1 && out.length < count) { const id = filler(mode, tired, open, out.map(e => e.id), sore); if (!id) break; out.push(exercises.find(e => e.id === id)); }
    // Big movements first, core last.
    const core = e => (e.region === 'karin' ? 1 : 0), size = e => Object.values(e.muscles).reduce((a, b) => a + b, 0);
    return out.sort((a, b) => core(a) - core(b) || size(b) - size(a)).map(e => e.id);
  }

  /** The exercise closest to this one, for swaps inside a person's own routine. */
  function similar(ex, exercises, skip, sore) {
    const dot = (a, b) => Object.keys(a).reduce((s, m) => s + a[m] * (b[m] || 0), 0);
    const near = e => dot(e.muscles, ex.muscles) / Math.sqrt(dot(e.muscles, e.muscles));
    const list = exercises.filter(e => !e.kind && !skip.includes(e.id) && safe(e, sore) && (e.equipment === 'none') === (ex.equipment === 'none')).sort((a, b) => near(b) - near(a));
    return list.length ? list[0].id : undefined;
  }
  /** Warm-ups ('isinma') or stretches ('esneme') for the muscles in "load". Floor work comes last. */
  function prep(kind, load, exercises, sore, count) {
    const pool = exercises.filter(e => e.kind === kind && safe(e, sore)), covered = {}, out = [];
    const add = e => { out.push(e); for (const m in e.muscles) covered[m] = (covered[m] || 0) + e.muscles[m]; };
    const start = kind === 'isinma' && pool.find(e => e.id === 'march'); if (start) add(start);
    while (out.length < (count || 4)) {
      let best = null, top = 0;
      pool.forEach(e => {
        if (out.includes(e)) return;
        let s = 0, all = 0; for (const m in e.muscles) { all += e.muscles[m]; s += (0.05 + (load[m] || 0)) * e.muscles[m] / (1 + 2 * (covered[m] || 0)); }
        s /= 0.6 + all * 0.4; if (s > top) { top = s; best = e; }
      });
      if (!best) break; add(best);
    }
    const floor = e => ((e.motion.props || []).includes('mat') ? 1 : 0);
    return out.sort((a, b) => floor(a) - floor(b)).map(e => e.id);
  }

  /** Sets, repetitions (or seconds) and rest for one exercise. profile: { goal, level, feel }; light: the easy day. */
  function dose(ex, profile, light) {
    const b = ex.dose, g = GOALS[(profile || {}).goal] || GOALS.form, l = LEVELS[(profile || {}).level] || LEVELS.orta, f = FEELS[(profile || {}).feel] || FEELS.iyi;
    if (light) return Object.assign({}, b, { sets: 2, rest: 45 });
    const out = { sets: Math.max(2, Math.min(5, b.sets + g.sets + l.sets + f.sets)), rest: g.rest + l.rest + f.rest };
    if (b.seconds) out.seconds = Math.max(15, Math.min(90, Math.round(b.seconds * Math.max(1, g.reps) * l.reps * f.reps / 5) * 5));
    else { const k = g.reps * l.reps * f.reps, r = b.reps * k; out.reps = k === 1 ? b.reps : Math.max(4, Math.min(25, r >= 11 ? Math.round(r / 2) * 2 : Math.round(r))); }
    if (b.side) out.side = true;
    return out;
  }
  function doseText(d) { return (d.reps ? d.reps + ' tekrar' : d.seconds + ' saniye') + (d.side ? ', her taraf' : ''); }
  function minutes(ids, exercises, profile, light) {
    const t = ids.reduce((sum, id) => { const d = dose(exercises.find(e => e.id === id), profile, light); return sum + d.sets * ((d.seconds || d.reps * 3.5) * (d.side ? 2 : 1) + d.rest); }, 0);
    return Math.max(5, Math.round(t / 60 / 5) * 5);
  }

  // ---- progress, read from the saved sets
  const STEP = { dumbbell: 1, barbell: 2.5, kettlebell: 4 };
  const weighted = ex => !!STEP[ex.equipment];
  const kgText = kg => String(Math.round(kg * 100) / 100).replace('.', ',') + '\u00a0kg';
  /** Every saved session of one exercise, oldest first; "top" is its best set. */
  function sessions(log, id) {
    return log.filter(e => e.sets && e.sets[id] && e.sets[id].length)
      .map((e, i) => ({ date: e.date, i, sets: e.sets[id], top: e.sets[id].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] > a[0]) ? b : a)) }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
  }
  /** "3 × 12 tekrar, 10 kg" */
  function setsText(ex, sets) {
    const v = sets.map(s => s[0]), kg = sets.map(s => s[1]), max = Math.max(...kg), same = a => a.every(x => x === a[0]);
    return (same(v) ? (v.length > 1 ? v.length + ' × ' : '') + v[0] : v.join(', ')) + (ex.dose.seconds ? ' saniye' : ' tekrar') + (max ? (same(kg) ? ', ' : ', en çok ') + kgText(max) : '');
  }
  /** What to try today, given the last session of this exercise. */
  function advise(ex, last, d) {
    if (!last) return '';
    const goal = d.seconds || d.reps, all = last.sets.length >= d.sets && last.sets.every(s => s[0] >= goal), kg = last.sets[last.sets.length - 1][1];
    if (!all) return '';
    if (kg && weighted(ex)) return 'Hepsini tamamladın, bugün ' + kgText(kg + STEP[ex.equipment]) + ' dene.';
    return ex.dose.seconds ? 'Hepsini tamamladın, 5 saniye uzatmayı dene.' : weighted(ex) ? '' : 'Hepsini tamamladın, birer tekrar fazla dene.';
  }
  /** Total kilograms moved in an entry. */
  function volume(entry, exercises) {
    let sum = 0;
    for (const id in entry.sets || {}) {
      const ex = exercises.find(e => e.id === id); if (!ex || ex.dose.seconds) continue;
      const times = ((ex.motion.props || []).includes('dumbbells') ? 2 : 1) * (ex.dose.side ? 2 : 1);
      entry.sets[id].forEach(s => { sum += s[0] * s[1] * times; });
    }
    return Math.round(sum);
  }
  /** Exercises of the entry that beat everything saved before it: [{ id, set }]. */
  function records(entry, before) {
    return Object.keys(entry.sets || {}).map(id => {
      const old = sessions(before, id), set = sessions([entry], id)[0]; if (!old.length || !set) return null;
      const best = old.map(s => s.top).reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] > a[0]) ? b : a)), t = set.top;
      return t[1] > best[1] || (t[1] === best[1] && t[0] > best[0]) ? { id, set: t } : null;
    }).filter(Boolean);
  }
  /** Training days per week (Monday to Sunday), oldest first; the last one is this week. */
  function weeks(log, today, n) {
    const monday = d => d - (d + 3) % 7, now = monday(num(today)), out = Array(n).fill(0);
    new Set(log.filter(e => e.group !== REST).map(e => e.date)).forEach(d => { const k = n - 1 - (now - monday(num(d))) / 7; if (k >= 0 && k < n) out[k]++; });
    return out;
  }
  /** Weeks in a row that reached the target. This week only counts once it is reached. */
  function weekStreak(log, today, target) {
    const w = weeks(log, today, 104).reverse(); let i = w[0] >= target ? 0 : 1, s = 0;
    while (w[i++] >= target) s++;
    return s;
  }

  /** Milestones: [{ id, name, v: reached so far, goal }]. Once reached they stay, because they look at all of the log. */
  function badges(log, today, target, exercises) {
    const worked = log.filter(e => e.group !== REST), n = worked.length, kg = worked.reduce((s, e) => s + volume(e, exercises), 0);
    let run = 0, best = 0; weeks(log, today, 104).forEach(d => { run = d >= target ? run + 1 : 0; best = Math.max(best, run); });
    const areas = SPLIT.filter(id => worked.some(e => e.group === id || fit(entryLoad(e, exercises), GROUPS[id]) >= 0.6)).length;
    return [['ilk', 'İlk antrenman', n, 1], ['on', '10 antrenman', n, 10], ['elli', '50 antrenman', n, 50], ['bolge', 'Dört bölge', areas, 4],
      ['seri3', '3 hafta hedef', best, 3], ['seri8', '8 hafta hedef', best, 8], ['ton', '1 ton', kg, 1000], ['ton10', '10 ton', kg, 10000]].map(b => ({ id: b[0], name: b[1], v: Math.min(b[2], b[3]), goal: b[3] }));
  }

  function cleanSets(sets, ids) {
    const out = {}; if (!sets || typeof sets !== 'object') return out;
    ids.forEach(id => {
      const l = (Array.isArray(sets[id]) ? sets[id] : []).filter(s => Array.isArray(s) && s[0] > 0 && s[0] < 3600 && s[1] >= 0 && s[1] < 1000).slice(0, 12).map(s => [+s[0], +s[1]]);
      if (l.length) out[id] = l;
    });
    return out;
  }
  /** Keeps only well-formed entries, for data read from storage or a host app. */
  function cleanLog(list, exercises) {
    if (!Array.isArray(list)) return [];
    return list.filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && (GROUPS[e.group] || e.group === REST || e.group === FREE))
      .map(e => { const ex = (Array.isArray(e.ex) ? e.ex : []).filter(id => exercises.some(x => x.id === id)); const out = { date: e.date, group: e.group, mode: e.mode === 'aletli' ? 'aletli' : 'aletsiz', ex, sets: cleanSets(e.sets, ex) }; if (typeof e.title === 'string' && e.title) out.title = e.title.slice(0, 40); return out; });
  }

  root.HR = root.HR || {};
  root.HR.routine = { GROUPS, SPLIT, REST, FREE, GOALS, LEVELS, FEELS, PLACES, STEP, iso, daysAgo, lower, groupName, safe, fit, entryLoad, label, suggest, pick, filler, similar, prep, dose, doseText, minutes, weighted, kgText, sessions, setsText, advise, volume, records, weeks, weekStreak, badges, cleanLog };
})(typeof window !== 'undefined' ? window : this);
