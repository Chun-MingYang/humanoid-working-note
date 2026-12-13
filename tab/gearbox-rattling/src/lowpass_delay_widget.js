(function () {
  var root = document.getElementById('lowpass-delay-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  // The recorded tau_ff, its zero-lag low pass (reference, no delay) and its real-time low pass (what the motor would get),
  // both second-order Butterworth at the same cutoff, with a bracket at each clear peak and valley showing how late the
  // real-time curve is. Same filters and delay markers as the third window of test_actuator_rattle_low_pass_tau_ff_study,
  // with the second-order Butterworth only.
  var CSV = root.dataset.src;
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)', RAW = 'rgb(190,189,184)';
  var W = 680, X0 = 60, X1 = 640, TOP = 70, PANEL_H = 300, BOT = TOP + PANEL_H, AXIS_T = BOT + 16, H = AXIS_T + 34;
  var CLEAR_SWING = 0.08, MARK_OFFSET = 0.035, MOST_LABELS = 40;

  root.innerHTML =
    '<div style="background:#f4f4f2;border:1px solid #d4d3ce;border-radius:8px;padding:8px 12px 4px;margin:0 0 12px">' +
      '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
        '<span style="min-width:140px">Cutoff frequency</span>' +
        '<input type="range" min="1" max="50" step="0.01" value="' + (root.dataset.cutoff || 2.46) + '" style="flex:1;max-width:320px">' +
        '<output style="min-width:60px;font-variant-numeric:tabular-nums"></output></label>' +
      '<div class="lp-note" style="font-size:0.9em;color:' + MUTED + ';margin:2px 0 4px"></div>' +
    '</div>' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" style="display:block;background:white"></svg>';
  var cutEl = root.querySelector('input'), cutOut = root.querySelector('output'), note = root.querySelector('.lp-note'), svg = root.querySelector('svg');
  var t = [], tau = [], fs = 500;

  // Second-order Butterworth low pass. One forward pass = real time (it only uses past samples, so it lags);
  // forward and then backward = zero lag (needs the whole recording, so it cannot run on the robot).
  function coefficients(fc) {
    var k = Math.tan(Math.PI * fc / fs), n = 1 / (1 + Math.SQRT2 * k + k * k);
    var b0 = k * k * n;
    return { b0: b0, b1: 2 * b0, a1: 2 * (k * k - 1) * n, a2: (1 - Math.SQRT2 * k + k * k) * n };
  }
  function pass(u, c) {
    var y = new Array(u.length), x1 = u[0], x2 = u[0], y1 = u[0], y2 = u[0];
    for (var i = 0; i < u.length; i++) {
      var v = c.b0 * u[i] + c.b1 * x1 + c.b0 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = u[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return y;
  }
  function realTime(x, fc) { return fc >= 0.5 * fs ? x.slice() : pass(x, coefficients(fc)); }
  function zeroLag(x, fc) { var c = coefficients(fc); return pass(pass(x, c).reverse(), c).reverse(); }

  // A peak or valley is "clear" when the curve moves away from it by at least `swing` on both sides.
  function clearPoints(s, swing) {
    var pts = [], want = null, hi = s[0], lo = s[0], hiAt = 0, loAt = 0;
    for (var i = 0; i < s.length; i++) {
      var v = s[i];
      if (v > hi) { hi = v; hiAt = i; }
      if (v < lo) { lo = v; loAt = i; }
      if (want !== 'valley' && v < hi - swing) { if (hiAt > 0) pts.push([hiAt, true]); lo = v; loAt = i; want = 'valley'; }
      else if (want !== 'peak' && v > lo + swing) { if (loAt > 0) pts.push([loAt, false]); hi = v; hiAt = i; want = 'peak'; }
    }
    return pts;
  }
  // For each clear peak (valley) of the reference, the first clear peak (valley) of the delayed curve at or after it,
  // before the next reference peak (valley), and no later than `longest` seconds.
  function delays(ref, del, swing, longest) {
    var rp = clearPoints(ref, swing), dp = clearPoints(del, swing), out = [];
    rp.forEach(function (p, n) {
      var next = t.length;
      for (var m = n + 1; m < rp.length; m++) if (rp[m][1] === p[1]) { next = rp[m][0]; break; }
      for (var j = 0; j < dp.length; j++) {
        var d = dp[j];
        if (d[1] !== p[1] || d[0] < p[0]) continue;
        if (d[0] < next && t[d[0]] - t[p[0]] <= longest)
          out.push({ t0: t[p[0]], v0: ref[p[0]], t1: t[d[0]], v1: del[d[0]], peak: p[1], ms: 1000 * (t[d[0]] - t[p[0]]) });
        break;
      }
    });
    return out;
  }

  function niceStep(span) {
    var p = Math.pow(10, Math.floor(Math.log10(span / 2))), m = span / 2 / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  function fmt(v) { return String(Math.round(v * 100) / 100).replace('-', '−'); }
  function path(y, X, Y) {
    var d = '';
    for (var k = 0; k < y.length; k++) d += (k ? ' L' : 'M') + X(t[k]).toFixed(1) + ' ' + Y(y[k]).toFixed(1);
    return d;
  }
  function legend() {
    var y = TOP - 30, items = [
      ['recorded tau_ff', '<line x1="0" y1="-4" x2="20" y2="-4" stroke="' + RAW + '" stroke-width="2"/>'],
      ['zero-lag low pass', '<line x1="0" y1="-4" x2="20" y2="-4" stroke="' + MUTED + '" stroke-width="2.5"/>'],
      ['real-time low pass', '<line x1="0" y1="-4" x2="20" y2="-4" stroke="' + INK + '" stroke-width="2" stroke-dasharray="5 3"/>'],
      ['delay', '<path d="M2 -9v10M2 -4H18M18 -9v10" fill="none" stroke="' + INK + '" stroke-width="1.3"/>']
    ], x = X0 + 4, s = '';
    items.forEach(function (it) {
      s += '<g transform="translate(' + x + ' ' + y + ')">' + it[1] +
           '<text x="26" y="0" font-size="12" fill="' + MUTED + '">' + it[0] + '</text></g>';
      x += 26 + it[0].length * 6.4 + 18;
    });
    return s;
  }

  function draw() {
    var fc = +cutEl.value;
    cutOut.textContent = fc.toFixed(2) + ' Hz';
    var rt = realTime(tau, fc), zl = zeroLag(tau, fc), span = t[t.length - 1];
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < tau.length; i++) { if (tau[i] < lo) lo = tau[i]; if (tau[i] > hi) hi = tau[i]; }
    var range = hi - lo || 1, longest = 7.5 / (2 * Math.PI * fc) + 4 / fs;
    var marks = delays(zl, rt, CLEAR_SWING * range, longest);
    lo -= 0.10 * range; hi += 0.10 * range;     // room for the brackets and their labels
    function X(tt) { return X0 + tt / span * (X1 - X0); }
    function Y(v) { return BOT - (v - lo) / (hi - lo) * PANEL_H; }

    var s = '<defs><marker id="lpA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>' +
            '<clipPath id="lpC"><rect x="' + X0 + '" y="' + TOP + '" width="' + (X1 - X0) + '" height="' + PANEL_H + '"/></clipPath></defs>' +
      '<text x="' + (X0 + 4) + '" y="' + (TOP - 50) + '" font-size="14" fill="' + INK + '">Feed-forward torque before and after the low pass, left knee</text>' +
      legend();
    var step = niceStep(hi - lo);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), zero = Math.abs(g) < 1e-9;
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (zero ? '' : ' stroke-dasharray="2 4"') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (zero ? 'N·m' : fmt(g)) + '</text>';
    }
    s += '<g clip-path="url(#lpC)">' +
         '<path d="' + path(tau, X, Y) + '" fill="none" stroke="' + RAW + '" stroke-width="0.8" stroke-linejoin="round"/>' +
         '<path d="' + path(zl, X, Y) + '" fill="none" stroke="' + MUTED + '" stroke-width="2" stroke-linejoin="round"/>' +
         '<path d="' + path(rt, X, Y) + '" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-dasharray="5 3" stroke-linejoin="round"/></g>';

    // Delay brackets: above each peak, below each valley, from the zero-lag extreme to the real-time one.
    var off = MARK_OFFSET * range, showLabels = marks.length <= MOST_LABELS;
    marks.forEach(function (m) {
      var y = m.peak ? Math.max(m.v0, m.v1) + off : Math.min(m.v0, m.v1) - off, py = Y(y), x0 = X(m.t0), x1 = X(m.t1);
      s += '<path d="M' + x0.toFixed(1) + ' ' + (py - 5).toFixed(1) + 'v10M' + x0.toFixed(1) + ' ' + py.toFixed(1) + 'H' + x1.toFixed(1) +
           'M' + x1.toFixed(1) + ' ' + (py - 5).toFixed(1) + 'v10" fill="none" stroke="' + INK + '" stroke-width="1.2"/>';
      if (showLabels) {
        s += '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="' + (m.peak ? py - 9 : py + 17).toFixed(1) + '" text-anchor="middle" font-size="10" fill="' + INK +
             '" stroke="white" stroke-width="3" paint-order="stroke">' + Math.round(m.ms) + ' ms</text>';
      }
    });

    s += '<line x1="' + X0 + '" y1="' + AXIS_T + '" x2="' + (X1 + 8) + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#lpA)"/>' +
         '<text x="' + (X1 + 12) + '" y="' + (AXIS_T + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = 0; k <= span; k += 2) {
      s += '<text x="' + X(k).toFixed(1) + '" y="' + (AXIS_T + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }
    svg.innerHTML = s;

    if (!marks.length) { note.textContent = 'No clear peak or valley with a match at this cutoff.'; return; }
    var ms = marks.map(function (m) { return m.ms; }).sort(function (a, b) { return a - b; });
    var mid = ms.length % 2 ? ms[(ms.length - 1) / 2] : (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2;
    note.textContent = marks.length + ' delay markers: ' + Math.round(ms[0]) + ' to ' + Math.round(ms[ms.length - 1]) +
      ' ms, middle value ' + Math.round(mid) + ' ms.' + (showLabels ? '' : ' (Labels are hidden above ' + MOST_LABELS + ' markers.)');
  }

  fetch(CSV).then(function (r) { return r.text(); }).then(function (txt) {
    var lines = txt.trim().split(/\r?\n/), col = {};   // the file may have Windows line ends
    lines[0].split(',').forEach(function (name, i) { col[name] = i; });
    var t0 = null;
    lines.slice(1).forEach(function (line) {
      var c = line.split(','), tt = parseFloat(c[col.t_s]);
      if (t0 === null) t0 = tt;
      t.push(tt - t0); tau.push(parseFloat(c[col.tau_ff_sent_left_knee]));
    });
    fs = (t.length - 1) / t[t.length - 1];   // mean tick, as in the study's code
    cutEl.addEventListener('input', draw);
    draw();
  });
})();
