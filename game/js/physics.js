// Spanwright physics: verlet point masses + breakable distance constraints.
// Plain classic script; everything hangs off window.SPAN.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;

  // Small deterministic RNG (mulberry32) so staged scenes replay the same way.
  S.makeRng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // One simulated point. px/py is the previous position (verlet).
  S.newParticle = function (x, y, opts) {
    opts = opts || {};
    return {
      x: x, y: y, px: x, py: y,
      invMass: opts.pinned ? 0 : 1 / (opts.mass || 1),
      pinned: !!opts.pinned,
      radius: opts.radius || 4,
      kind: opts.kind || 'joint',
      angle: 0, angVel: 0,
      touched: false, // set when a ground/segment collision happened this step
      id: 0
    };
  };

  // A distance constraint between two particles.
  // type 'beam': rigid both ways. type 'cable': pulls only, never pushes.
  S.newConstraint = function (a, b, opts) {
    opts = opts || {};
    var dx = b.x - a.x, dy = b.y - a.y;
    return {
      a: a, b: b,
      rest: opts.rest != null ? opts.rest : Math.hypot(dx, dy),
      stiffness: opts.stiffness != null ? opts.stiffness : 1,
      breakStrain: opts.breakStrain != null ? opts.breakStrain : 0.05,
      type: opts.type || 'beam',
      material: opts.material || 'wood',
      broken: false,
      strain: 0,
      id: 0
    };
  };

  // Static collision segment (ground, cliffs). Points are pushed out of it.
  S.newSegment = function (x1, y1, x2, y2) {
    return { x1: x1, y1: y1, x2: x2, y2: y2 };
  };

  function collideSegment(p, s, friction) {
    var dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    var len2 = dx * dx + dy * dy;
    if (len2 === 0) return;
    var t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var cx = s.x1 + dx * t, cy = s.y1 + dy * t;
    var ox = p.x - cx, oy = p.y - cy;
    var d = Math.hypot(ox, oy);
    var r = p.radius;
    if (d < r) {
      var nx, ny;
      if (d > 0.0001) { nx = ox / d; ny = oy / d; }
      else { nx = 0; ny = -1; }
      var push = r - d;
      p.x += nx * push; p.y += ny * push;
      // Friction: damp the tangential part of the velocity (verlet: shift prev).
      var vx = p.x - p.px, vy = p.y - p.py;
      var vn = vx * nx + vy * ny;
      var tx = vx - vn * nx, ty = vy - vn * ny;
      p.px += tx * friction; p.py += ty * friction;
      p.touched = true;
    }
  }

  // One fixed step of the world. world: {particles, constraints, segments, gravity, events}.
  // events gets {type:'break', x, y} / {type:'thud', x, y, v} entries for sound + particles.
  S.stepPhysics = function (world, dt) {
    var g = world.gravity != null ? world.gravity : 1400;
    var ps = world.particles, i, p;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      p.touched = false;
      if (p.invMass === 0) continue;
      var vx = (p.x - p.px) * 0.998, vy = (p.y - p.py) * 0.998;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + g * dt * dt;
    }
    // Custom forces (thrusters, truck motor) hook in here.
    if (world.applyForces) world.applyForces(dt);
    // Constraints, several relaxation passes.
    var cs = world.constraints;
    for (var iter = 0; iter < 4; iter++) {
      for (i = 0; i < cs.length; i++) {
        var c = cs[i];
        if (c.broken) continue;
        var a = c.a, b = c.b;
        var dx = b.x - a.x, dy = b.y - a.y;
        var dist = Math.hypot(dx, dy);
        if (dist === 0) continue;
        var diff = (dist - c.rest) / dist;
        if (c.type === 'cable' && diff < 0) continue; // cables never push
        var w = a.invMass + b.invMass;
        if (w === 0) continue;
        var k = c.stiffness * 0.5;
        var ox = dx * diff * k, oy = dy * diff * k;
        a.x += ox * (a.invMass / w);
        a.y += oy * (a.invMass / w);
        b.x -= ox * (b.invMass / w);
        b.y -= oy * (b.invMass / w);
      }
    }
    // Recompute strain and break overloaded constraints.
    for (i = 0; i < cs.length; i++) {
      var c2 = cs[i];
      if (c2.broken) continue;
      var ddx = c2.b.x - c2.a.x, ddy = c2.b.y - c2.a.y;
      var d2 = Math.hypot(ddx, ddy);
      c2.strain = c2.rest > 0 ? Math.abs(d2 - c2.rest) / c2.rest : 0;
      if (c2.strain > c2.breakStrain) {
        c2.broken = true;
        world.events.push({ type: 'break', x: (c2.a.x + c2.b.x) / 2, y: (c2.a.y + c2.b.y) / 2 });
      }
    }
    // Collide with static segments.
    var segs = world.segments;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.invMass === 0) continue;
      for (var s = 0; s < segs.length; s++) collideSegment(p, segs[s], 0.05);
    }
    // Wheels and weights also rest on beams: collide them with beam segments,
    // and push the reaction back into the beam's endpoints (so bridges carry load).
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.invMass === 0) continue;
      if (p.kind !== 'wheel' && p.kind !== 'weight') continue;
      for (var ci = 0; ci < cs.length; ci++) {
        var cc = cs[ci];
        if (cc.broken || cc.type !== 'beam') continue;
        // A particle never collides with a beam it is an endpoint of
        // (its own chassis beam would otherwise shove it every step).
        if (p === cc.a || p === cc.b) continue;
        collideBeam(p, cc);
      }
    }
    // Wheels: roll — spin angle from horizontal travel while touching.
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (p.kind === 'wheel' && p.touched) {
        var wvx = p.x - p.px;
        p.angle += wvx / Math.max(p.radius, 1);
      }
    }
  };

  // Push a rolling/heavy particle out of a beam segment and push the beam back.
  function collideBeam(p, c) {
    var ax = c.a.x, ay = c.a.y, bx = c.b.x, by = c.b.y;
    var dx = bx - ax, dy = by - ay;
    var len2 = dx * dx + dy * dy;
    if (len2 === 0) return;
    var t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var cx = ax + dx * t, cy = ay + dy * t;
    var ox = p.x - cx, oy = p.y - cy;
    var d = Math.hypot(ox, oy);
    var r = p.radius;
    if (d >= r) return;
    var nx, ny;
    if (d > 0.0001) { nx = ox / d; ny = oy / d; }
    else { nx = 0; ny = -1; }
    var push = r - d;
    p.x += nx * push; p.y += ny * push;
    // Reaction: press the beam's endpoints the other way (weighted by inverse mass).
    var w = c.a.invMass + c.b.invMass;
    if (w > 0) {
      c.a.x -= nx * push * 0.5 * (c.a.invMass / w);
      c.a.y -= ny * push * 0.5 * (c.a.invMass / w);
      c.b.x -= nx * push * 0.5 * (c.b.invMass / w);
      c.b.y -= ny * push * 0.5 * (c.b.invMass / w);
    }
    // A little rolling friction along the beam.
    var vx = p.x - p.px, vy = p.y - p.py;
    var vn = vx * nx + vy * ny;
    var tx = vx - vn * nx, ty = vy - vn * ny;
    p.px += tx * 0.05; p.py += ty * 0.05;
    p.touched = true;
  }

  // Remove broken constraints from the live list (kept in world.dead for rendering debris).
  S.pruneBroken = function (world) {
    var alive = [];
    for (var i = 0; i < world.constraints.length; i++) {
      if (world.constraints[i].broken) world.dead.push(world.constraints[i]);
      else alive.push(world.constraints[i]);
    }
    world.constraints = alive;
  };
})();
