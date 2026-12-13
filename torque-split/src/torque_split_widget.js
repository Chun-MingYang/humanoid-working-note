(function () {
  var root = document.getElementById('torque-split-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  var CSV = root.dataset.src;
  var INK = 'rgb(11,11,11)', MUTED = 'rgb(82,81,78)', ARROW = 'rgb(137,135,129)';
  var W = 680, X0 = 110, X1 = 620, PANEL_H = 96, GAP = 46, TOP = 44;
  var AXIS_T = TOP + 3 * PANEL_H + 2 * GAP + 14;      // time axis
  var F_TOP = AXIS_T + 78, F_BOT = F_TOP + PANEL_H;   // spectrum row
  var AXIS_F = F_BOT + 14, H = AXIS_F + 34, F_MAX = 100, NFFT = 8192;

  function ctl(name, min, max, step, val) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 4px">' +
      '<span style="min-width:140px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="flex:1;max-width:320px">' +
      '<output style="min-width:48px;font-variant-numeric:tabular-nums"></output></label>';
  }

  root.innerHTML =
    ctl('Cutoff frequency', 1, 50, 1, root.dataset.cutoff || 9) +
    ctl('Energy share', 10, 95, 5, root.dataset.share || 50) +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Roboto, sans-serif" style="display:block;background:white"></svg>' +
    '<div style="display:flex;align-items:center;gap:12px;margin:8px 0">' +
      '<button type="button" style="font:inherit;min-width:64px;padding:4px 14px;border-radius:6px;border:1px solid rgba(0,0,0,0.25);background:transparent;cursor:pointer">Play</button>' +
      '<span></span></div>';
  var btn = root.querySelector('button'), cap = btn.nextSibling;
  var inputs = root.querySelectorAll('input'), outs = root.querySelectorAll('output'), svg = root.querySelector('svg');
  var slider = inputs[0], out = outs[0], shareEl = inputs[1], shareOut = outs[1];
  var t = [], raw = [], fs = 500;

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

  // Amplitude spectrum: Hann window, zero-padded radix-2 FFT. Returns N·m per bin.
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

  var scales = [];
  function panel(i, title, y, lo, hi) {
    var top = TOP + i * (PANEL_H + GAP), bot = top + PANEL_H;
    lo = Math.min(lo, 0); hi = Math.max(hi, 0);
    function Y(v) { return bot - (v - lo) / (hi - lo) * PANEL_H; }
    scales[i] = Y;
    var s = '<text x="' + (X0 + 4) + '" y="' + (top - 14) + '" font-size="14" fill="' + INK + '">' + title + '</text>';
    var step = niceStep(hi - lo);
    for (var g = Math.ceil(lo / step) * step; g <= hi + 1e-9; g += step) {
      var gy = Y(g).toFixed(1), zero = Math.abs(g) < 1e-9;
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' +
           (zero ? '' : ' stroke-dasharray="2 4"') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' +
           (zero ? 'N·m' : fmt(g)) + '</text>';
    }
    var d = '', span = t[t.length - 1];
    for (var k = 0; k < y.length; k++) {
      d += (k ? ' L' : 'M') + (X0 + t[k] / span * (X1 - X0)).toFixed(1) + ' ' + Y(y[k]).toFixed(1);
    }
    return s + '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="1.2" stroke-linejoin="round"/>';
  }

  var series = [], amp = [], FX, FY;

  // Bracket across the band at the top of the spectrum row, with its label beside it.
  function bracket(xl, xr, label) {
    var y = F_TOP + 14, right = xr + 10 + label.length * 6.6 <= W;
    return '<path d="M' + xl.toFixed(1) + ' ' + (y - 6) + 'v12M' + xl.toFixed(1) + ' ' + y + 'H' + xr.toFixed(1) + 'M' + xr.toFixed(1) + ' ' + (y - 6) + 'v12" fill="none" stroke="' + INK + '" stroke-width="1.2"/>' +
      '<text x="' + (right ? xr + 10 : xl - 10).toFixed(1) + '" y="' + (y + 4) + '" text-anchor="' + (right ? 'start' : 'end') +
      '" font-size="12" fill="' + INK + '" stroke="white" stroke-width="3" paint-order="stroke">' + label + '</text>';
  }
  function draw() {
    var fc = +slider.value;
    out.textContent = fc + ' Hz';
    var slow = lowpass(raw, fc), fast = raw.map(function (v, i) { return v - slow[i]; });
    series = [raw, slow, fast];
    var lo = Math.min.apply(null, raw), hi = Math.max.apply(null, raw);
    var fa = Math.max.apply(null, fast.map(Math.abs));
    var axisY = AXIS_T, span = t[t.length - 1];
    var s = '<defs><marker id="tsA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
            '<path d="M2 1L8 5L2 9" fill="none" stroke="' + ARROW + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>' +
      panel(0, 'Raw torque, left knee', raw, lo, hi) +
      panel(1, 'Slow torque, below ' + fc + ' Hz', slow, lo, hi) +
      panel(2, 'Fast torque, above ' + fc + ' Hz', fast, -fa, fa) +
      '<line x1="' + X0 + '" y1="' + axisY + '" x2="' + (X1 + 8) + '" y2="' + axisY + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#tsA)"/>' +
      '<text x="' + (X1 + 16) + '" y="' + (axisY + 4) + '" font-size="12" fill="' + MUTED + '">t (s)</text>';
    for (var k = 0; k <= span; k += 2) {
      s += '<text x="' + (X0 + k / span * (X1 - X0)).toFixed(1) + '" y="' + (axisY + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }
    // Fourth row: spectrum of the fast torque, with the narrowest band holding the chosen energy share.
    var share = +shareEl.value, sp = spectrum(fast), band = energyBand(sp.pw, share / 100);
    amp = sp.amp;
    var df = fs / NFFT, pk = 0, i;
    for (i = 1; i < amp.length; i++) if (amp[i] > amp[pk]) pk = i;
    var step = niceStep(amp[pk]), top = Math.ceil(amp[pk] / step) * step;
    var fLo = band[0] * df, fHi = band[1] * df, wide = fHi - fLo >= 4;
    function hz(f) { return wide ? String(Math.round(f)) : f.toFixed(1); }
    shareOut.textContent = share + ' %';
    cur = { fast: fast, fLo: fLo, fHi: fHi };
    cap.textContent = 'Synthesized rattle: about ' + hz(fLo) + ' to ' + hz(fHi) + ' per second. Knock sound is artificial.';
    FX = function (f) { return X0 + f / F_MAX * (X1 - X0); };
    FY = function (v) { return F_BOT - v / top * PANEL_H; };
    s += '<text x="' + (X0 + 4) + '" y="' + (F_TOP - 14) + '" font-size="14" fill="' + INK + '">Spectrum of the fast torque</text>' +
         '<rect x="' + FX(fLo).toFixed(1) + '" y="' + F_TOP + '" width="' + Math.max(1, FX(Math.min(fHi, F_MAX)) - FX(fLo)).toFixed(1) +
         '" height="' + PANEL_H + '" fill="' + MUTED + '" opacity="0.12"/>';
    for (var g = 0; g <= top + 1e-9; g += step) {
      var gy = FY(g).toFixed(1);
      s += '<line x1="' + X0 + '" y1="' + gy + '" x2="' + X1 + '" y2="' + gy + '" stroke="' + MUTED + '" stroke-width="0.5"' + (g ? ' stroke-dasharray="2 4"' : '') + '/>' +
           '<text x="' + (X0 - 8) + '" y="' + (+gy + 4) + '" text-anchor="end" font-size="12" fill="' + MUTED + '">' + (g ? fmt(g) : 'N\u00b7m') + '</text>';
    }
    var d = '';
    for (i = 0; i < amp.length; i++) d += (i ? ' L' : 'M') + FX(i * df).toFixed(1) + ' ' + FY(amp[i]).toFixed(1);
    s += '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="1.2" stroke-linejoin="round"/>' +
         bracket(FX(fLo), FX(Math.min(fHi, F_MAX)), hz(fLo) + ' to ' + hz(fHi) + ' Hz holds ' + share + ' % of the fast torque energy') +
         '<line x1="' + X0 + '" y1="' + AXIS_F + '" x2="' + (X1 + 8) + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1.5" marker-end="url(#tsA)"/>' +
         '<text x="' + (X1 + 16) + '" y="' + (AXIS_F + 4) + '" font-size="12" fill="' + MUTED + '">f (Hz)</text>';
    for (k = 0; k <= F_MAX; k += 20) {
      s += '<text x="' + FX(k).toFixed(1) + '" y="' + (AXIS_F + 20) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + k + '</text>';
    }
    s += '<line id="tsP" y1="' + TOP + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1" visibility="hidden"/>';
    svg.innerHTML = s + '<g id="tsH"></g>';
    if (playing) start(Math.min(actx.currentTime - startedAt, span - 0.05));
  }

  // Rattle: one artificial knock on each wobble of the fast torque inside the band.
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
  var KNOCK_MIN = 0.15, cur = null, actx = null, node = null, startedAt = 0, playing = false, raf = 0;
  function rattleSamples(sr, th) {
    var b = lowpass(cur.fast, Math.min(cur.fHi, 0.45 * fs)), l = lowpass(b, Math.max(cur.fLo, 0.2)), i, k, peak = 0;
    var w = b.map(function (v, j) { return v - l[j]; });
    for (i = 0; i < w.length; i++) peak = Math.max(peak, w[i]);
    var n = Math.ceil((t[t.length - 1] + 0.1) * sr), out = new Float32Array(n), kn = knockShapes(sr), count = 0;
    for (i = 1; i < w.length - 1; i++) {
      if (w[i] > w[i - 1] && w[i] >= w[i + 1] && w[i] > (th || KNOCK_MIN) * peak) {
        var s0 = Math.round(t[i] * sr), g = Math.sqrt(w[i] / peak), shape = kn[count++ % kn.length];
        for (k = 0; k < shape.length && s0 + k < n; k++) out[s0 + k] += g * shape[k];
      }
    }
    var top = 0;
    for (i = 0; i < n; i++) top = Math.max(top, Math.abs(out[i]));
    for (i = 0; i < n; i++) out[i] *= 0.8 / (top || 1);
    out.count = count;
    return out;
  }
  function tick() {
    var p = svg.querySelector('#tsP');
    if (!p) return;
    if (!playing) { p.setAttribute('visibility', 'hidden'); return; }
    var x = X0 + (actx.currentTime - startedAt) / t[t.length - 1] * (X1 - X0);
    if (x <= X1) { p.setAttribute('x1', x); p.setAttribute('x2', x); p.setAttribute('visibility', 'visible'); }
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (node) { node.onended = null; node.stop(); node = null; }
    playing = false; btn.textContent = 'Play'; tick();
  }
  function start(offset) {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    var smp = rattleSamples(actx.sampleRate), buf = actx.createBuffer(1, smp.length, actx.sampleRate);
    buf.getChannelData(0).set(smp);
    if (node) { node.onended = null; node.stop(); }
    node = actx.createBufferSource(); node.buffer = buf; node.connect(actx.destination);
    node.onended = stop; node.start(0, offset);
    startedAt = actx.currentTime - offset; playing = true; btn.textContent = 'Stop';
    cancelAnimationFrame(raf); tick();
  }

  function hover(ev) {
    var g = svg.querySelector('#tsH');
    if (!g) return;
    var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    if (ev.type === 'mouseleave' || x < X0 || x > X1) { g.innerHTML = ''; return; }
    if (y > AXIS_T + 30) {
      var df = fs / NFFT, b = Math.max(0, Math.min(amp.length - 1, Math.round((x - X0) / (X1 - X0) * F_MAX / df)));
      var fx = FX(b * df), fr = fx < X1 - 130;
      g.innerHTML = '<line x1="' + fx + '" y1="' + F_TOP + '" x2="' + fx + '" y2="' + AXIS_F + '" stroke="' + ARROW + '" stroke-width="1"/>' +
        '<circle cx="' + fx + '" cy="' + FY(amp[b]) + '" r="3" fill="' + INK + '" stroke="white" stroke-width="1.5"/>' +
        '<text x="' + (fx + (fr ? 8 : -8)) + '" y="' + (F_TOP + 40) + '" text-anchor="' + (fr ? 'start' : 'end') +
        '" font-size="12" fill="' + INK + '" stroke="white" stroke-width="3" paint-order="stroke">' + (b * df).toFixed(1) + ' Hz, ' + fmt(amp[b]) + ' N\u00b7m</text>';
      return;
    }
    var span = t[t.length - 1], tt = (x - X0) / (X1 - X0) * span, i = Math.round(tt * fs);
    i = Math.max(0, Math.min(t.length - 1, i));
    var px = X0 + t[i] / span * (X1 - X0), right = px < X1 - 90;
    var s = '<line x1="' + px + '" y1="' + TOP + '" x2="' + px + '" y2="' + AXIS_T + '" stroke="' + ARROW + '" stroke-width="1"/>';
    for (var p = 0; p < 3; p++) {
      var v = series[p][i], py = scales[p](v);
      s += '<circle cx="' + px + '" cy="' + py + '" r="3" fill="' + INK + '" stroke="white" stroke-width="1.5"/>' +
           '<text x="' + (px + (right ? 8 : -8)) + '" y="' + (TOP + p * (PANEL_H + GAP) + 12) + '" text-anchor="' + (right ? 'start' : 'end') +
           '" font-size="12" fill="' + INK + '" stroke="white" stroke-width="3" paint-order="stroke">' + fmt(Math.round(v * 10) / 10) + ' N·m</text>';
    }
    s += '<text x="' + px + '" y="' + (TOP - 32) + '" text-anchor="middle" font-size="12" fill="' + MUTED + '">' + t[i].toFixed(2) + ' s</text>';
    g.innerHTML = s;
  }

  fetch(CSV).then(function (r) { return r.text(); }).then(function (txt) {
    var rows = txt.trim().split('\n').slice(1), t0 = parseFloat(rows[0]);
    rows.forEach(function (line) {
      var c = line.split(',');
      t.push(parseFloat(c[0]) - t0); raw.push(parseFloat(c[1]));
    });
    fs = (t.length - 1) / t[t.length - 1];
    slider.addEventListener('input', draw);
    shareEl.addEventListener('input', draw);
    btn.addEventListener('click', function () { if (playing) stop(); else start(0); });
    svg.addEventListener('mousemove', hover);
    svg.addEventListener('mouseleave', hover);
    draw();
  });
})();
