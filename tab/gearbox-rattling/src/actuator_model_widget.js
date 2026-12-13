(function () {
  var root = document.getElementById('actuator-model-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  // Single-inertia actuator model with T-old feedback, driven by the recorded tau_ff, q_ref and qdot_ref:
  //   J*qddot(t) + Kd*qdot(t-T) + Kp*q(t-T) = tau_ff + Kp*q_ref + Kd*qdot_ref
  // Plotted against the measured left knee velocity: slow part, fast part, and the spectrum of the fast part.
  // Same model, solver and plots as the second window of test_actuator_high_frequency_instability_caused_by_delay.
  var CSV = root.dataset.src, J = parseFloat(root.dataset.inertia || 0.0251);
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)';
  // Only the colours of the other plots in this tab: the model in ink, the measurement in the light grey of the axes.
  var MEASURE = ARROW, MODEL = INK, ALARM_BG = '#f4f4f2', ALARM_INK = INK;
  var W = 680, X0 = 110, X1 = 620, PANEL_H = 110, GAP = 52, TOP = 54;
  var AXIS_T = TOP + 2 * PANEL_H + GAP + 14;           // time axis
  var F_TOP = AXIS_T + 78, F_BOT = F_TOP + PANEL_H;    // spectrum row
  var AXIS_F = F_BOT + 14, H = AXIS_F + 34, F_MAX = 100, NFFT = 8192, SHARE = 0.5, REACH = 1.5;

  function ctl(name, min, max, step, val) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
      '<span style="min-width:140px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="flex:1;max-width:320px">' +
      '<output style="min-width:88px;font-variant-numeric:tabular-nums"></output></label>';
  }
  root.innerHTML =
    '<div style="background:#f4f4f2;border:1px solid #d4d3ce;border-radius:8px;padding:8px 12px 4px;margin:0 0 12px">' +
      ctl('Kp', 0, 1000, 0.1, 0) +
      ctl('Kd', 0, 100, 0.001, 0) +
      '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
        '<span style="min-width:140px">Delay T</span>' +
        '<input type="number" min="0" max="1" step="0.01" value="' + (root.dataset.delayMs || 0) + '" style="width:80px;font:inherit">' +
        '<span>ms</span></label>' +
      ctl('Cutoff frequency', 1, 50, 1, root.dataset.cutoff || 9) +
    '</div>' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" style="display:block;background:white"></svg>';
  var ranges = root.querySelectorAll('input[type=range]'), outs = root.querySelectorAll('output');
  var kpEl = ranges[0], kdEl = ranges[1], cutEl = ranges[2], kpOut = outs[0], kdOut = outs[1], cutOut = outs[2];
  var delayEl = root.querySelector('input[type=number]'), svg = root.querySelector('svg');
  var t = [], q = [], qd = [], qRef = [], qdRef = [], tauFf = [], fs = 500;

  // ---- model -------------------------------------------------------------------------------------------------
  // Advanced on a 0.05 ms grid; the T-old feedback is read from the stored history on a straight line between grid
  // points; over one step the delayed feedback is a straight line between its end values, which makes the step exact.
  // Each step uses the command of the tick that holds at its middle. Before the first tick the joint sits at the start state.
  // When |q| > 1e3 rad or |qdot| > 1e5 rad/s the run stops and the rest is NaN (the model grows without bound).
  function simulate(kp, kd, delayS) {
    var h = 0.00005, stiff = kp / J, damp = kd / J, n = t.length;
    var dSteps = Math.max(delayS, 0) / h, whole = Math.floor(dSteps + 1e-9), part = Math.min(Math.max(dSteps - whole, 0), 1);
    if (part < 1e-9) part = 0;
    var near = 1 - part;
    var steps = Math.max(Math.ceil((t[n - 1] - t[0]) / h - 1e-9), 1);
    var force = new Float64Array(steps), tick = 0, k;
    for (k = 0; k < steps; k++) {
      var tm = t[0] + (k + 0.5) * h;
      while (tick + 1 < n && t[tick + 1] <= tm) tick++;
      force[k] = (tauFf[tick] + kp * qRef[tick] + kd * qdRef[tick]) / J;
    }
    var Q = new Float64Array(steps + 1), V = new Float64Array(steps + 1), F = new Float64Array(steps + 1);
    Q[0] = q[0]; V[0] = qd[0];
    F.fill(-(damp * V[0] + stiff * Q[0]));
    var hh = 0.5 * h, s6 = h * h / 6, s3 = h * h / 3, stop = steps + 1, f0 = F[0], a0, a1, v1, q1;
    if (whole === 0) {
      var den = 1 + near * (damp * hh + stiff * s6);
      for (k = 0; k < steps; k++) {
        a0 = force[k] + f0;
        a1 = (force[k] - near * (damp * (V[k] + hh * a0) + stiff * (Q[k] + h * V[k] + s3 * a0)) + part * F[k]) / den;
        v1 = V[k] + hh * (a0 + a1); q1 = Q[k] + h * V[k] + s6 * (2 * a0 + a1);
        if (!(Math.abs(v1) < 1e5 && Math.abs(q1) < 1e3)) { stop = k + 1; break; }
        Q[k + 1] = q1; V[k + 1] = v1;
        var fe = -(damp * v1 + stiff * q1);
        F[k + 1] = fe; f0 = near * fe + part * F[k];
      }
    } else {
      for (k = 0; k < steps; k++) {
        var j = k + 1 - whole, f1 = j >= 1 ? near * F[j] + part * F[j - 1] : F[0];
        a0 = force[k] + f0; a1 = force[k] + f1;
        v1 = V[k] + hh * (a0 + a1); q1 = Q[k] + h * V[k] + s6 * (2 * a0 + a1);
        if (!(Math.abs(v1) < 1e5 && Math.abs(q1) < 1e3)) { stop = k + 1; break; }
        Q[k + 1] = q1; V[k + 1] = v1;
        F[k + 1] = -(damp * v1 + stiff * q1); f0 = f1;
      }
    }
    // Read the grid back at the tick times.
    var out = new Array(n), lastT = t[0] + (stop - 1) * h;
    out[0] = qd[0];
    for (var i = 1; i < n; i++) {
      if (stop <= steps && t[i] > lastT) { out[i] = NaN; continue; }
      var x = (t[i] - t[0]) / h, g = Math.min(Math.floor(x), steps - 1), w = x - g;
      out[i] = V[g] + w * (V[g + 1] - V[g]);
    }
    return out;
  }

  // ---- signal tools (same recipes as the torque-split page) ----------------------------------------------------
  function lowpass(x, fc) {
    var k = Math.tan(Math.PI * fc / fs), qq = Math.SQRT1_2, n = 1 / (1 + k / qq + k * k);
    var b0 = k * k * n, b1 = 2 * b0, a1 = 2 * (k * k - 1) * n, a2 = (1 - k / qq + k * k) * n;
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
  function energyBand(pw, share) {
    var total = 0, i, j;
    for (i = 0; i < pw.length; i++) total += pw[i];
    var target = share * total, sum = 0, best = [0, pw.length - 1];
    for (i = 0, j = 0; j < pw.length; j++) {
      sum += pw[j];
      while (sum - pw[i] >= target) sum -= pw[i++];
      if (sum >= target && j - i < best[1] - best[0]) best = [i, j];
    }
    return best;
  }
  function spectrum(x) {
    var n = x.length, re = new Float64Array(NFFT), im = new Float64Array(NFFT), wsum = 0, i, j, k;
    for (i = 0; i < n; i++) {
      var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
      re[i] = x[i] * w; wsum += w;
    }
    for (i = 1, j = 0; i < NFFT; i++) {
      var bit = NFFT >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var tr = re[i]; re[i] = re[j]; re[j] = tr; }
    }
    for (var len = 2; len <= NFFT; len <<= 1) {
      var ang = -2 * Math.PI / len, half = len >> 1;
      for (i = 0; i < NFFT; i += len) {
        for (k = 0; k < half; k++) {
          var c = Math.cos(ang * k), sn = Math.sin(ang * k), a = i + k, b = a + half;
          var xr = re[b] * c - im[b] * sn, xi = re[b] * sn + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    var amp = [], pw = [];
    for (i = 0; i <= NFFT / 2; i++) {
      pw.push(re[i] * re[i] + im[i] * im[i]);
      if (i * fs / NFFT <= F_MAX) amp.push(2 * Math.hypot(re[i], im[i]) / wsum);
    }
    return { amp: amp, pw: pw };
  }
  function split(x, fc) {
    var slow = lowpass(x, fc), fast = x.map(function (v, i) { return v - slow[i]; });
    return { slow: slow, fast: fast, sp: spectrum(fast) };
  }

  // ---- drawing -----------------------------------------------------------------------------------------------
  function niceStep(span) {
    var p = Math.pow(10, Math.floor(Math.log10(span / 2))), m = span / 2 / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  function fmt(v) { return String(Math.round(v * 100) / 100).replace('-', '−'); }
  function range(a) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; }
  // Axis limits follow the measurement, and the model too, but at most REACH measured spans beyond it.
  function limits(meas, model) {
    var m = range(meas), lo = m[0], hi = m[1], span = hi - lo || 0.1;
    if (model) { var r = range(model); lo = Math.max(Math.min(lo, r[0]), m[0] - REACH * span); hi = Math.min(Math.max(hi, r[1]), m[1] + REACH * span); }
    var pad = 0.06 * (hi - lo); return [lo - pad, hi + pad];
  }
  function path(xs, ys, X, Y, color, width) {
    var d = '', pen = false;
    for (var k = 0; k < ys.length; k++) {
      if (!isFinite(ys[k])) { pen = false; continue; }
      var yy = Math.min(Math.max(Y(ys[k]), -2000), 4000);
      d += (pen ? ' L' : 'M') + X(xs[k]).toFixed(1) + ' ' + yy.toFixed(1); pen = true;
    }
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linejoin="round"/>';
  }
  function timePanel(i, title, meas, model, clip) {
    var top = TOP + i * (PANEL_H + GAP), bot = top + PANEL_H, lim = limits(meas, model), lo = lim[0], hi = lim[1], span = t[t.length - 1];
    function Y(v) { return bot - (v - lo) / (hi - lo) * PANEL_H; }
    function X(tt) { return X0 + tt / span * (X1 - X0); }
    var s = '<text x="' + (X0 + 4) + '" y="' + (top - 14) + '" font-size="14" fill="' + INK + '">' + title + '</text>';
    var step = niceStep(hi - lo);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), zero = Math.abs(g) < 1e-9;
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (zero ? '' : ' stroke-dasharray="2 4"') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (zero ? 'rad/s' : fmt(g)) + '</text>';
    }
    // Each panel clips to its own box, so a model that grows large stays inside its panel.
    var id = clip + i;
    s += '<clipPath id="' + id + '"><rect x="' + X0 + '" y="' + (top - 4) + '" width="' + (X1 - X0) + '" height="' + (PANEL_H + 8) + '"/></clipPath>';
    return s + '<g clip-path="url(#' + id + ')">' + path(t, meas, X, Y, MEASURE, 1.4) + (model ? path(t, model, X, Y, MODEL, 0.9) : '') + '</g>';
  }
  function legend() {
    var y = TOP - 14, x = X1;
    return '<line x1="' + (x - 150) + '" y1="' + (y - 4) + '" x2="' + (x - 130) + '" y2="' + (y - 4) + '" stroke="' + MEASURE + '" stroke-width="2.5"/>' +
      '<text x="' + (x - 125) + '" y="' + y + '" font-size="12" fill="' + MUTED + '">measured</text>' +
      '<line x1="' + (x - 58) + '" y1="' + (y - 4) + '" x2="' + (x - 38) + '" y2="' + (y - 4) + '" stroke="' + MODEL + '" stroke-width="2.5"/>' +
      '<text x="' + (x - 33) + '" y="' + y + '" font-size="12" fill="' + MUTED + '">model</text>';
  }

  var measured = null;
  function draw() {
    var kp = +kpEl.value, kd = +kdEl.value, fc = +cutEl.value;
    var T = Math.min(Math.max(parseFloat(delayEl.value) || 0, 0), 1);
    kpOut.textContent = kp.toFixed(1) + ' N·m/rad';
    kdOut.textContent = kd.toFixed(3) + ' N·m·s/rad';
    cutOut.textContent = fc + ' Hz';
    if (!measured || measured.fc !== fc) { measured = split(qd, fc); measured.fc = fc; measured.band = energyBand(measured.sp.pw, SHARE); }
    var v = simulate(kp, kd, 0.001 * T), bounded = v.every(isFinite), model = bounded ? split(v, fc) : null;
    var clipT = 'amC', mk = 'amA', span = t[t.length - 1];
    var s = '<defs><marker id="' + mk + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>' +
            '<clipPath id="amS"><rect x="' + X0 + '" y="' + F_TOP + '" width="' + (X1 - X0) + '" height="' + PANEL_H + '"/></clipPath></defs>' +
      legend() +
      timePanel(0, 'Slow velocity, below ' + fc + ' Hz', measured.slow, model && model.slow, clipT) +
      timePanel(1, 'Fast velocity, above ' + fc + ' Hz', measured.fast, model && model.fast, clipT) +
      '<line x1="' + X0 + '" y1="' + AXIS_T + '" x2="' + (X1 + 8) + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#' + mk + ')"/>' +
      '<text x="' + (X1 + 16) + '" y="' + (AXIS_T + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = 0; k <= span; k += 2) {
      s += '<text x="' + (X0 + k / span * (X1 - X0)).toFixed(1) + '" y="' + (AXIS_T + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }

    // Spectrum of the fast velocity; the shaded band holds 50 % of the measured fast velocity energy.
    var df = fs / NFFT, am = measured.sp.amp, top = range(am)[1] || 1;
    if (model) top = Math.min(Math.max(top, range(model.sp.amp)[1]), (1 + 2 * REACH) * top);
    top *= 1.25;
    function FX(f) { return X0 + f / F_MAX * (X1 - X0); }
    function FY(a) { return F_BOT - a / top * PANEL_H; }
    var fLo = measured.band[0] * df, fHi = measured.band[1] * df, freqs = am.map(function (_, i) { return i * df; });
    s += '<text x="' + (X0 + 4) + '" y="' + (F_TOP - 14) + '" font-size="14" fill="' + INK + '">Spectrum of the fast velocity</text>' +
         '<rect x="' + FX(fLo).toFixed(1) + '" y="' + F_TOP + '" width="' + Math.max(1, FX(Math.min(fHi, F_MAX)) - FX(fLo)).toFixed(1) + '" height="' + PANEL_H + '" fill="' + MUTED + '" opacity="0.12"/>';
    var step = niceStep(top);
    for (var g = 0; g <= top + 1e-9; g += step) {
      var gy = FY(g).toFixed(1);
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (g ? ' stroke-dasharray="2 4"' : '') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (g ? fmt(g) : 'rad/s') + '</text>';
    }
    s += '<g clip-path="url(#amS)">' + path(freqs, am, function (f) { return FX(f); }, FY, MEASURE, 1.4) +
         (model ? path(freqs, model.sp.amp, function (f) { return FX(f); }, FY, MODEL, 0.9) : '') + '</g>';
    var xr = FX(Math.min(fHi, F_MAX)), text = Math.round(fLo) + ' to ' + Math.round(fHi) + ' Hz holds 50 % of the measured fast velocity energy';
    s += '<text x="' + (xr + 8).toFixed(1) + '" y="' + (F_TOP + 14) + '" font-size="12" fill="' + INK + '" stroke="white" stroke-width="3" paint-order="stroke">' + text + '</text>' +
         '<line x1="' + X0 + '" y1="' + AXIS_F + '" x2="' + (X1 + 8) + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#' + mk + ')"/>' +
         '<text x="' + (X1 + 16) + '" y="' + (AXIS_F + 4) + '" font-size="12" fill="' + MUTED + '">f (Hz)</text>';
    for (k = 0; k <= F_MAX; k += 20) {
      s += '<text x="' + FX(k).toFixed(1) + '" y="' + (AXIS_F + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }
    if (!bounded) {
      var bx = (X0 + X1) / 2, by = TOP + PANEL_H / 2;
      s += '<rect x="' + (bx - 230) + '" y="' + (by - 16) + '" width="460" height="30" rx="6" fill="' + ALARM_BG + '" stroke="' + MUTED + '"/>' +
           '<text x="' + bx + '" y="' + (by + 4) + '" text-anchor="middle" font-size="13" fill="' + ALARM_INK + '">The model grows without bound at these settings.</text>';
    }
    svg.innerHTML = s;
  }

  fetch(CSV).then(function (r) { return r.text(); }).then(function (txt) {
    var lines = txt.trim().split(/\r?\n/), head = lines[0].split(','), col = {};   // the file may have Windows line ends
    head.forEach(function (name, i) { col[name] = i; });
    var t0 = null, kp0 = null, kd0 = null;
    lines.slice(1).forEach(function (line) {
      var c = line.split(','), tt = parseFloat(c[col.t_s]);
      if (t0 === null) { t0 = tt; kp0 = parseFloat(c[col.kp_left_knee]); kd0 = parseFloat(c[col.kd_left_knee]); }
      t.push(tt - t0); q.push(parseFloat(c[col.q_left_knee])); qd.push(parseFloat(c[col.dq_left_knee]));
      qRef.push(parseFloat(c[col.q_ref_left_knee])); qdRef.push(parseFloat(c[col.dq_ref_left_knee]));
      tauFf.push(parseFloat(c[col.tau_ff_sent_left_knee]));
    });
    var dts = []; for (var i = 1; i < t.length; i++) dts.push(t[i] - t[i - 1]);
    dts.sort(function (a, b) { return a - b; }); fs = 1 / dts[dts.length >> 1];     // median tick, as in the study's code
    kpEl.value = root.dataset.kp || kp0; kdEl.value = root.dataset.kd || kd0;     // start at the recorded gains
    [kpEl, kdEl, cutEl, delayEl].forEach(function (el) { el.addEventListener('input', draw); });
    // Preset buttons anywhere on the page set the controls to their values:
    //   <button class="actuator-model-preset" data-kp="1000" data-kd="100" data-delay-ms="0" data-cutoff="9">...</button>
    Array.prototype.forEach.call(document.querySelectorAll('.actuator-model-preset'), function (b) {
      b.type = 'button';
      b.style.cssText = 'font:inherit;padding:4px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:white;cursor:pointer;white-space:nowrap';
      b.addEventListener('click', function () {
        if (b.dataset.kp !== undefined) kpEl.value = b.dataset.kp;
        if (b.dataset.kd !== undefined) kdEl.value = b.dataset.kd;
        if (b.dataset.delayMs !== undefined) delayEl.value = b.dataset.delayMs;
        if (b.dataset.cutoff !== undefined) cutEl.value = b.dataset.cutoff;
        draw();
      });
    });
    draw();
  });
})();
