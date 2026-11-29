// Spanwright UI: toolbar, HUD, title screen, mouse + keyboard input.
window.SPAN = window.SPAN || {};
(function () {
  var S = window.SPAN;

  S.ui = {
    tool: 'beam',
    showStress: false,
    dragStart: null, // {x, y, particle} while placing a beam/cable
    ghost: null,
    mouse: { x: 0, y: 0, down: false }
  };

  S.buildToolbar = function () {
    var bar = document.getElementById('toolbar');
    bar.innerHTML = '';
    S.TOOLS.forEach(function (t) {
      var b = document.createElement('button');
      b.textContent = t.name + ' [' + t.key + '] · ' + t.cost;
      b.id = 'tool-' + t.id;
      b.title = t.hint;
      b.addEventListener('click', function () { S.setTool(t.id); });
      bar.appendChild(b);
    });
    var hint = document.createElement('span');
    hint.id = 'toolhint';
    hint.style.cssText = 'font-size:12px;color:#9fb8cc;margin-left:6px';
    bar.appendChild(hint);
    S.setTool('beam');
  };

  S.setTool = function (id) {
    S.ui.tool = id;
    var t = S.toolById(id);
    var hint = document.getElementById('toolhint');
    if (hint) hint.textContent = t.name + ': ' + t.hint + (t.cost ? ' — costs ' + t.cost + ' budget' : '');
    S.TOOLS.forEach(function (tt) {
      var b = document.getElementById('tool-' + tt.id);
      if (b) b.classList.toggle('on', tt.id === id);
    });
  };

  S.updateHud = function (world) {
    var spent = S.partsSpent(world);
    var b = document.getElementById('budget');
    if (b) b.textContent = (world.budget - spent) + ' / ' + world.budget;
    var p = document.getElementById('parts');
    if (p) p.textContent = String(world.constraints.length + world.thrusters.length);
    var g = document.getElementById('goaltext');
    if (g) g.textContent = world.result ? world.result.text : S.MODES[world.mode].goalText;
    var m = document.getElementById('modename');
    if (m) m.textContent = 'Spanwright · ' + S.MODES[world.mode].name;
    var run = document.getElementById('btn-run');
    if (run) run.textContent = world.running ? '❚❚ Pause' : '▶ Run';
  };

  S.showBanner = function (result) {
    var el = document.getElementById('banner');
    el.style.display = 'block';
    el.style.borderColor = result.win ? '#7fd67f' : '#e08a7f';
    el.innerHTML = result.text + '<small>' + result.detail + '</small>';
  };

  S.hideBanner = function () {
    document.getElementById('banner').style.display = 'none';
  };

  S.showTitle = function (show) {
    document.getElementById('title').style.display = show ? 'flex' : 'none';
  };

  // Convert a mouse event to canvas coordinates (canvas is fixed 1280x720).
  S.eventPos = function (canvas, ev) {
    var r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (1280 / r.width), y: (ev.clientY - r.top) * (720 / r.height) };
  };

  // One click with the current tool. Returns true when it spent budget.
  S.applyToolClick = function (world, x, y) {
    var tool = S.ui.tool;
    if (tool === 'anchor') {
      var p = S.nearestParticle(world, x, y, 24);
      if (p && !p.pinned) { p.pinned = true; p.userAnchor = true; S.Audio.place(); return true; }
      return false;
    }
    if (tool === 'wheel') {
      if (S.partsSpent(world) + 2 > world.budget) return false;
      S.addWheel(world, x, y); S.Audio.place(); return true;
    }
    if (tool === 'weight') {
      if (S.partsSpent(world) + 1 > world.budget) return false;
      S.addWeight(world, x, y); S.Audio.place(); return true;
    }
    if (tool === 'thruster') {
      if (S.partsSpent(world) + 2 > world.budget) return false;
      if (S.addThruster(world, x, y)) { S.Audio.place(); return true; }
      return false;
    }
    if (tool === 'erase') {
      if (S.eraseAt(world, x, y)) { S.Audio.click(); return true; }
      return false;
    }
    return false;
  };

  // Drag end for beam/cable: create the constraint between drag start and end.
  S.applyToolDrag = function (world, x1, y1, x2, y2) {
    var tool = S.ui.tool;
    if (tool !== 'beam' && tool !== 'cable') return false;
    if (S.partsSpent(world) + 1 > world.budget) return false;
    var a = S.particleAt(world, x1, y1);
    var b = S.particleAt(world, x2, y2);
    if (a === b) return false;
    var c = tool === 'beam' ? S.addBeam(world, a, b) : S.addCable(world, a, b);
    if (c) { S.Audio.place(); return true; }
    return false;
  };

  S.bindInput = function (canvas, getWorld, onModeChange) {
    var ui = S.ui;
    canvas.addEventListener('pointerdown', function (ev) {
      var pos = S.eventPos(canvas, ev);
      ui.mouse.down = true; ui.mouse.x = pos.x; ui.mouse.y = pos.y;
      var w = getWorld();
      if (!w) return;
      if (ui.tool === 'beam' || ui.tool === 'cable') {
        ui.dragStart = { x: pos.x, y: pos.y };
      } else {
        S.applyToolClick(w, pos.x, pos.y);
      }
      S.updateHud(w);
    });
    canvas.addEventListener('pointermove', function (ev) {
      var pos = S.eventPos(canvas, ev);
      ui.mouse.x = pos.x; ui.mouse.y = pos.y;
      if (ui.dragStart) {
        ui.ghost = { x1: ui.dragStart.x, y1: ui.dragStart.y, x2: pos.x, y2: pos.y };
      }
    });
    canvas.addEventListener('pointerup', function (ev) {
      var pos = S.eventPos(canvas, ev);
      ui.mouse.down = false;
      var w = getWorld();
      if (ui.dragStart && w) {
        if (Math.hypot(pos.x - ui.dragStart.x, pos.y - ui.dragStart.y) > 14) {
          S.applyToolDrag(w, ui.dragStart.x, ui.dragStart.y, pos.x, pos.y);
        } else {
          // A short click with the beam tool drops a free joint.
          S.particleAt(w, pos.x, pos.y);
        }
        S.updateHud(w);
      }
      ui.dragStart = null; ui.ghost = null;
    });
    document.querySelectorAll('#title .mode').forEach(function (el) {
      el.addEventListener('click', function () { onModeChange(el.getAttribute('data-mode')); });
    });
    document.getElementById('btn-run').addEventListener('click', function () { S.toggleRun(getWorld()); });
    document.getElementById('btn-reset').addEventListener('click', function () { S.resetWorld(getWorld, onModeChange); });
    document.getElementById('btn-stress').addEventListener('click', function () {
      ui.showStress = !ui.showStress;
      this.textContent = 'Stress: ' + (ui.showStress ? 'on' : 'off');
    });
    document.getElementById('btn-sound').addEventListener('click', function () {
      var on = !S.Audio.enabled();
      S.Audio.setEnabled(on);
      this.textContent = 'Sound: ' + (on ? 'on' : 'off');
    });
    document.getElementById('btn-menu').addEventListener('click', function () {
      var w = getWorld();
      if (w) { w.running = false; }
      S.showTitle(true);
    });
    document.addEventListener('keydown', function (ev) {
      var w = getWorld();
      if (!w) return;
      if (ev.code === 'Space') { ev.preventDefault(); S.toggleRun(w); }
      else if (ev.key === 'r' || ev.key === 'R') S.resetWorld(w, onModeChange);
      else {
        for (var i = 0; i < S.TOOLS.length; i++) {
          if (S.TOOLS[i].key === ev.key) S.setTool(S.TOOLS[i].id);
        }
      }
      S.updateHud(w);
    });
  };

  S.toggleRun = function (w) {
    if (!w) return;
    w.running = !w.running;
    if (w.running && w.truck) w.truck.driving = true;
    S.Audio.click();
    S.updateHud(w);
  };

  S.resetWorld = function (w, onModeChange) {
    if (!w) return;
    var mode = w.mode;
    var fresh = S.newWorld(mode);
    if (onModeChange) onModeChange(mode, fresh);
  };
})();
