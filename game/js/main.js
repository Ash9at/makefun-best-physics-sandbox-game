// Spanwright main: boot, fixed-step loop, mode switching, debug API for staging.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;
  var canvas, ctx, world = null;
  var last = 0, acc = 0;
  var STEP = 1 / 60;
  var creakCooldown = 0;

  function boot() {
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    S.buildToolbar();
    S.bindInput(canvas, function () { return world; }, setMode);
    setMode('bridge');
    requestAnimationFrame(loop);
  }

  function setMode(mode, freshWorld) {
    world = freshWorld || S.newWorld(mode);
    S.hideBanner();
    S.showTitle(false);
    S.updateHud(world);
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    if (!world) return;
    if (!last) last = ts;
    var dt = Math.min(0.1, (ts - last) / 1000);
    last = ts;
    if (world.running) {
      acc += dt;
      var n = 0;
      while (acc >= STEP && n < 5) {
        stepOnce(STEP);
        acc -= STEP;
        n++;
      }
      if (n === 5) acc = 0;
    }
    S.render(ctx, world, { ghost: S.ui.ghost, showStress: S.ui.showStress });
    // Keep the HUD honest when parts appear/vanish without a UI event
    // (demo builders, breaks): refresh only when the numbers change.
    var key = S.partsSpent(world) + '/' + world.constraints.length + '/' + (world.result ? world.result.text : '');
    if (key !== loop.hudKey) { loop.hudKey = key; S.updateHud(world); }
    if (world.result) S.showBanner(world.result);
  }

  function stepOnce(dt) {
    world.events.length = 0;
    S.stepPhysics(world, dt);
    world.time += dt;
    // Debris + sound for break events.
    for (var i = 0; i < world.events.length; i++) {
      var e = world.events[i];
      if (e.type === 'break') {
        S.Audio.snap();
        for (var j = 0; j < 8; j++) {
          world.debris.push({
            x: e.x, y: e.y,
            vx: (world.rng() - 0.5) * 260, vy: -world.rng() * 200,
            life: 1, color: '#8a5a2b'
          });
        }
      }
    }
    S.pruneBroken(world);
    // Debris motion.
    for (var d = world.debris.length - 1; d >= 0; d--) {
      var db = world.debris[d];
      db.x += db.vx * dt; db.y += db.vy * dt; db.vy += 900 * dt; db.life -= dt * 1.4;
      if (db.life <= 0 || db.y > 720) world.debris.splice(d, 1);
    }
    // Creak when any beam is close to snapping.
    var worst = 0;
    for (var k = 0; k < world.constraints.length; k++) {
      var c = world.constraints[k];
      if (c.type === 'beam') worst = Math.max(worst, c.strain / c.breakStrain);
    }
    if (worst > 0.75 && Date.now() - creakCooldown > 500) {
      creakCooldown = Date.now();
      S.Audio.creak();
    }
    S.checkGoals(world, dt);
  }

  // ---- Debug / staging API (used by headless screenshot + verification scripts) ----
  S.state = function () {
    if (!world) return { error: 'no world' };
    var broken = world.dead.length, maxStrain = 0;
    for (var i = 0; i < world.constraints.length; i++) {
      var c = world.constraints[i];
      if (c.broken) broken++;
      if (c.type === 'beam' && c.breakStrain > 0) maxStrain = Math.max(maxStrain, c.strain / c.breakStrain);
    }
    return {
      mode: world.mode, running: world.running, time: +world.time.toFixed(2),
      particles: world.particles.length, constraints: world.constraints.length,
      broken: broken, debris: world.debris.length, maxStrain: +maxStrain.toFixed(2),
      spent: S.partsSpent(world), budget: world.budget,
      result: world.result,
      truckX: world.truck ? Math.round((world.truck.w1.x + world.truck.w2.x) / 2) : null,
      truckY: world.truck ? Math.round((world.truck.w1.y + world.truck.w2.y) / 2) : null
    };
  };
  S.setMode = function (mode) { setMode(mode); return S.state(); };
  S.run = function () { if (world) { world.running = true; if (world.truck) world.truck.driving = true; } return S.state(); };
  S.pause = function () { if (world) world.running = false; return S.state(); };
  S.stepN = function (n) {
    for (var i = 0; i < n; i++) stepOnce(STEP);
    return S.state();
  };
  S.demoBridge = function () {
    setMode('bridge');
    S.buildDemoBridge(world);
    return S.state();
  };
  S.demoLeanBridge = function () {
    setMode('bridge');
    S.buildDemoLeanBridge(world);
    return S.state();
  };
  S.demoWeakBridge = function () {
    setMode('bridge');
    S.buildWeakBridge(world);
    if (world.truck) world.truck.driving = true;
    world.running = true;
    return S.state();
  };
  S.demoTower = function () {
    setMode('tower');
    S.buildDemoTower(world);
    return S.state();
  };
  S.demoMachine = function () {
    setMode('free');
    S.buildDemoMachine(world);
    world.running = true;
    return S.state();
  };
  S.debugAddWeight = function (x, y) {
    if (!world) return S.state();
    S.addWeight(world, x, y);
    return S.state();
  };
  S.debugTruck = function () {
    if (!world || !world.truck) return null;
    var t = world.truck;
    // Nearest beam segment to the front wheel, for lip-stall diagnosis.
    var best = null, bd = 1e9;
    for (var i = 0; i < world.constraints.length; i++) {
      var c = world.constraints[i];
      if (c.type !== 'beam') continue;
      var dx = c.b.x - c.a.x, dy = c.b.y - c.a.y;
      var len2 = dx * dx + dy * dy;
      var tt = len2 ? ((t.w2.x - c.a.x) * dx + (t.w2.y - c.a.y) * dy) / len2 : 0;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      var cx = c.a.x + dx * tt, cy = c.a.y + dy * tt;
      var d = Math.hypot(t.w2.x - cx, t.w2.y - cy);
      if (d < bd) { bd = d; best = { id: c.id, truck: !!c.truck, d: +d.toFixed(2) }; }
    }
    return {
      w1: { x: +t.w1.x.toFixed(1), y: +t.w1.y.toFixed(1), touched: t.w1.touched },
      w2: { x: +t.w2.x.toFixed(1), y: +t.w2.y.toFixed(1), touched: t.w2.touched },
      b1: { x: +t.b1.x.toFixed(1), y: +t.b1.y.toFixed(1) },
      b2: { x: +t.b2.x.toFixed(1), y: +t.b2.y.toFixed(1) },
      nearestBeamToW2: best
    };
  };
  S.hideTitle = function () { S.showTitle(false); };
  S.errors = [];

  window.addEventListener('error', function (ev) { S.errors.push(String(ev.message)); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
