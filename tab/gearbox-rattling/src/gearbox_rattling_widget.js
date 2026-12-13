(function () {
  var root = document.getElementById('gearbox-rattling-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  // Torque (left column) and velocity (right column) of the left knee, split into slow and fast
  // parts with one shared cutoff, plus the spectrum of each fast part.
  var CSV = root.dataset.src;
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)';
  var W = 440, X0 = 60, X1 = 386, PANEL_H = 80, GAP = 46, TOP = 50;
  var AXIS_T = TOP + 3 * PANEL_H + 2 * GAP + 12;      // time axis
  var F_TOP = AXIS_T + 72, F_BOT = F_TOP + PANEL_H;   // spectrum row
  var AXIS_F = F_BOT + 12, H = AXIS_F + 34, F_MAX = 100, NFFT = 8192;
  var COLS = [
    { name: 'torque', unit: 'N·m', digits: 1 },
    { name: 'velocity', unit: 'rad/s', digits: 2 }
  ];

  function ctl(name, min, max, step, val) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
      '<span style="min-width:140px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="flex:1;max-width:320px">' +
      '<output style="min-width:48px;font-variant-numeric:tabular-nums"></output></label>';
  }
  var BTN = 'font:inherit;padding:4px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:white;cursor:pointer';
  function svgTag() {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" ' +
      'style="display:block;background:white"></svg>';
  }
  function column() {
    return '<div style="flex:1 1 300px;min-width:0">' + svgTag() + '</div>';
  }
  // One row per signal: a Play button and the sentence that describes its rattle.
  function playRow() {
    return '<div style="display:flex;align-items:center;gap:10px;margin:0 0 6px">' +
      '<button type="button" style="' + BTN + ';min-width:64px">Play</button><span class="rattle-cap"></span></div>';
  }

  root.innerHTML =
    '<div style="background:#f4f4f2;border:1px solid #d4d3ce;border-radius:8px;padding:8px 12px 4px;margin:0 0 12px">' +
      '<div style="font-size:0.85em;color:' + MUTED + ';margin:0 0 4px">Controls (apply to both columns)</div>' +
      ctl('Cutoff frequency', 1, 50, 1, root.dataset.cutoff || 9) +
      ctl('Energy share', 10, 95, 5, root.dataset.share || 50) +
    '</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:16px">' + column() + column() + '</div>' +
    '<div style="margin:8px 0 0">' + playRow() + playRow() + '</div>';
  var inputs = root.querySelectorAll('input'), outs = root.querySelectorAll('output');
  var cutEl = inputs[0], cutOut = outs[0], shareEl = inputs[1], shareOut = outs[1];
  var svgs = root.querySelectorAll('svg'), btns = root.querySelectorAll('button'), caps = root.querySelectorAll('.rattle-cap');
  var LABELS = ['Play', 'Play'], cur = [null, null], which = -1;
  var t = [], data = [[], []], fs = 500;

  // Second-order Butterworth low-pass, run forward and backward so the slow part has no lag.
  function lowpass(x, fc) {
    var k = Math.tan(Math.PI * fc / fs), q = Math.SQRT1_2, n = 1 / (1 + k / q + k * k);
    var b0 = k * k * n, b1 = 2 * b0, a1 = 2 * (k * k - 1) * n, a2 = (1 - k / q + k * k) * n;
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

  // Narrowest band of bins [lo, hi] that holds the given share of the total energy.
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

  // Amplitude spectrum: Hann window, zero-padded radix-2 FFT, in the signal's own unit per bin.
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

  function niceStep(span) {
    var p = Math.pow(10, Math.floor(Math.log10(span / 2))), m = span / 2 / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  function fmt(v) { return String(Math.round(v * 100) / 100).replace('-', '−'); }
  function maxOf(a) { var m = -Infinity; for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
  function minOf(a) { var m = Infinity; for (var i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; }
  function label(x, y, anchor, text) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + anchor + '" font-size="12" fill="' + INK +
      '" stroke="white" stroke-width="3" paint-order="stroke">' + text + '</text>';
  }

  var scales = [[], []], series = [[], []], amps = [[], []], FY = [null, null];
  function FX(f) { return X0 + f / F_MAX * (X1 - X0); }

  function panel(c, i, title, y, lo, hi) {
    var unit = COLS[c].unit, top = TOP + i * (PANEL_H + GAP), bot = top + PANEL_H;
    lo = Math.min(lo, 0); hi = Math.max(hi, 0);
    function Y(v) { return bot - (v - lo) / (hi - lo) * PANEL_H; }
    scales[c][i] = Y;
    var s = '<text x="' + (X0 + 4) + '" y="' + (top - 14) + '" font-size="14" fill="' + INK + '">' + title + '</text>';
    var step = niceStep(hi - lo);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), zero = Math.abs(g) < 1e-9;
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' +
           (zero ? '' : ' stroke-dasharray="2 4"') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' +
           (zero ? unit : fmt(g)) + '</text>';
    }
    var d = '', span = t[t.length - 1];
    for (var k = 0; k < y.length; k++) {
      d += (k ? ' L' : 'M') + (X0 + t[k] / span * (X1 - X0)).toFixed(1) + ' ' + Y(y[k]).toFixed(1);
    }
    return s + '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="1" stroke-linejoin="round"/>';
  }

  function drawColumn(c, fc, share) {
    var name = COLS[c].name, unit = COLS[c].unit, raw = data[c], span = t[t.length - 1];
    var slow = lowpass(raw, fc), fast = raw.map(function (v, i) { return v - slow[i]; });
    series[c] = [raw, slow, fast];
    var lo = Math.min(minOf(raw), minOf(slow)), hi = Math.max(maxOf(raw), maxOf(slow));
    var fa = Math.max(maxOf(fast), -minOf(fast));
    var mk = 'grA' + c;
    var s = '<defs><marker id="' + mk + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>' +
      panel(c, 0, 'Raw ' + name + ', left knee', raw, lo, hi) +
      panel(c, 1, 'Slow ' + name + ', below ' + fc + ' Hz', slow, lo, hi) +
      panel(c, 2, 'Fast ' + name + ', above ' + fc + ' Hz', fast, -fa, fa) +
      '<line x1="' + X0 + '" y1="' + AXIS_T + '" x2="' + (X1 + 8) + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#' + mk + ')"/>' +
      '<text x="' + (X1 + 14) + '" y="' + (AXIS_T + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = 0; k <= span; k += 2) {
      s += '<text x="' + (X0 + k / span * (X1 - X0)).toFixed(1) + '" y="' + (AXIS_T + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }

    // Spectrum of the fast part, with the narrowest band holding the chosen share of its energy.
    var sp = spectrum(fast), amp = sp.amp, df = fs / NFFT;
    amps[c] = amp;
    var band = energyBand(sp.pw, share / 100), fLo = band[0] * df, fHi = band[1] * df;
    cur[c] = { fast: fast, fLo: fLo, fHi: fHi };
    var top = maxOf(amp) * 1.3;
    FY[c] = function (v) { return F_BOT - v / top * PANEL_H; };
    s += '<text x="' + (X0 + 4) + '" y="' + (F_TOP - 14) + '" font-size="14" fill="' + INK + '">Spectrum of the fast ' + name + '</text>' +
         '<rect x="' + FX(fLo).toFixed(1) + '" y="' + F_TOP + '" width="' + Math.max(1, FX(Math.min(fHi, F_MAX)) - FX(fLo)).toFixed(1) +
         '" height="' + PANEL_H + '" fill="' + MUTED + '" opacity="0.12"/>';
    var step = niceStep(top);
    for (var g = 0; g <= top + 1e-9; g += step) {
      var gy = FY[c](g).toFixed(1);
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (g ? ' stroke-dasharray="2 4"' : '') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (g ? fmt(g) : unit) + '</text>';
    }
    var d = '';
    for (k = 0; k < amp.length; k++) d += (k ? ' L' : 'M') + FX(k * df).toFixed(1) + ' ' + FY[c](amp[k]).toFixed(1);
    var xl = FX(fLo), xr = FX(Math.min(fHi, F_MAX)), by = F_TOP + 12;
    var text = Math.round(fLo) + ' to ' + Math.round(fHi) + ' Hz holds ' + share + ' %', right = xr + 8 + text.length * 6.6 <= W;
    s += '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="1" stroke-linejoin="round"/>' +
         '<path d="M' + xl.toFixed(1) + ' ' + (by - 6) + 'v12M' + xl.toFixed(1) + ' ' + by + 'H' + xr.toFixed(1) + 'M' + xr.toFixed(1) + ' ' + (by - 6) + 'v12" fill="none" stroke="' + INK + '" stroke-width="1.2"/>' +
         label((right ? xr + 8 : xl - 8).toFixed(1), by + 4, right ? 'start' : 'end', text) +
         '<line x1="' + X0 + '" y1="' + AXIS_F + '" x2="' + (X1 + 8) + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#' + mk + ')"/>' +
         '<text x="' + (X1 + 14) + '" y="' + (AXIS_F + 4) + '" font-size="12" fill="' + MUTED + '">f (Hz)</text>';
    for (k = 0; k <= F_MAX; k += 20) {
      s += '<text x="' + FX(k).toFixed(1) + '" y="' + (AXIS_F + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }
    s += '<line class="ph" y1="' + TOP + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1.5" visibility="hidden"/>';
    svgs[c].innerHTML = s + '<g class="hv"></g>';
  }

  function draw() {
    var fc = +cutEl.value, share = +shareEl.value;
    cutOut.textContent = fc + ' Hz';
    shareOut.textContent = share + ' %';
    drawColumn(0, fc, share);
    drawColumn(1, fc, share);
    caption();
    if (playing) start(which, Math.min(actx.currentTime - startedAt, t[t.length - 1] - 0.05));
  }
  function caption() {
    for (var c = 0; c < 2; c++) {
      var r = cur[c];
      caps[c].textContent = 'Synthesized rattle from ' + COLS[c].name + ': about ' + Math.round(r.fLo) + ' to ' +
        Math.round(r.fHi) + ' per second. Knock sound is artificial.';
    }
  }

  // Rattle: one artificial knock on each wobble of the chosen fast signal inside its band (as on the torque-split page).
  // A louder wobble gives a louder knock; wobbles below KNOCK_MIN of the largest one stay silent.
  // Each knock is a double tap: a short noise burst (500 to 3500 Hz) and a quieter one 11 ms later.
  var shapes = {};
  function knockShapes(sr) {
    if (shapes[sr]) return shapes[sr];
    function biquad(x, high, fc) {
      var k = Math.tan(Math.PI * fc / sr), q = Math.SQRT1_2, n = 1 / (1 + k / q + k * k);
      var b0 = high ? n : k * k * n, b1 = high ? -2 * n : 2 * b0, a1 = 2 * (k * k - 1) * n, a2 = (1 - k / q + k * k) * n;
      var y = new Float32Array(x.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (var i = 0; i < x.length; i++) {
        var v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
      }
      return y;
    }
    var len = Math.round(0.1 * sr), gap = Math.round(0.011 * sr), seed = 12345, list = [];
    for (var v = 0; v < 8; v++) {
      var x = new Float32Array(len), i, top = 0;
      for (i = 0; i < len - 2 * gap; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        x[i] = seed / 2147483648 - 1;
      }
      x = biquad(biquad(x, true, 500), false, 3500);
      for (i = 0; i < len; i++) x[i] *= Math.min(i / sr / 0.001, 1) * Math.exp(-i / sr / 0.005);
      for (i = len - 1; i >= gap; i--) x[i] += 0.55 * x[i - gap];
      for (i = 0; i < len; i++) top = Math.max(top, Math.abs(x[i]));
      for (i = 0; i < len; i++) x[i] /= top;
      list.push(x);
    }
    return (shapes[sr] = list);
  }
  var KNOCK_MIN = 0.15, actx = null, node = null, startedAt = 0, playing = false, raf = 0;
  function rattleSamples(c, sr) {
    var r = cur[c], b = lowpass(r.fast, Math.min(r.fHi, 0.45 * fs)), l = lowpass(b, Math.max(r.fLo, 0.2)), i, k, peak = 0;
    var w = b.map(function (v, j) { return v - l[j]; });
    for (i = 0; i < w.length; i++) peak = Math.max(peak, w[i]);
    var n = Math.ceil((t[t.length - 1] + 0.1) * sr), out = new Float32Array(n), kn = knockShapes(sr), count = 0;
    for (i = 1; i < w.length - 1; i++) {
      if (w[i] > w[i - 1] && w[i] >= w[i + 1] && w[i] > KNOCK_MIN * peak) {
        var s0 = Math.round(t[i] * sr), g = Math.sqrt(w[i] / peak), shape = kn[count++ % kn.length];
        for (k = 0; k < shape.length && s0 + k < n; k++) out[s0 + k] += g * shape[k];
      }
    }
    var top = 0;
    for (i = 0; i < n; i++) top = Math.max(top, Math.abs(out[i]));
    for (i = 0; i < n; i++) out[i] *= 0.8 / (top || 1);
    return out;
  }
  // The playhead runs through both columns, since they share one time axis.
  function tick() {
    var x = playing ? X0 + (actx.currentTime - startedAt) / t[t.length - 1] * (X1 - X0) : -1;
    for (var c = 0; c < 2; c++) {
      var p = svgs[c].querySelector('.ph');
      if (!p) continue;
      if (x < X0 || x > X1) p.setAttribute('visibility', 'hidden');
      else { p.setAttribute('x1', x); p.setAttribute('x2', x); p.setAttribute('visibility', 'visible'); }
    }
    if (playing) raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (node) { node.onended = null; node.stop(); node = null; }
    playing = false; which = -1;
    btns[0].textContent = LABELS[0]; btns[1].textContent = LABELS[1];
    caption(); tick();
  }
  function start(c, offset) {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    var smp = rattleSamples(c, actx.sampleRate), buf = actx.createBuffer(1, smp.length, actx.sampleRate);
    buf.getChannelData(0).set(smp);
    if (node) { node.onended = null; node.stop(); }
    node = actx.createBufferSource(); node.buffer = buf; node.connect(actx.destination);
    node.onended = stop; node.start(0, offset);
    startedAt = actx.currentTime - offset; playing = true; which = c;
    btns[c].textContent = 'Stop'; btns[1 - c].textContent = LABELS[1 - c];
    caption();
    cancelAnimationFrame(raf); tick();
  }

  // Hover on a time row shows the same instant in both columns; hover on a spectrum shows that bin.
  function timeHover(c, i) {
    var span = t[t.length - 1], px = (X0 + t[i] / span * (X1 - X0)).toFixed(1), right = px < X1 - 90;
    var s = '<line x1="' + px + '" y1="' + TOP + '" x2="' + px + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1"/>';
    for (var p = 0; p < 3; p++) {
      var v = series[c][p][i], p10 = Math.pow(10, COLS[c].digits);
      s += '<circle cx="' + px + '" cy="' + scales[c][p](v).toFixed(1) + '" r="3" fill="' + INK + '" stroke="white" stroke-width="1.5"/>' +
           label(+px + (right ? 8 : -8), TOP + p * (PANEL_H + GAP) + 12, right ? 'start' : 'end', fmt(Math.round(v * p10) / p10) + ' ' + COLS[c].unit);
    }
    return s + '<text x="' + px + '" y="' + (TOP - 34) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + t[i].toFixed(2) + ' s</text>';
  }
  function hover(c, ev) {
    var g = [svgs[0].querySelector('.hv'), svgs[1].querySelector('.hv')];
    if (!g[0] || !g[1]) return;
    var r = svgs[c].getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    if (ev.type === 'mouseleave' || x < X0 || x > X1) { g[0].innerHTML = ''; g[1].innerHTML = ''; return; }
    if (y > AXIS_T + 30) {
      var amp = amps[c], df = fs / NFFT, b = Math.max(0, Math.min(amp.length - 1, Math.round((x - X0) / (X1 - X0) * F_MAX / df)));
      var fx = FX(b * df).toFixed(1), fr = fx < X1 - 130;
      g[1 - c].innerHTML = '';
      g[c].innerHTML = '<line x1="' + fx + '" y1="' + F_TOP + '" x2="' + fx + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1"/>' +
        '<circle cx="' + fx + '" cy="' + FY[c](amp[b]).toFixed(1) + '" r="3" fill="' + INK + '" stroke="white" stroke-width="1.5"/>' +
        label(+fx + (fr ? 8 : -8), F_TOP + 34, fr ? 'start' : 'end', (b * df).toFixed(1) + ' Hz, ' + fmt(amp[b]) + ' ' + COLS[c].unit);
      return;
    }
    var span = t[t.length - 1], i = Math.round((x - X0) / (X1 - X0) * span * fs);
    i = Math.max(0, Math.min(t.length - 1, i));
    g[0].innerHTML = timeHover(0, i);
    g[1].innerHTML = timeHover(1, i);
  }

  fetch(CSV).then(function (r) { return r.text(); }).then(function (txt) {
    var rows = txt.trim().split('\n').slice(1), t0 = parseFloat(rows[0]);
    rows.forEach(function (line) {
      var c = line.split(',');
      t.push(parseFloat(c[0]) - t0); data[0].push(parseFloat(c[1])); data[1].push(parseFloat(c[2]));
    });
    fs = (t.length - 1) / t[t.length - 1];
    [0, 1].forEach(function (c) {
      btns[c].addEventListener('click', function () { if (playing && which === c) stop(); else start(c, 0); });
    });
    cutEl.addEventListener('input', draw);
    shareEl.addEventListener('input', draw);
    [0, 1].forEach(function (c) {
      svgs[c].addEventListener('mousemove', function (ev) { hover(c, ev); });
      svgs[c].addEventListener('mouseleave', function (ev) { hover(c, ev); });
    });
    draw();
  });
})();
