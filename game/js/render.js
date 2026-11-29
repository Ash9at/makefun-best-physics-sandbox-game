// Spanwright renderer: draws the world on a 1280x720 canvas.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;

  function lerpColor(c1, c2, t) {
    return 'rgb(' + Math.round(c1[0] + (c2[0] - c1[0]) * t) + ',' +
      Math.round(c1[1] + (c2[1] - c1[1]) * t) + ',' +
      Math.round(c1[2] + (c2[2] - c1[2]) * t) + ')';
  }
  var WOOD = [138, 90, 43], WOOD_HOT = [226, 40, 30];

  S.render = function (ctx, world, view) {
    var W = 1280, H = 720;
    // Sky.
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#6fa8d8'); sky.addColorStop(0.6, '#a8cbe8'); sky.addColorStop(1, '#d9e8f2');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // Sun + drifting clouds.
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(1120, 90, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    var t = world.time * 0.008;
    var clouds = [[180, 110], [520, 70], [900, 150], [300, 200]];
    for (var ci = 0; ci < clouds.length; ci++) {
      var cx = ((clouds[ci][0] + t * 40 + ci * 300) % 1400) - 60;
      var cy = clouds[ci][1];
      ctx.beginPath();
      ctx.ellipse(cx, cy, 70, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 40, cy + 6, 50, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ground / cliffs.
    ctx.fillStyle = '#6b4a2a';
    for (var s = 0; s < world.segments.length; s++) {
      var seg = world.segments[s];
      if (seg.y1 === 640 && seg.y2 === 640) {
        ctx.fillRect(Math.min(seg.x1, seg.x2), 640, Math.abs(seg.x2 - seg.x1), 120);
        ctx.fillStyle = '#5d9b4a';
        ctx.fillRect(Math.min(seg.x1, seg.x2), 640, Math.abs(seg.x2 - seg.x1), 10);
        ctx.fillStyle = '#6b4a2a';
      }
    }
    if (world.mode === 'bridge') {
      // Gorge depth shading.
      ctx.fillStyle = '#3d2b18';
      ctx.fillRect(470, 640, 340, 80);
      ctx.fillStyle = '#8fb7d9';
      ctx.fillRect(470, 700, 340, 20);
      // Suspension mast poles (scenery behind the cables' anchors).
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(430, 644); ctx.lineTo(430, 470); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(850, 644); ctx.lineTo(850, 470); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(414, 500); ctx.lineTo(446, 500); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(834, 500); ctx.lineTo(866, 500); ctx.stroke();
      // Goal flag on the far cliff.
      drawFlag(ctx, 850, 640, '#2f9e44');
    }
    if (world.mode === 'tower') {
      // Height line + flag.
      ctx.strokeStyle = '#d23b3b'; ctx.lineWidth = 3; ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.moveTo(0, world.flagY); ctx.lineTo(1280, world.flagY); ctx.stroke();
      ctx.setLineDash([]);
      drawFlag(ctx, 700, world.flagY, '#d23b3b');
      ctx.fillStyle = '#d23b3b'; ctx.font = 'bold 16px Trebuchet MS, sans-serif';
      ctx.fillText('FLAG LINE', 716, world.flagY - 8);
    }
    // Cables first (under beams), then beams, then particles.
    var i, c;
    for (i = 0; i < world.constraints.length; i++) {
      c = world.constraints[i];
      if (c.type === 'cable') drawCable(ctx, c);
    }
    for (i = 0; i < world.constraints.length; i++) {
      c = world.constraints[i];
      if (c.type === 'beam') drawBeam(ctx, c, view);
    }
    for (i = 0; i < world.particles.length; i++) drawParticle(ctx, world.particles[i], view);
    // Thruster flames.
    for (i = 0; i < world.thrusters.length; i++) drawThruster(ctx, world.thrusters[i], world);
    // Debris.
    for (i = 0; i < world.debris.length; i++) {
      var d = world.debris[i];
      ctx.globalAlpha = Math.max(0, d.life);
      ctx.fillStyle = d.color;
      ctx.fillRect(d.x - 3, d.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    // Truck body (bridge mode).
    if (world.truck) drawTruck(ctx, world.truck);
    // Ghost preview while dragging a beam/cable.
    if (view && view.ghost) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(view.ghost.x1, view.ghost.y1); ctx.lineTo(view.ghost.x2, view.ghost.y2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Stress numbers overlay.
    if (view && view.showStress) {
      ctx.font = 'bold 12px Trebuchet MS, sans-serif';
      for (i = 0; i < world.constraints.length; i++) {
        c = world.constraints[i];
        if (c.type !== 'beam') continue;
        var pct = Math.round((c.strain / c.breakStrain) * 100);
        if (pct < 25) continue;
        ctx.fillStyle = pct > 80 ? '#ff2e1e' : '#7a2e00';
        ctx.fillText(pct + '%', (c.a.x + c.b.x) / 2 + 6, (c.a.y + c.b.y) / 2 - 6);
      }
    }
    // Hold timer bar (tower).
    if (world.mode === 'tower' && world.holdTimer > 0) {
      ctx.fillStyle = 'rgba(20,30,44,0.8)';
      ctx.fillRect(490, 60, 300, 26);
      ctx.fillStyle = '#7fd67f';
      ctx.fillRect(494, 64, 292 * Math.min(1, world.holdTimer / 2), 18);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      ctx.fillText('HOLDING… ' + world.holdTimer.toFixed(1) + 's', 560, 79);
    }
  };

  function drawFlag(ctx, x, y, color) {
    ctx.strokeStyle = '#333'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 46); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x, y - 46); ctx.lineTo(x + 34, y - 36); ctx.lineTo(x, y - 26); ctx.closePath(); ctx.fill();
  }

  function drawCable(ctx, c) {
    var mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
    var slack = Math.max(0, c.rest - Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y));
    ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(c.a.x, c.a.y);
    ctx.quadraticCurveTo(mx, my + slack * 0.6, c.b.x, c.b.y);
    ctx.stroke();
  }

  function drawBeam(ctx, c, view) {
    var ratio = c.breakStrain > 0 ? Math.min(1, c.strain / c.breakStrain) : 0;
    var hot = ratio > 0.55;
    ctx.strokeStyle = hot ? lerpColor(WOOD, WOOD_HOT, (ratio - 0.55) / 0.45) : '#8a5a2b';
    ctx.lineWidth = 7; ctx.lineCap = 'round';
    if (hot) { ctx.shadowColor = '#ff2e1e'; ctx.shadowBlur = 14; }
    ctx.beginPath(); ctx.moveTo(c.a.x, c.a.y); ctx.lineTo(c.b.x, c.b.y); ctx.stroke();
    ctx.shadowBlur = 0;
    // Rivets at the joints.
    ctx.fillStyle = '#5d3a17';
    ctx.beginPath(); ctx.arc(c.a.x, c.a.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(c.b.x, c.b.y, 3, 0, Math.PI * 2); ctx.fill();
  }

  function drawParticle(ctx, p, view) {
    if (p.pinned) {
      ctx.fillStyle = '#4a4a4a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ddd';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (p.kind === 'wheel') {
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#888'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius - 5, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2;
      for (var k = 0; k < 3; k++) {
        var a = p.angle + (k * Math.PI * 2) / 3;
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * (p.radius - 3), p.y + Math.sin(a) * (p.radius - 3));
        ctx.stroke();
      }
      return;
    }
    if (p.kind === 'weight') {
      ctx.fillStyle = '#3a3f46';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6a7078';
      ctx.beginPath(); ctx.arc(p.x - 4, p.y - 4, 4, 0, Math.PI * 2); ctx.fill();
      return;
    }
    // Plain joint.
    ctx.fillStyle = '#c98a3a';
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d3a17';
    ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
  }

  function drawThruster(ctx, th, world) {
    var h = th.host;
    ctx.fillStyle = '#888';
    ctx.beginPath(); ctx.arc(h.x, h.y + 12, 7, 0, Math.PI * 2); ctx.fill();
    if (th.on && world.running) {
      var f = 10 + Math.random() * 10;
      ctx.fillStyle = '#ff9a1e';
      ctx.beginPath(); ctx.moveTo(h.x - 6, h.y + 16);
      ctx.lineTo(h.x + 6, h.y + 16);
      ctx.lineTo(h.x, h.y + 16 + f + 12);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath(); ctx.moveTo(h.x - 3, h.y + 16);
      ctx.lineTo(h.x + 3, h.y + 16);
      ctx.lineTo(h.x, h.y + 16 + f);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawTruck(ctx, t) {
    var x1 = Math.min(t.b1.x, t.b2.x), x2 = Math.max(t.b1.x, t.b2.x);
    var y1 = Math.min(t.b1.y, t.b2.y);
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(x1 - 4, y1 - 16, (x2 - x1) + 8, 20);
    ctx.fillStyle = '#7b241c';
    ctx.fillRect(x1 - 4, y1 + 2, (x2 - x1) + 8, 4);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(x2 - 22, y1 - 14, 16, 10);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Trebuchet MS, sans-serif';
    ctx.fillText('MAIL', x1 + 6, y1 - 5);
  }
})();
