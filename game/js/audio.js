// Spanwright audio: tiny WebAudio synth — clicks, creaks, snaps, thuds, fanfares.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;
  var ctx = null, master = null, enabled = true, creakAt = 0;

  function ac() {
    if (typeof AudioContext === 'undefined' && typeof webkitAudioContext === 'undefined') return null;
    try {
      if (!ctx) {
        var AC = typeof AudioContext !== 'undefined' ? AudioContext : webkitAudioContext;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.25;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!enabled) return;
    var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.5, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(c.currentTime + dur);
  }

  function noise(dur, vol, low) {
    if (!enabled) return;
    var c = ac(); if (!c) return;
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource();
    src.buffer = buf;
    var f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = low || 1200;
    var g = c.createGain(); g.gain.value = vol || 0.6;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  }

  S.Audio = {
    setEnabled: function (v) { enabled = v; },
    enabled: function () { return enabled; },
    click: function () { tone(660, 0.06, 'triangle', 0.35); },
    place: function () { tone(440, 0.08, 'square', 0.2, 330); },
    snap: function () { noise(0.16, 0.8, 900); tone(180, 0.12, 'sawtooth', 0.25, 60); },
    thud: function () { tone(90, 0.18, 'sine', 0.7, 45); noise(0.1, 0.3, 400); },
    creak: function () {
      var now = Date.now();
      if (now - creakAt < 450) return;
      creakAt = now;
      tone(140 + Math.random() * 80, 0.22, 'sawtooth', 0.08, 90);
    },
    success: function () {
      var notes = [523, 659, 784, 1047];
      for (var i = 0; i < notes.length; i++) {
        (function (f, d) { setTimeout(function () { tone(f, 0.22, 'triangle', 0.45); }, d); })(notes[i], i * 110);
      }
    }
  };
})();
