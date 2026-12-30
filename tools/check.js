/* Run in the browser console of dist/index.html (or evaluate from a test tool).
   Checks every exercise and every "common mistake" pose: hands and feet reach their targets,
   nothing sinks into the floor, joints do not jump, and the data only names known muscles. */
window.HR_CHECK = (() => {
  const D = window.HR_DATA, P = window.HR.pose, V = P.vec, ids = new Set(D.muscles.muscles.map(m => m.id));
  return Object.keys(D.bodies).flatMap(kind => { const b = D.bodies[kind], solve = P.createSolver(b.bones), parts = window.HR.mesh.unpack(b).parts;
  const wrong = D.exercises.exercises.flatMap(ex => (D.mistakes[ex.id] || []).map((m, i) => m && { id: ex.id + ' hata ' + i, muscles: {}, motion: P.spoil(ex.motion, m) }).filter(Boolean));
  Object.keys(D.mistakes).forEach(id => { const ex = D.exercises.exercises.find(e => e.id === id); if (!ex || D.mistakes[id].length > ex.mistakes.length) throw new Error('mistakes.json: ' + id); });
  return D.exercises.exercises.concat(wrong).map(ex => {
    const clip = P.compile(ex.motion), issues = [];
    Object.keys(ex.muscles).forEach(m => { if (!ids.has(m)) issues.push('unknown muscle ' + m); });
    let low = 9, lowAt = '', reach = 0, jump = 0, prev = null, bar = 9;
    for (let f = 0; f <= 60; f++) {
      const s = solve(P.sample(clip, f / 60), clip.flags);
      reach = Math.max(reach, s.reach);
      if (prev) s.pos.forEach((p, i) => { jump = Math.max(jump, V.len(V.sub(p, prev[i]))); });
      prev = s.pos.map(p => p.slice());
      bar = Math.min(bar, (s.grips[0].pos[1] + s.grips[1].pos[1]) / 2);
      if (f % 6) continue;
      for (const { vert: u, count } of parts) for (let i = 0, dv = new DataView(u.buffer); i < count; i += 9) {
        const o = i * 28, r = [dv.getUint16(o, true) / 65535 * 2 - 1, dv.getUint16(o + 2, true) / 65535 * 2 - 0.1, dv.getUint16(o + 4, true) / 65535 * 2 - 1];
        let y = 0;
        for (let k = 0; k < 4; k++) { const w = u[o + 16 + k] / 255; if (!w) continue; const n = u[o + 12 + k]; y += w * (s.pos[n][1] + V.qrot(s.q[n], V.sub(r, b.bones[n].pos))[1]); }
        if (y < low) { low = y; lowAt = b.bones[u[o + 12]].name + ' @' + (f / 60).toFixed(2); }
      }
    }
    return { kind, id: ex.id, reach: +reach.toFixed(4), lowest: +low.toFixed(3), lowAt, maxStep: +jump.toFixed(3), gripLow: +bar.toFixed(3), issues };
  }); });
})();
