(function () {
  var root = document.getElementById('mpc-lowpass-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  // Simplified problem: one rotating inertia, J*qddot = u_ff + u_pd, tracked with a receding-horizon MPC (50 Hz) plus a
  // PD loop (500 Hz). A 17.5 Hz ripple is added to the MPC torque to make it jagged. Two closed loops are simulated with
  // the same settings: one sends the jagged torque as it is, the other sends it through a real-time second-order
  // Butterworth low pass. Each loop runs its own MPC from its own state. Synthetic simulation, not hardware data.
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)', REF = 'rgb(170,168,162)';
  var C_RAW = 'rgb(137,135,129)', C_LP = INK;
  var J = 0.25, FS = 500, DT = 1 / FS, DUR = 5, N = FS * DUR, H = 0.02, NH = 20, EVERY = 10, ITERS = 120;
  var QW = 180, VW = 1.2, RW = 0.015, UMAX = 35, F_RIPPLE = 17.5;
  var FAST = [15, 20], SLOW = [0.5, 5], F_MAX = 25;
  var W = 680, X0 = 70, X1 = 630, PANEL_H = 84, GAP = 44, TOP = 46;
  var ROWS = 6, AXIS_T = TOP + ROWS * PANEL_H + (ROWS - 1) * GAP + 12;
  var F_TOP = AXIS_T + 74, F_BOT = F_TOP + PANEL_H, AXIS_F = F_BOT + 12, HH = AXIS_F + 34;
  var DEFAULTS = [2, 35, 3.5, 3, 65], show = 'both';    // 'both', or 'unfiltered' to hide the filtered curves

  function ctl(name, min, max, step, val) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
      '<span style="min-width:170px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="flex:1;max-width:300px">' +
      '<output style="min-width:64px;font-variant-numeric:tabular-nums"></output></label>';
  }
  root.innerHTML =
    '<div style="background:#f4f4f2;border:1px solid #d4d3ce;border-radius:8px;padding:8px 12px 6px;margin:0 0 12px">' +
      ctl('Cutoff frequency', 1, 30, 0.5, DEFAULTS[0]) + ctl('Kp', 0, 100, 5, DEFAULTS[1]) + ctl('Kd', 0, 20, 0.5, DEFAULTS[2]) +
      ctl('Jagged torque amplitude', 0, 10, 0.5, DEFAULTS[3]) + ctl('Reference irregularity', 0, 100, 5, DEFAULTS[4]) +
      '<button type="button" style="font:inherit;padding:3px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:white;cursor:pointer;margin:2px 0">Reset</button>' +
    '</div>' +
    '<div class="mpc-sum" style="display:flex;flex-wrap:wrap;gap:12px;margin:0 0 10px"></div>' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + HH + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" style="display:block;background:white"></svg>' +
    '<p style="font-size:0.85em;color:' + MUTED + ';margin:8px 0 0">MPC frequency: 50 Hz. PD frequency: 500 Hz. MPC prediction horizon: 400 ms. ' +
      'Filter: second-order Butterworth.</p>';
  var inputs = root.querySelectorAll('input'), outs = root.querySelectorAll('output');
  var sumEl = root.querySelector('.mpc-sum'), svg = root.querySelector('svg'), resetBtn = root.querySelector('button');

  // ---- reference -----------------------------------------------------------------------------------------------
  var PARTS = [[0.035, 0.8, 0.5], [0.025, 1.4, 1.7], [0.016, 2.8, 0.8], [0.009, 3.6, 2.3]];
  function ref(t, irr) {
    var w = 2 * Math.PI * 2, q = 0.08 * Math.sin(w * t), v = 0.08 * w * Math.cos(w * t);
    for (var i = 0; i < PARTS.length; i++) {
      var p = PARTS[i], wi = 2 * Math.PI * p[1];
      q += irr * p[0] * Math.sin(wi * t + p[2]); v += irr * p[0] * wi * Math.cos(wi * t + p[2]);
    }
    return [q, v];
  }

  // ---- MPC: box-constrained quadratic program, accelerated projected gradient (FISTA), warm started ------------
  // Prediction model (h = 20 ms): q+ = q + h*v + 0.5*h^2*u/J,  v+ = v + h*u/J.  It knows nothing of the PD loop or the filter.
  var BQ = 0.5 * H * H / J, BV = H / J;
  // gradient of  sum_{i=1..NH} QW*(q_i - qr_i)^2 + VW*(v_i - vr_i)^2 + RW*u_{i-1}^2  by one forward and one backward sweep
  function gradient(u, q0, v0, qr, vr, g) {
    var q = q0, v = v0, eq = new Float64Array(NH), ev = new Float64Array(NH), i;
    for (i = 0; i < NH; i++) { q = q + H * v + BQ * u[i]; v = v + BV * u[i]; eq[i] = 2 * QW * (q - qr[i]); ev[i] = 2 * VW * (v - vr[i]); }
    var lq = 0, lv = 0;
    for (i = NH - 1; i >= 0; i--) { lq += eq[i]; lv += ev[i]; g[i] = 2 * RW * u[i] + BQ * lq + BV * lv; lv += H * lq; }
  }
  // Lipschitz constant of the gradient: largest eigenvalue of the (constant) Hessian, by power iteration.
  var LIP = (function () {
    var x = new Float64Array(NH).fill(1), g = new Float64Array(NH), z = new Float64Array(NH), lam = 1;
    for (var k = 0; k < 200; k++) {
      gradient(x, 0, 0, z, z, g);
      var n = 0, i; for (i = 0; i < NH; i++) n += g[i] * g[i];
      lam = Math.sqrt(n); for (i = 0; i < NH; i++) x[i] = g[i] / lam;
    }
    return lam * 1.02;
  })();
  function solveMpc(u, q0, v0, qr, vr) {
    var y = Float64Array.from(u), g = new Float64Array(NH), un = new Float64Array(NH), tk = 1, i;
    for (var it = 0; it < ITERS; it++) {
      gradient(y, q0, v0, qr, vr, g);
      for (i = 0; i < NH; i++) un[i] = Math.min(UMAX, Math.max(-UMAX, y[i] - g[i] / LIP));
      var tn = 0.5 * (1 + Math.sqrt(1 + 4 * tk * tk)), b = (tk - 1) / tn;
      for (i = 0; i < NH; i++) { y[i] = un[i] + b * (un[i] - u[i]); u[i] = un[i]; }
      tk = tn;
    }
  }

  // ---- closed loop ---------------------------------------------------------------------------------------------
  function simulate(filtered, fc, kp, kd, amp, irr) {
    var r0 = ref(0, irr), q = r0[0], v = r0[1], u = new Float64Array(NH), umpc = 0;
    var k = Math.tan(Math.PI * fc / FS), nn = 1 / (1 + Math.SQRT2 * k + k * k);
    var b0 = k * k * nn, b1 = 2 * b0, a1 = 2 * (k * k - 1) * nn, a2 = (1 - Math.SQRT2 * k + k * k) * nn;
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0, started = false;
    var out = { q: new Float64Array(N), v: new Float64Array(N), uff: new Float64Array(N) };
    var qr = new Float64Array(NH), vr = new Float64Array(NH);
    for (var n = 0; n < N; n++) {
      var t = n * DT, r = ref(t, irr);
      if (n % EVERY === 0) {                                  // MPC update: shift the last plan, solve, keep the first input
        for (var i = 0; i < NH - 1; i++) u[i] = u[i + 1];
        for (i = 0; i < NH; i++) { var rr = ref(t + (i + 1) * H, irr); qr[i] = rr[0]; vr[i] = rr[1]; }
        solveMpc(u, q, v, qr, vr); umpc = u[0];
      }
      var raw = umpc + amp * Math.sin(2 * Math.PI * F_RIPPLE * t), uff = raw;
      if (filtered) {                                          // real-time (causal) second-order Butterworth on u_ff only
        if (!started) { x1 = x2 = y1 = y2 = raw; started = true; }
        uff = b0 * raw + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = raw; y2 = y1; y1 = uff;
      }
      var ucmd = uff + kp * (r[0] - q) + kd * (r[1] - v);
      out.q[n] = q; out.v[n] = v; out.uff[n] = uff;
      q += DT * v + 0.5 * DT * DT * ucmd / J; v += DT * ucmd / J;
    }
    return out;
  }

  // ---- Fourier tools: discrete Fourier transform of the 5 s record, bins 0.2 Hz apart ---------------------------
  var COS = new Float64Array(N), SIN = new Float64Array(N);
  for (var i0 = 0; i0 < N; i0++) { COS[i0] = Math.cos(2 * Math.PI * i0 / N); SIN[i0] = Math.sin(2 * Math.PI * i0 / N); }
  function bin(x, m) { var re = 0, im = 0; for (var n = 0; n < N; n++) { var j = (m * n) % N; re += x[n] * COS[j]; im -= x[n] * SIN[j]; } return [re, im]; }
  function band(x, lo, hi) {                                   // keep only the bins inside [lo, hi] Hz and rebuild the signal
    var y = new Float64Array(N), m0 = Math.ceil(lo * DUR - 1e-9), m1 = Math.floor(hi * DUR + 1e-9);
    for (var m = m0; m <= m1; m++) {
      var c = bin(x, m), re = 2 * c[0] / N, im = 2 * c[1] / N;
      for (var n = 0; n < N; n++) { var j = (m * n) % N; y[n] += re * COS[j] - im * SIN[j]; }
    }
    return y;
  }
  function spectrum(x) { var a = []; for (var m = 0; m <= F_MAX * DUR; m++) { var c = bin(x, m); a.push((m ? 2 : 1) * Math.hypot(c[0], c[1]) / N); } return a; }
  function rms(x) { var s = 0; for (var n = 0; n < N; n++) s += x[n] * x[n]; return Math.sqrt(s / N); }

  // ---- drawing -------------------------------------------------------------------------------------------------
  function niceStep(span) { var p = Math.pow(10, Math.floor(Math.log10(span / 2))), m = span / 2 / p; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; }
  function fmt(v) { return String(Math.round(v * 1000) / 1000).replace('-', '−'); }
  function sig(v) { return v === 0 ? '0' : Number(v.toPrecision(3)).toString(); }
  function panel(i, title, unit, curves) {                     // curves: [[data, colour, width, dash], ...] drawn in order
    var top = TOP + i * (PANEL_H + GAP), bot = top + PANEL_H, lo = Infinity, hi = -Infinity, c, n;
    for (c = 0; c < curves.length; c++) for (n = 0; n < N; n++) { var v = curves[c][0][n]; if (v < lo) lo = v; if (v > hi) hi = v; }
    lo = Math.min(lo, 0); hi = Math.max(hi, 0); if (hi - lo < 1e-9) { lo = -1; hi = 1; }
    var pad = 0.06 * (hi - lo); lo -= pad; hi += pad;
    function Y(v) { return bot - (v - lo) / (hi - lo) * PANEL_H; }
    var s = '<text x="' + (X0 + 4) + '" y="' + (top - 12) + '" font-size="14" fill="' + INK + '">' + title + '</text>', step = niceStep(hi - lo);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), zero = Math.abs(g) < 1e-9;
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (zero ? '' : ' stroke-dasharray="2 4"') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (zero ? unit : fmt(g)) + '</text>';
    }
    for (c = 0; c < curves.length; c++) {
      var d = '';
      for (n = 0; n < N; n += 2) d += (n ? ' L' : 'M') + (X0 + n / (N - 1) * (X1 - X0)).toFixed(1) + ' ' + Y(curves[c][0][n]).toFixed(1);
      s += '<path d="' + d + '" fill="none" stroke="' + curves[c][1] + '" stroke-width="' + curves[c][2] + '"' + (curves[c][3] ? ' stroke-dasharray="' + curves[c][3] + '"' : '') + ' stroke-linejoin="round"/>';
    }
    return s;
  }
  function legend() {
    var y = 16, x = X0 + 4, s = '', items = [['Unfiltered MPC', C_RAW, 2, ''], ['Filtered MPC', C_LP, 2, ''], ['Reference', REF, 2, '5 3']];
    items.forEach(function (it) {
      s += '<line x1="' + x + '" y1="' + (y - 4) + '" x2="' + (x + 22) + '" y2="' + (y - 4) + '" stroke="' + it[1] + '" stroke-width="' + it[2] + '"' + (it[3] ? ' stroke-dasharray="' + it[3] + '"' : '') + '/>' +
           '<text x="' + (x + 28) + '" y="' + y + '" font-size="12" fill="' + MUTED + '">' + it[0] + '</text>';
      x += 28 + it[0].length * 6.6 + 22;
    });
    return s;
  }
  function card(title, a, b, unit) {
    var pct = a > 0 ? (b / a - 1) * 100 : NaN;
    return '<div style="flex:1 1 260px;border:1px solid #d4d3ce;border-radius:8px;padding:8px 12px">' +
      '<div style="font-size:0.9em;color:' + MUTED + '">' + title + '</div>' +
      '<div style="font-variant-numeric:tabular-nums">Unfiltered ' + sig(a) + ' ' + unit + ' → filtered ' + sig(b) + ' ' + unit + '</div>' +
      '<div style="font-size:1.25em;font-weight:bold">' + (isFinite(pct) ? (pct >= 0 ? '+' : '−') + Math.abs(pct).toFixed(0) + ' %' : 'n/a') + '</div></div>';
  }

  function draw() {
    var fc = +inputs[0].value, kp = +inputs[1].value, kd = +inputs[2].value, amp = +inputs[3].value, irr = +inputs[4].value / 100;
    outs[0].textContent = fc.toFixed(1) + ' Hz'; outs[1].textContent = kp; outs[2].textContent = kd.toFixed(1);
    outs[3].textContent = amp.toFixed(1) + ' N·m'; outs[4].textContent = Math.round(irr * 100) + ' %';
    var A = simulate(false, fc, kp, kd, amp, irr), B = simulate(true, fc, kp, kd, amp, irr);
    var qr = new Float64Array(N), vr = new Float64Array(N), eA = new Float64Array(N), eB = new Float64Array(N), n;
    for (n = 0; n < N; n++) { var r = ref(n * DT, irr); qr[n] = r[0]; vr[n] = r[1]; eA[n] = A.v[n] - vr[n]; eB[n] = B.v[n] - vr[n]; }
    var fA = band(A.v, FAST[0], FAST[1]), fB = band(B.v, FAST[0], FAST[1]);
    var sA = band(A.v, SLOW[0], SLOW[1]), sB = band(B.v, SLOW[0], SLOW[1]), sR = band(vr, SLOW[0], SLOW[1]);
    var seA = band(eA, SLOW[0], SLOW[1]), seB = band(eB, SLOW[0], SLOW[1]);
    sumEl.innerHTML = card('Fast velocity RMS (15 to 20 Hz)', rms(fA), rms(fB), 'rad/s') +
                      card('Slow velocity tracking error RMS (0.5 to 5 Hz)', rms(seA), rms(seB), 'rad/s');
    root.dataset.result = JSON.stringify({ fast: [rms(fA), rms(fB)], slowErr: [rms(seA), rms(seB)] });

    var R_ = [null, REF, 1.4, '5 3'];
    function three(a, b, r) { var c = []; if (r) c.push([r, REF, 1.4, '5 3']); c.push([a, C_RAW, 1.1, '']); if (show === 'both') c.push([b, C_LP, 1.1, '']); return c; }
    var s = '<defs><marker id="mpA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>' + legend() +
      panel(0, 'MPC feed-forward torque', 'N·m', three(A.uff, B.uff)) +
      panel(1, 'Position', 'rad', three(A.q, B.q, qr)) +
      panel(2, 'Velocity', 'rad/s', three(A.v, B.v, vr)) +
      panel(3, 'Fast velocity, 15 to 20 Hz', 'rad/s', three(fA, fB)) +
      panel(4, 'Slow velocity, 0.5 to 5 Hz', 'rad/s', three(sA, sB, sR)) +
      panel(5, 'Velocity tracking error', 'rad/s', three(eA, eB)) +
      '<line x1="' + X0 + '" y1="' + AXIS_T + '" x2="' + (X1 + 8) + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#mpA)"/>' +
      '<text x="' + (X1 + 14) + '" y="' + (AXIS_T + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = 0; k <= DUR; k++) s += '<text x="' + (X0 + k / DUR * (X1 - X0)).toFixed(1) + '" y="' + (AXIS_T + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';

    // spectrum of the velocity tracking error, with the slow and fast bands shaded
    var spA = spectrum(eA), spB = spectrum(eB), top = 1e-9;
    for (n = 1; n < spA.length; n++) top = Math.max(top, spA[n], show === 'both' ? spB[n] : 0);
    top *= 1.25;
    function FX(f) { return X0 + f / F_MAX * (X1 - X0); }
    function FY(a) { return F_BOT - Math.min(a, top) / top * PANEL_H; }
    s += '<text x="' + (X0 + 4) + '" y="' + (F_TOP - 12) + '" font-size="14" fill="' + INK + '">Spectrum of the velocity tracking error</text>';
    [[SLOW, 'slow band'], [FAST, 'fast band']].forEach(function (b) {
      s += '<rect x="' + FX(b[0][0]).toFixed(1) + '" y="' + F_TOP + '" width="' + (FX(b[0][1]) - FX(b[0][0])).toFixed(1) + '" height="' + PANEL_H + '" fill="' + MUTED + '" opacity="0.12"/>' +
           '<text x="' + ((FX(b[0][0]) + FX(b[0][1])) / 2).toFixed(1) + '" y="' + (F_TOP + 13) + '" text-anchor="middle" font-size="11" fill="' + MUTED + '">' + b[1] + '</text>';
    });
    var step = niceStep(top);
    for (var g = 0; g <= top + 1e-9; g += step) {
      var gy = FY(g).toFixed(1);
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (g ? ' stroke-dasharray="2 4"' : '') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (g ? fmt(g) : 'rad/s') + '</text>';
    }
    (show === 'both' ? [[spA, C_RAW], [spB, C_LP]] : [[spA, C_RAW]]).forEach(function (c) {
      var d = '';
      for (var m = 0; m < c[0].length; m++) d += (m ? ' L' : 'M') + FX(m / DUR).toFixed(1) + ' ' + FY(c[0][m]).toFixed(1);
      s += '<path d="' + d + '" fill="none" stroke="' + c[1] + '" stroke-width="1.2" stroke-linejoin="round"/>';
    });
    s += '<line x1="' + X0 + '" y1="' + AXIS_F + '" x2="' + (X1 + 8) + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#mpA)"/>' +
         '<text x="' + (X1 + 14) + '" y="' + (AXIS_F + 4) + '" font-size="12" fill="' + MUTED + '">f (Hz)</text>';
    for (k = 0; k <= F_MAX; k += 5) s += '<text x="' + FX(k).toFixed(1) + '" y="' + (AXIS_F + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    svg.innerHTML = s;
  }

  Array.prototype.forEach.call(inputs, function (el) { el.addEventListener('input', draw); });
  resetBtn.addEventListener('click', function () { for (var i = 0; i < inputs.length; i++) inputs[i].value = DEFAULTS[i]; show = 'both'; draw(); });
  // Preset buttons anywhere on the page choose which curves are shown:
  //   <button class="mpc-lowpass-preset" data-show="unfiltered">Filter off</button>   (data-show="both" shows the filtered curves too)
  function wirePresets() {      // the buttons sit below this script in the page, so wire them once the page has loaded
    Array.prototype.forEach.call(document.querySelectorAll('.mpc-lowpass-preset'), function (b) {
      b.type = 'button';
      b.style.cssText = 'font:inherit;padding:4px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:white;cursor:pointer;white-space:nowrap;min-width:92px';
      b.addEventListener('click', function () { show = b.dataset.show === 'unfiltered' ? 'unfiltered' : 'both'; draw(); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wirePresets); else wirePresets();
  draw();
})();
