/* Short tones and spoken guidance, made by the device itself: no audio files, no network.
   Browsers only allow sound after a tap, so the buttons that start something call unlock(). */
(function (root) {
  'use strict';
  const S = { tones: true, voice: true };
  const speech = root.speechSynthesis && root.SpeechSynthesisUtterance ? root.speechSynthesis : null;
  let audio = null, voices = [];

  // Voices load late in some browsers. One that is stored on the device comes first.
  function load() { try { voices = speech.getVoices().filter(v => /^tr/i.test(v.lang)).sort((a, b) => b.localService - a.localService); } catch (_) { voices = []; } }
  if (speech) { load(); if (speech.addEventListener) speech.addEventListener('voiceschanged', load); }

  S.unlock = () => {
    if (!S.tones) return;
    try { audio = audio || new (root.AudioContext || root.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (_) { audio = null; }
  };
  S.tone = (freq, at, len) => {
    if (!audio || audio.state !== 'running' || !S.tones) return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = 'sine'; o.frequency.value = freq; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.start(t); o.stop(t + len + 0.02);
  };
  S.chime = () => { S.tone(660, 0, 0.16); S.tone(880, 0.16, 0.34); };
  S.canSpeak = () => voices.length > 0;
  /** Speaks at once, dropping whatever was being said. Returns false when it cannot, so the caller can use a tone. */
  S.say = text => {
    if (!S.voice || !voices.length) return false;
    try { const u = new root.SpeechSynthesisUtterance(text); u.voice = voices[0]; u.lang = voices[0].lang; u.rate = 1.05; speech.cancel(); speech.speak(u); return true; } catch (_) { return false; }
  };
  S.hush = () => { try { if (speech) speech.cancel(); } catch (_) { /* nothing was playing */ } };

  root.HR = root.HR || {};
  root.HR.sound = S;
})(window);
