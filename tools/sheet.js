/* Contact sheet for visual checks: sheet(['squat', 'squat hata 0', ...], 250). "hata 0" is its first mistake.
   Two exercises per row; each shows the start, the peak, and the peak from 75 degrees further round. */
window.sheet = (ids, cell) => {
  const v = window.HareketRehberi.viewer; v.pause(); v.setAutoRotate(false);
  const o = document.createElement('canvas'); o.width = cell * 6; o.height = cell * Math.ceil(ids.length / 2);
  const g = o.getContext('2d'); g.font = 'bold 16px sans-serif';
  ids.forEach((id, i) => [[0, 0], [1, 0], [1, 75]].forEach(([peakView, turn], j) => {
    const [name, wrong] = id.split(' hata '), ex = JSON.parse(JSON.stringify(window.HR_DATA.exercises.exercises.find(e => e.id === name)));
    if (wrong) ex.motion = window.HR.pose.spoil(ex.motion, window.HR_DATA.mistakes[name][wrong]);
    const peak = ex.motion.keys.reduce((a, b) => (b.effort > a.effort ? b : a)).t;
    ex.motion.camera.yaw += turn;
    const t = document.createElement('canvas'); t.width = t.height = cell; v.still(ex, peakView ? peak : 0, t, '#2F626D');
    const x = ((i % 2) * 3 + j) * cell, y = Math.floor(i / 2) * cell; g.drawImage(t, x, y);
    if (!j) { g.fillStyle = '#fff'; g.fillText(id, x + 6, y + 18); }
  }));
  o.id = 'sheet'; o.style.cssText = 'position:fixed;left:0;top:0;z-index:99';
  const old = document.getElementById('sheet'); if (old) old.remove(); document.body.append(o);
};
