(function () {
  var root = document.getElementById('knee-model-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  var CSV = root.dataset.src, J = parseFloat(root.dataset.inertia || 0.139);
  var ZOOM_W = parseFloat(root.dataset.zoomWidth || 1.5);   // seconds shown in the zoomed rows
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)', MODEL = '#257de0';
  var W = 680, X0 = 110, X1 = 620, GAP = 56, H_FULL = 130, H_ZOOM = 200;
  var TOP0 = 64, TOP1 = TOP0 + H_FULL + GAP, AXIS_1 = TOP1 + H_FULL + 14;
  var TOP2 = AXIS_1 + 34 + GAP, TOP3 = TOP2 + H_ZOOM + GAP, AXIS_2 = TOP3 + H_ZOOM + 14, H = AXIS_2 + 34;
  var SUB = 10;   // model steps per logged sample

  function ctl(name, min, max, step) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
      '<span style="min-width:140px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" style="flex:1;max-width:320px">' +
      '<output style="min-width:130px;font-variant-numeric:tabular-nums"></output></label>';
  }

  root.innerHTML =
    ctl('Kp', 0, 600, 'any') +
    ctl('Kd', 0, 40, 'any') +
    ctl('Cutoff frequency', 1, 100, 1) +
    ctl('Zoom window start', 0, 1, 0.05) +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" style="display:block;background:white"></svg>' +
    '<div style="display:flex;align-items:center;gap:12px;margin:8px 0">' +
      '<button type="button" style="font:inherit;padding:4px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:transparent;cursor:pointer">Reset to experiment gains</button>' +
      '<span></span></div>';
  var inputs = root.querySelectorAll('input'), outs = root.querySelectorAll('output'), svg = root.querySelector('svg');
  var btn = root.querySelector('button'), cap = btn.nextSibling;
  var kpEl = inputs[0], kdEl = inputs[1], fcEl = inputs[2], zEl = inputs[3];
  var t = [], q = [], dq = [], qRef = [], dqRef = [], tauFf = [], kp0 = 0, kd0 = 0, fs = 500;
  // The two signals. "actual" is the measurement; "model" is the model output.
  var sig = [
    { name: 'Left knee position', unit: 'rad', raw: q, actual: [], model: [], lo: -1, hi: 2.5, digits: 3 },
    { name: 'Left knee velocity', unit: 'rad/s', raw: dq, actual: [], model: [], lo: -15, hi: 15, digits: 2 }
  ];
  var panels = [];   // what is on screen, for the hover readout

  // J*qddot + Kd*qdot + Kp*q = tau_ff + Kp*q_ref + Kd*qdot_ref, started from the measured q and qdot.
  // The right-hand side is held over each logged sample. The damping term is stepped implicitly so the
  // model stays stable at any slider setting.
  function simulate(kp, kd, tauFf) {
    var n = t.length, y = new Array(n), w = new Array(n), x = q[0], v = dq[0];
    y[0] = x; w[0] = v;
    for (var i = 1; i < n; i++) {
      var h = (t[i] - t[i - 1]) / SUB, u = tauFf[i - 1] + kp * qRef[i - 1] + kd * dqRef[i - 1];
      for (var s = 0; s < SUB; s++) {
        v = (v + h * (u - kp * x) / J) / (1 + h * kd / J);
        x += h * v;
      }
      y[i] = x; w[i] = v;
    }
    return [y, w];
  }

  // Second-order Butterworth low-pass, run forward and backward so the filtered feed-forward torque has no lag.
  function lowpass(x, fc) {
    var k = Math.tan(Math.PI * fc / fs), qf = Math.SQRT1_2, n = 1 / (1 + k / qf + k * k);
    var b0 = k * k * n, b1 = 2 * b0, a1 = 2 * (k * k - 1) * n, a2 = (1 - k / qf + k * k) * n;
    function pass(u) {
      var y = new Array(u.length), x1 = u[0], x2 = u[0], y1 = u[0], y2 = u[0];
      for (var i = 0; i < u.length; i++) {
        var v = b0 * u[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = u[i]; y2 = y1; y1 = v; y[i] = v;
      }
      return y;
    }
    return pass(pass(x).reverse()).reverse();
  }

  function niceStep(span, n) {
    var p = Math.pow(10, Math.floor(Math.log10(span / n))), m = span / n / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  function fmt(v, d) { return v.toFixed(d).replace('-', '−'); }
  function indexAt(time) {
    var i = Math.max(0, Math.min(t.length - 1, Math.round(time * fs)));
    while (i > 0 && t[i] > time) i--;
    while (i < t.length - 1 && t[i + 1] <= time) i++;
    return i;
  }

  // One row: signal s drawn between times tA and tB.
  function panel(s, top, height, title, tA, tB, band) {
    var bot = top + height, iA = indexAt(tA), iB = indexAt(tB), lo = Infinity, hi = -Infinity, k;
    for (k = iA; k <= iB; k++) {
      lo = Math.min(lo, s.actual[k], s.model[k]); hi = Math.max(hi, s.actual[k], s.model[k]);
    }
    // Keep the axis readable when a slider setting sends the model far away.
    lo = Math.max(lo, s.lo); hi = Math.min(hi, s.hi);
    if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
    var step = niceStep(hi - lo, height < 160 ? 3 : 4);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    function X(time) { return X0 + (time - tA) / (tB - tA) * (X1 - X0); }
    function Y(v) { return Math.max(top - 6, Math.min(bot + 6, bot - (v - lo) / (hi - lo) * height)); }
    panels.push({ s: s, top: top, bot: bot, tA: tA, tB: tB, X: X, Y: Y });
    var out = '<text x="' + (X0 + 4) + '" y="' + (top - 16) + '" font-size="14" fill="' + INK + '">' + title + '</text>';
    if (band) {
      out += '<rect x="' + X(band[0]).toFixed(1) + '" y="' + top + '" width="' + (X(band[1]) - X(band[0])).toFixed(1) +
             '" height="' + height + '" fill="' + MUTED + '" opacity="0.12"/>';
    }
    for (var g = lo; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), solid = Math.abs(g) < 1e-9 || (lo > 0 && Math.abs(g - lo) < 1e-9);
      out += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' +
             (solid ? '' : ' stroke-dasharray="2 4"') + '/>' +
             '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' +
             fmt(g, step < 0.1 ? 2 : step < 1 ? 1 : 0) + (Math.abs(g - hi) < 1e-9 ? ' ' + s.unit : '') + '</text>';
    }
    function path(y, color) {
      var d = '';
      for (var k = iA; k <= iB; k++) d += (k > iA ? ' L' : 'M') + X(t[k]).toFixed(1) + ' ' + Y(y[k]).toFixed(1);
      return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-linejoin="round"/>';
    }
    return out + path(s.model, MODEL) + path(s.actual, INK);
  }

  function timeAxis(y, tA, tB, tick) {
    var out = '<line x1="' + X0 + '" y1="' + y + '" x2="' + (X1 + 8) + '" y2="' + y + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#kmA)"/>' +
              '<text x="' + (X1 + 16) + '" y="' + (y + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = Math.ceil(tA / tick - 1e-9) * tick; k <= tB + 1e-9; k += tick) {
      out += '<text x="' + (X0 + (k - tA) / (tB - tA) * (X1 - X0)).toFixed(1) + '" y="' + (y + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' +
             (tick < 1 ? k.toFixed(2) : k) + '</text>';
    }
    return out;
  }

  function rms(a, b) {
    var sq = 0;
    for (var i = 0; i < a.length; i++) sq += (a[i] - b[i]) * (a[i] - b[i]);
    return Math.sqrt(sq / a.length);
  }

  function draw() {
    var kp = +kpEl.value, kd = +kdEl.value, fc = +fcEl.value, z0 = +zEl.value, z1 = z0 + ZOOM_W, span = t[t.length - 1];
    outs[0].textContent = kp.toFixed(1) + ' N·m/rad';
    outs[1].textContent = kd.toFixed(3) + ' N·m·s/rad';
    outs[2].textContent = fc + ' Hz';
    outs[3].textContent = z0.toFixed(2) + ' to ' + z1.toFixed(2) + ' s';
    var sim = simulate(kp, kd, lowpass(tauFf, fc));
    sig[0].model = sim[0]; sig[1].model = sim[1];
    sig[0].actual = q; sig[1].actual = dq;
    cap.textContent = 'RMS of model minus actual, whole record: position ' + fmt(rms(sim[0], sig[0].actual), 3) +
                      ' rad, velocity ' + fmt(rms(sim[1], sig[1].actual), 2) + ' rad/s.';

    panels = [];
    var win = ', ' + z0.toFixed(2) + ' to ' + z1.toFixed(2) + ' s';
    var s = '<defs><marker id="kmA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>' +
      '<line x1="' + (X0 + 4) + '" y1="' + (TOP0 - 48) + '" x2="' + (X0 + 28) + '" y2="' + (TOP0 - 48) + '" stroke="' + INK + '" stroke-width="2"/>' +
      '<text x="' + (X0 + 34) + '" y="' + (TOP0 - 44) + '" font-size="12" fill="' + INK + '">actual (measured)</text>' +
      '<line x1="' + (X0 + 170) + '" y1="' + (TOP0 - 48) + '" x2="' + (X0 + 194) + '" y2="' + (TOP0 - 48) + '" stroke="' + MODEL + '" stroke-width="2"/>' +
      '<text x="' + (X0 + 200) + '" y="' + (TOP0 - 44) + '" font-size="12" fill="' + INK + '">model (feed-forward torque low-passed below ' + fc + ' Hz)</text>' +
      panel(sig[0], TOP0, H_FULL, sig[0].name, 0, span, [z0, z1]) +
      panel(sig[1], TOP1, H_FULL, sig[1].name, 0, span, [z0, z1]) +
      timeAxis(AXIS_1, 0, span, 2) +
      panel(sig[0], TOP2, H_ZOOM, sig[0].name + win, z0, z1) +
      panel(sig[1], TOP3, H_ZOOM, sig[1].name + win, z0, z1) +
      timeAxis(AXIS_2, z0, z1, 0.25);
    svg.innerHTML = s + '<g id="kmH"></g>';
  }

  function hover(ev) {
    var g = svg.querySelector('#kmH');
    if (!g) return;
    var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    if (ev.type === 'mouseleave' || x < X0 || x > X1) { g.innerHTML = ''; return; }
    // The pointer is either over the two whole-record rows or over the two zoomed rows.
    var group = y < AXIS_1 + 30 ? panels.slice(0, 2) : panels.slice(2), p0 = group[0];
    var i = indexAt(p0.tA + (x - X0) / (X1 - X0) * (p0.tB - p0.tA));
    var px = p0.X(t[i]), right = px < X1 - 150, tx = px + (right ? 8 : -8), anchor = right ? 'start' : 'end';
    var s = '<line x1="' + px + '" y1="' + p0.top + '" x2="' + px + '" y2="' + (group[1].bot + 14) + '" stroke="' + ARROW + '" stroke-width="1"/>';
    group.forEach(function (p) {
      function dot(v, c) {
        return '<circle cx="' + px + '" cy="' + p.Y(v) + '" r="3" fill="' + c + '" stroke="white" stroke-width="1.5"/>';
      }
      function row(dy, label, v) {
        return '<text x="' + tx + '" y="' + (p.top + dy) + '" text-anchor="' + anchor + '" font-size="12" fill="' + INK +
               '" stroke="white" stroke-width="3" paint-order="stroke">' + label + ' ' + fmt(v, p.s.digits) + ' ' + p.s.unit + '</text>';
      }
      s += dot(p.s.model[i], MODEL) + dot(p.s.actual[i], INK) + row(12, 'actual', p.s.actual[i]) + row(28, 'model', p.s.model[i]);
    });
    g.innerHTML = s + '<text x="' + (px + (right ? 8 : -8)) + '" y="' + (p0.bot - 6) + '" text-anchor="' + anchor + '" font-size="12" fill="' + MUTED +
      '" stroke="white" stroke-width="3" paint-order="stroke">' + t[i].toFixed(2) + ' s</text>';
  }

  fetch(CSV).then(function (r) { return r.text(); }).then(function (txt) {
    var lines = txt.trim().split('\n'), head = lines.shift().trim().split(','), t0 = 0;
    function col(name) { return head.indexOf(name); }
    var c = { t: col('t_s'), q: col('q_left_knee'), dq: col('dq_left_knee'), qr: col('q_ref_left_knee'),
              dqr: col('dq_ref_left_knee'), ff: col('tau_ff_sent_left_knee'), kp: col('kp_left_knee'), kd: col('kd_left_knee') };
    lines.forEach(function (line, i) {
      var f = line.split(',').map(parseFloat);
      if (!i) { t0 = f[c.t]; kp0 = f[c.kp]; kd0 = f[c.kd]; }
      t.push(f[c.t] - t0); q.push(f[c.q]); dq.push(f[c.dq]); qRef.push(f[c.qr]); dqRef.push(f[c.dqr]); tauFf.push(f[c.ff]);
    });
    fs = (t.length - 1) / t[t.length - 1];
    fcEl.value = root.dataset.cutoff || 9;
    zEl.max = Math.floor((t[t.length - 1] - ZOOM_W) * 20) / 20;
    zEl.value = root.dataset.zoomStart || 5.3;
    function reset() { kpEl.value = kp0; kdEl.value = kd0; draw(); }
    [kpEl, kdEl, fcEl, zEl].forEach(function (el) { el.addEventListener('input', draw); });
    btn.addEventListener('click', reset);
    svg.addEventListener('mousemove', hover);
    svg.addEventListener('mouseleave', hover);
    reset();
  });
})();
