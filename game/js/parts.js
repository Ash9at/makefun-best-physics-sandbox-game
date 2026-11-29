// Spanwright parts: the buildable pieces and their costs.
// Tools: beam, cable, anchor, wheel, weight, thruster, erase.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;

  S.TOOLS = [
    { id: 'beam', name: 'Beam', key: '1', cost: 1, hint: 'drag between two joints' },
    { id: 'cable', name: 'Cable', key: '2', cost: 1, hint: 'drag — pulls only, sags' },
    { id: 'anchor', name: 'Anchor', key: '3', cost: 1, hint: 'click a joint to pin it' },
    { id: 'wheel', name: 'Wheel', key: '4', cost: 2, hint: 'click to place a rolling wheel' },
    { id: 'weight', name: 'Weight', key: '5', cost: 1, hint: 'click to drop a heavy ball' },
    { id: 'thruster', name: 'Thruster', key: '6', cost: 2, hint: 'click near a joint to strap a rocket' },
    { id: 'erase', name: 'Erase', key: '7', cost: 0, hint: 'click a part to remove it' }
  ];

  S.toolById = function (id) {
    for (var i = 0; i < S.TOOLS.length; i++) if (S.TOOLS[i].id === id) return S.TOOLS[i];
    return S.TOOLS[0];
  };

  // Find the nearest free particle within r px (for snapping), or null.
  S.nearestParticle = function (world, x, y, r) {
    var best = null, bd = r * r;
    for (var i = 0; i < world.particles.length; i++) {
      var p = world.particles[i];
      var dx = p.x - x, dy = p.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = p; }
    }
    return best;
  };

  // A particle at (x,y), snapped to an existing one within 20 px.
  S.particleAt = function (world, x, y) {
    var p = S.nearestParticle(world, x, y, 20);
    if (p) return p;
    p = S.newParticle(x, y, { kind: 'joint' });
    p.id = world.nextId++;
    world.particles.push(p);
    return p;
  };

  S.addBeam = function (world, a, b) {
    var len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 12 || len > 420) return null;
    var c = S.newConstraint(a, b, { type: 'beam', stiffness: 1, breakStrain: 0.055, material: 'wood' });
    c.id = world.nextId++;
    world.constraints.push(c);
    return c;
  };

  S.addCable = function (world, a, b) {
    var len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 12 || len > 520) return null;
    var c = S.newConstraint(a, b, { type: 'cable', stiffness: 1, breakStrain: 0.14, material: 'cable' });
    c.id = world.nextId++;
    world.constraints.push(c);
    return c;
  };

  S.addWheel = function (world, x, y) {
    var p = S.newParticle(x, y, { kind: 'wheel', radius: 17, mass: 2.5 });
    p.id = world.nextId++;
    world.particles.push(p);
    return p;
  };

  S.addWeight = function (world, x, y) {
    var p = S.newParticle(x, y, { kind: 'weight', radius: 14, mass: 5 });
    p.id = world.nextId++;
    world.particles.push(p);
    return p;
  };

  // A thruster straps onto the nearest particle and pushes it up while running.
  S.addThruster = function (world, x, y) {
    var host = S.nearestParticle(world, x, y, 46);
    if (!host) return null;
    var t = { host: host, power: 2600, on: true, id: world.nextId++ };
    world.thrusters.push(t);
    return t;
  };

  // Delete the constraint or free particle nearest (x,y). Returns true when something went.
  S.eraseAt = function (world, x, y) {
    var bestC = null, bd = 18 * 18;
    for (var i = 0; i < world.constraints.length; i++) {
      var c = world.constraints[i];
      var mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
      var d2 = (mx - x) * (mx - x) + (my - y) * (my - y);
      if (d2 < bd) { bd = d2; bestC = c; }
    }
    if (bestC) {
      world.constraints.splice(world.constraints.indexOf(bestC), 1);
      return true;
    }
    for (var j = world.particles.length - 1; j >= 0; j--) {
      var p = world.particles[j];
      if (p.pinned || p.truck) continue;
      var dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy < 20 * 20) {
        // Drop its constraints too.
        for (var k = world.constraints.length - 1; k >= 0; k--) {
          if (world.constraints[k].a === p || world.constraints[k].b === p) {
            world.constraints.splice(k, 1);
          }
        }
        for (var t = world.thrusters.length - 1; t >= 0; t--) {
          if (world.thrusters[t].host === p) world.thrusters.splice(t, 1);
        }
        world.particles.splice(j, 1);
        return true;
      }
    }
    return false;
  };

  // Count buildable parts spent (for the budget HUD).
  S.partsSpent = function (world) {
    var spent = 0;
    for (var i = 0; i < world.constraints.length; i++) spent += 1;
    for (var j = 0; j < world.particles.length; j++) {
      var p = world.particles[j];
      if (p.truck) continue;
      if (p.kind === 'wheel') spent += 2;
      else if (p.kind === 'weight') spent += 1;
      else if (p.kind === 'joint' && !p.pinned) spent += 0; // joints are free; beams pay
      else if (p.pinned && p.userAnchor) spent += 1;
    }
    spent += world.thrusters.length * 2;
    return spent;
  };
})();
