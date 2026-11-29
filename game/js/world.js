// Spanwright world: modes, terrain, the mail truck, goals and demo builders.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;

  S.MODES = {
    bridge: {
      name: 'Bridge the Gap',
      budget: 26,
      goalText: 'Drive the truck across the gorge',
      intro: 'Build a bridge. Then press Run and drive the truck across.'
    },
    tower: {
      name: 'Tower to the Sky',
      budget: 30,
      goalText: 'Reach the red flag line and hold 2 s',
      intro: 'Build a tower to the flag line. It must stand still for 2 seconds.'
    },
    free: {
      name: 'Free Play',
      budget: 999,
      goalText: 'No goal — build and break things',
      intro: 'No budget, no goal. Build wild machines and break them.'
    }
  };

  S.newWorld = function (mode) {
    var w = {
      mode: mode,
      particles: [], constraints: [], segments: [], thrusters: [],
      dead: [], debris: [], events: [],
      nextId: 1, running: false, time: 0,
      budget: S.MODES[mode].budget,
      result: null, // {win, text, detail}
      holdTimer: 0,
      truck: null,
      rng: S.makeRng(20261129)
    };
    if (mode === 'bridge') {
      // Two cliffs with a gorge between them.
      w.segments.push(S.newSegment(-40, 640, 470, 640));
      w.segments.push(S.newSegment(810, 640, 1320, 640));
      w.segments.push(S.newSegment(-40, 640, -40, 760));
      w.segments.push(S.newSegment(1320, 640, 1320, 760));
      // NOTE: no vertical segments at the cliff edges (x=470 / x=810) — a wheel
      // rolling at ground level would hit the wall face and stall at the lip.
      w.gap = { x1: 470, x2: 810, y: 640 };
      w.truck = S.spawnTruck(w, 130, 640);
    } else {
      // Flat ground.
      w.segments.push(S.newSegment(-40, 640, 1320, 640));
      w.segments.push(S.newSegment(-40, 640, -40, 760));
      w.segments.push(S.newSegment(1320, 640, 1320, 760));
      if (mode === 'tower') w.flagY = 170;
    }
    w.gravity = 1400;
    w.applyForces = function (dt) { S.applyForces(w, dt); };
    return w;
  };

  // The mail truck: two wheels + a body beam, driven right while running.
  S.spawnTruck = function (w, x, groundY) {
    var r = 17;
    var w1 = S.newParticle(x, groundY - r, { kind: 'wheel', radius: r, mass: 2.5 });
    var w2 = S.newParticle(x + 74, groundY - r, { kind: 'wheel', radius: r, mass: 2.5 });
    var b1 = S.newParticle(x + 6, groundY - r - 26, { kind: 'joint', mass: 1 });
    var b2 = S.newParticle(x + 68, groundY - r - 26, { kind: 'joint', mass: 1 });
    w1.truck = w2.truck = b1.truck = b2.truck = true;
    w1.id = w.nextId++; w2.id = w.nextId++; b1.id = w.nextId++; b2.id = w.nextId++;
    w.particles.push(w1, w2, b1, b2);
    var cons = [
      S.newConstraint(w1, b1, { type: 'beam', stiffness: 1, breakStrain: 1, material: 'steel' }),
      S.newConstraint(w2, b2, { type: 'beam', stiffness: 1, breakStrain: 1, material: 'steel' }),
      S.newConstraint(b1, b2, { type: 'beam', stiffness: 1, breakStrain: 1, material: 'steel' }),
      S.newConstraint(w1, b2, { type: 'beam', stiffness: 1, breakStrain: 1, material: 'steel' }),
      S.newConstraint(w2, b1, { type: 'beam', stiffness: 1, breakStrain: 1, material: 'steel' })
    ];
    for (var i = 0; i < cons.length; i++) { cons[i].id = w.nextId++; cons[i].truck = true; w.constraints.push(cons[i]); }
    var truck = { w1: w1, w2: w2, b1: b1, b2: b2, driving: false, speed: 0 };
    return truck;
  };

  // Motor + thrusters. Called inside the physics step.
  S.applyForces = function (w, dt) {
    var t = w.truck;
    if (t && t.driving && w.running) {
      // Drive: push the wheels forward while they touch something.
      // accel per step ~0.12 px/step^2: crossing the 340 px gorge takes ~2-3 s.
      var push = 900 * dt * dt;
      var wheels = [t.w1, t.w2];
      for (var i = 0; i < wheels.length; i++) {
        var p = wheels[i];
        if (p.invMass === 0) continue;
        p.x += push * (p.touched ? 1 : 0.35);
        // A little lift keeps the chassis from nosing into the deck.
        p.y -= push * 0.12;
      }
      t.b1.x += push * 0.5; t.b2.x += push * 0.5;
    }
    for (var j = 0; j < w.thrusters.length; j++) {
      var th = w.thrusters[j];
      if (!th.on || !w.running) continue;
      var h = th.host;
      if (h.invMass === 0) continue;
      h.y -= th.power * dt * dt * 0.9;
    }
  };

  // Goal checks, called once per rendered frame.
  S.checkGoals = function (w, dt) {
    if (w.result) return;
    if (w.mode === 'bridge' && w.truck) {
      var cx = (w.truck.w1.x + w.truck.w2.x) / 2;
      var cy = (w.truck.w1.y + w.truck.w2.y) / 2;
      if (cx > 860 && cy > 560) {
        w.result = { win: true, text: 'CROSSED!', detail: 'The mail truck made it over in ' + w.time.toFixed(1) + ' s — ' + (w.budget - S.partsSpent(w)) + ' budget left.' };
        S.Audio.success();
      } else if (cy > 700 || cx < -60) {
        w.result = { win: false, text: 'The truck fell in.', detail: 'Reinforce the middle — watch for the red glow before it snaps.' };
        S.Audio.thud();
      }
    } else if (w.mode === 'tower') {
      var top = 640;
      for (var i = 0; i < w.particles.length; i++) {
        var p = w.particles[i];
        if (p.truck || p.pinned) continue;
        if (p.y < top) top = p.y;
      }
      if (top < w.flagY + 6) {
        // Hold still for 2 s: check the top particle is barely moving.
        var still = true;
        for (var j = 0; j < w.particles.length; j++) {
          var q = w.particles[j];
          if (q.truck || q.pinned) continue;
          var vx = q.x - q.px, vy = q.y - q.py;
          if (vx * vx + vy * vy > 0.6) { still = false; break; }
        }
        if (still) {
          w.holdTimer += dt;
          if (w.holdTimer >= 2) {
            w.result = { win: true, text: 'FLAG REACHED!', detail: 'Tower held at the line for 2 s — ' + (w.budget - S.partsSpent(w)) + ' budget left.' };
            S.Audio.success();
          }
        } else w.holdTimer = 0;
      } else w.holdTimer = 0;
    }
  };

  // ---- Demo builders (for the title screen, screenshots and headless checks) ----

  // A suspension bridge across the gorge: deck + cable fans to two high cliff
  // anchors + a shallow under-deck truss. Nothing solid crosses the driving
  // corridor above the deck — the truck has to fit through its own bridge.
  S.buildDemoBridge = function (w) {
    var y = 640, i;
    var deck = [];
    for (i = 0; i <= 6; i++) {
      var x = 470 + i * (340 / 6);
      var p = S.newParticle(x, y, { kind: 'joint', pinned: i === 0 || i === 6 });
      p.id = w.nextId++; w.particles.push(p); deck.push(p);
    }
    for (i = 0; i < 6; i++) S.addBeam(w, deck[i], deck[i + 1]);
    // High anchors on the cliff tops (the renderer draws the mast poles).
    var cL = S.newParticle(430, 470, { kind: 'joint', pinned: true });
    var cR = S.newParticle(850, 470, { kind: 'joint', pinned: true });
    cL.id = w.nextId++; cR.id = w.nextId++;
    w.particles.push(cL, cR);
    S.addCable(w, cL, deck[1]);
    S.addCable(w, cL, deck[2]);
    S.addCable(w, cL, deck[3]);
    S.addCable(w, cR, deck[3]);
    S.addCable(w, cR, deck[4]);
    S.addCable(w, cR, deck[5]);
    // Under-deck truss: two low points hung below the middle of the span.
    var m1 = S.newParticle(583, 686, { kind: 'joint' });
    var m2 = S.newParticle(696, 686, { kind: 'joint' });
    m1.id = w.nextId++; m2.id = w.nextId++;
    w.particles.push(m1, m2);
    S.addBeam(w, deck[2], m1);
    S.addBeam(w, deck[3], m1);
    S.addBeam(w, deck[3], m2);
    S.addBeam(w, deck[4], m2);
    S.addBeam(w, m1, m2);
    return deck;
  };

  // A leaner bridge: deck + cable fans only, no under-deck truss. It works
  // harder than the full demo bridge — the deck sags and strains visibly
  // under the truck, which is what the stress view is for.
  S.buildDemoLeanBridge = function (w) {
    var y = 640, i;
    var deck = [];
    for (i = 0; i <= 6; i++) {
      var x = 470 + i * (340 / 6);
      var p = S.newParticle(x, y, { kind: 'joint', pinned: i === 0 || i === 6 });
      p.id = w.nextId++; w.particles.push(p); deck.push(p);
    }
    for (i = 0; i < 6; i++) S.addBeam(w, deck[i], deck[i + 1]);
    var cL = S.newParticle(430, 470, { kind: 'joint', pinned: true });
    var cR = S.newParticle(850, 470, { kind: 'joint', pinned: true });
    cL.id = w.nextId++; cR.id = w.nextId++;
    w.particles.push(cL, cR);
    S.addCable(w, cL, deck[1]);
    S.addCable(w, cL, deck[2]);
    S.addCable(w, cL, deck[3]);
    S.addCable(w, cR, deck[3]);
    S.addCable(w, cR, deck[4]);
    S.addCable(w, cR, deck[5]);
    return deck;
  };

  // A deliberately weak bridge: flat deck, no bracing — it will snap mid-span.
  S.buildWeakBridge = function (w) {
    var deck = [];
    for (var i = 0; i <= 6; i++) {
      var x = 470 + i * (340 / 6);
      var p = S.newParticle(x, 640, { kind: 'joint', pinned: i === 0 || i === 6 });
      p.id = w.nextId++; w.particles.push(p); deck.push(p);
    }
    for (var j = 0; j < 6; j++) S.addBeam(w, deck[j], deck[j + 1]);
    return deck;
  };

  // A tower: stacked braced bays up toward the flag line.
  // 7 bays x 4 beams = 28 beams, inside the 30 budget; top lands at y=164, above the flag at 170.
  S.buildDemoTower = function (w) {
    var baseY = 640, bayH = 68, bayW = 90, cx = 640, i, j;
    var prev = [];
    for (i = 0; i < 2; i++) {
      var p = S.newParticle(cx - bayW / 2 + i * bayW, baseY, { kind: 'joint', pinned: true });
      p.id = w.nextId++; w.particles.push(p); prev.push(p);
    }
    for (var bay = 0; bay < 7; bay++) {
      var y = baseY - (bay + 1) * bayH;
      var cur = [];
      for (j = 0; j < 2; j++) {
        var q = S.newParticle(cx - bayW / 2 + j * bayW, y, { kind: 'joint' });
        q.id = w.nextId++; w.particles.push(q); cur.push(q);
      }
      S.addBeam(w, prev[0], cur[0]);
      S.addBeam(w, prev[1], cur[1]);
      // Alternating diagonal keeps each bay braced; the top chord ties the bay.
      if (bay % 2 === 0) S.addBeam(w, prev[0], cur[1]);
      else S.addBeam(w, prev[1], cur[0]);
      S.addBeam(w, cur[0], cur[1]);
      prev = cur;
    }
    return prev;
  };

  // A wild free-play machine: a big wheeled cart with a thruster and a weight,
  // beside a free-standing stack tower and loose wrecking balls.
  S.buildDemoMachine = function (w) {
    var w1 = S.addWheel(w, 330, 600);
    var w2 = S.addWheel(w, 470, 600);
    var b1 = S.newParticle(355, 540, { kind: 'joint' });
    var b2 = S.newParticle(445, 540, { kind: 'joint' });
    b1.id = w.nextId++; b2.id = w.nextId++;
    w.particles.push(b1, b2);
    S.addBeam(w, w1, b1); S.addBeam(w, w2, b2); S.addBeam(w, b1, b2);
    S.addBeam(w, w1, b2); S.addBeam(w, w2, b1);
    // A mast with the weight riding on top.
    var top = S.newParticle(400, 470, { kind: 'joint' });
    top.id = w.nextId++; w.particles.push(top);
    S.addBeam(w, b1, top); S.addBeam(w, b2, top);
    S.addWeight(w, 400, 430);
    S.addThruster(w, 445, 540);
    // A free-standing stack tower to knock over. Wide stance, feet pinned and
    // every bay diagonally braced — an unbraced bottom bay shears flat.
    var cols = [[705, 640], [805, 640], [705, 585], [805, 585], [705, 530], [805, 530]];
    var tp = [];
    for (var i = 0; i < cols.length; i++) {
      var p = S.newParticle(cols[i][0], cols[i][1], { kind: 'joint', pinned: i < 2 });
      p.id = w.nextId++; w.particles.push(p); tp.push(p);
    }
    S.addBeam(w, tp[0], tp[1]); S.addBeam(w, tp[0], tp[2]); S.addBeam(w, tp[1], tp[3]);
    S.addBeam(w, tp[2], tp[3]); S.addBeam(w, tp[2], tp[4]); S.addBeam(w, tp[3], tp[5]);
    S.addBeam(w, tp[4], tp[5]); S.addBeam(w, tp[2], tp[5]); S.addBeam(w, tp[3], tp[4]);
    S.addBeam(w, tp[0], tp[3]); S.addBeam(w, tp[1], tp[2]);
    // Loose wrecking balls.
    S.addWeight(w, 930, 610);
    S.addWeight(w, 985, 626);
    return { w1: w1, w2: w2 };
  };
})();
