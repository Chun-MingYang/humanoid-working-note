(function () {
  var root = document.getElementById('kd-delay-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  function pageIsDark() {
    var el = root;
    while (el) {
      var bg = getComputedStyle(el).backgroundColor;
      var m = bg && bg.match(/rgba?\(([^)]+)\)/);
      if (m) {
        var p = m[1].split(',').map(parseFloat);
        if (p.length < 4 || p[3] > 0.5) return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) < 128;
      }
      el = el.parentElement;
    }
    return false;
  }

  var PAL = {
    light: { text: '#1a1a1a', muted: '#666', grid: 'rgba(0,0,0,0.10)', axis: 'rgba(0,0,0,0.35)', card: 'rgba(0,0,0,0.04)',
             border: 'rgba(0,0,0,0.15)', vel: '#1f6fd0', kd: '#d9730d', ideal: '#8a8a8a',
             add: 'rgba(214,48,49,0.35)', addLine: '#c62828', rem: 'rgba(30,150,80,0.35)', remLine: '#1b7f45' },
    dark:  { text: '#f0f0f0', muted: '#aaa', grid: 'rgba(255,255,255,0.12)', axis: 'rgba(255,255,255,0.45)', card: 'rgba(255,255,255,0.06)',
             border: 'rgba(255,255,255,0.2)', vel: '#6fb0ff', kd: '#ffab4d', ideal: '#9a9a9a',
             add: 'rgba(255,107,107,0.40)', addLine: '#ff7b7b', rem: 'rgba(80,210,130,0.38)', remLine: '#5fd68f' }
  };
  var C = PAL[pageIsDark() ? 'dark' : 'light'];

  var css = '' +
    '#kd-delay-widget{color:' + C.text + ';font-size:15px;line-height:1.4;margin:16px 0 24px}' +
    '#kd-delay-widget .kd-row{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;margin-bottom:10px}' +
    '#kd-delay-widget label{display:flex;align-items:center;gap:10px;flex:1 1 280px;margin:0;font-weight:normal;color:' + C.text + '}' +
    '#kd-delay-widget label span.kd-name{min-width:112px}' +
    '#kd-delay-widget input[type=range]{flex:1;min-width:120px}' +
    '#kd-delay-widget output{min-width:70px;text-align:right;font-variant-numeric:tabular-nums}' +
    '#kd-delay-widget button{font:inherit;padding:4px 12px;border-radius:6px;border:1px solid ' + C.border + ';background:transparent;color:' + C.text + ';cursor:pointer}' +
    '#kd-delay-widget button:hover{background:' + C.card + '}' +
    '#kd-delay-widget .kd-cards{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}' +
    '#kd-delay-widget .kd-card{flex:1 1 220px;background:' + C.card + ';border-radius:8px;padding:10px 14px}' +
    '#kd-delay-widget .kd-card .kd-t{font-size:13px;color:' + C.muted + '}' +
    '#kd-delay-widget .kd-card .kd-v{font-size:22px;font-weight:500}' +
    '#kd-delay-widget .kd-card .kd-s{font-size:13px;color:' + C.muted + '}' +
    '#kd-delay-widget .kd-legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:' + C.muted + ';margin:8px 0 4px}' +
    '#kd-delay-widget .kd-legend i{display:inline-block;width:26px;height:0;vertical-align:middle;margin-right:6px;border-top-width:2px;border-top-style:solid}' +
    '#kd-delay-widget .kd-legend i.kd-box{height:10px;border:0;border-radius:2px}' +
    '#kd-delay-widget canvas{display:block;width:100%;height:420px}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  root.innerHTML = '' +
    '<div class="kd-row">' +
      '<label><span class="kd-name">Ring frequency</span><input type="range" id="kd-f" min="5" max="400" step="5" value="20"><output id="kd-f-out"></output></label>' +
      '<label><span class="kd-name">Velocity delay</span><input type="range" id="kd-d" min="0.2" max="2" step="0.05" value="1.15"><output id="kd-d-out"></output></label>' +
    '</div>' +
    '<div class="kd-row" id="kd-presets"><span style="color:' + C.muted + ';font-size:13px">Presets</span>' +
      [20, 120, 220, 350].map(function (f) { return '<button type="button" data-f="' + f + '">' + f + ' Hz</button>'; }).join('') +
    '</div>' +
    '<div class="kd-cards">' +
      '<div class="kd-card"><div class="kd-t">Lag of the kd torque</div><div class="kd-v" id="kd-lag"></div><div class="kd-s" id="kd-lag-s"></div></div>' +
      '<div class="kd-card"><div class="kd-t">Net effect of kd</div><div class="kd-v" id="kd-net"></div><div class="kd-s" id="kd-net-s"></div></div>' +
    '</div>' +
    '<div class="kd-legend">' +
      '<span><i style="border-top-color:' + C.vel + '"></i>Joint velocity</span>' +
      '<span><i style="border-top-color:' + C.kd + ';border-top-style:dashed"></i>kd torque from the late velocity</span>' +
      '<span><i style="border-top-color:' + C.ideal + ';border-top-style:dotted"></i>Ideal kd torque, no delay</span>' +
      '<span><i class="kd-box" style="background:' + C.add + '"></i>Torque adds energy</span>' +
      '<span><i class="kd-box" style="background:' + C.rem + '"></i>Torque removes energy</span>' +
    '</div>' +
    '<canvas id="kd-canvas" role="img" aria-label="Joint velocity, kd torque and instantaneous power over two cycles"></canvas>';

  var fEl = root.querySelector('#kd-f'), dEl = root.querySelector('#kd-d');
  var cv = root.querySelector('#kd-canvas'), ctx = cv.getContext('2d');

  function draw() {
    var f = parseFloat(fEl.value), d = parseFloat(dEl.value);
    var phi = 2 * Math.PI * f * d / 1000, c = Math.cos(phi);
    var deg = phi * 180 / Math.PI, frac = f * d / 1000;
    root.querySelector('#kd-f-out').textContent = f + ' Hz';
    root.querySelector('#kd-d-out').textContent = d.toFixed(2) + ' ms';
    root.querySelector('#kd-lag').textContent = deg.toFixed(0) + String.fromCharCode(176);
    root.querySelector('#kd-lag-s').textContent = frac.toFixed(2) + ' of a cycle';
    var net = root.querySelector('#kd-net'), netS = root.querySelector('#kd-net-s');
    if (Math.abs(c) < 0.05) {
      net.textContent = 'Does nothing'; net.style.color = C.text;
      netS.textContent = 'The torque is a quarter cycle late';
    } else if (c > 0) {
      net.textContent = 'Damps'; net.style.color = C.remLine;
      netS.textContent = Math.round(c * 100) + '% of ideal damping';
    } else {
      net.textContent = 'Pushes'; net.style.color = C.addLine;
      netS.textContent = 'Adds energy at ' + Math.round(-c * 100) + '% of kd';
    }

    var dpr = window.devicePixelRatio || 1;
    var W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = '12px ' + getComputedStyle(root).fontFamily;

    var L = 46, R = 12, x0 = L, x1 = W - R;
    var topA = 10, topB = 190, botA = 220, botB = 385;
    var N = 400, TH = 4 * Math.PI;
    function X(th) { return x0 + th / TH * (x1 - x0); }
    function Yt(v) { return (topA + topB) / 2 - v * (topB - topA) / 2 * 0.9; }
    function Yb(p) { return (botA + botB) / 2 - p * (botB - botA) / 2 * 0.9; }

    ctx.lineWidth = 1; ctx.strokeStyle = C.grid; ctx.setLineDash([]);
    for (var q = 0; q <= 8; q++) {
      var gx = Math.round(X(q * Math.PI / 2)) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, topA); ctx.lineTo(gx, topB); ctx.moveTo(gx, botA); ctx.lineTo(gx, botB); ctx.stroke();
    }
    ctx.strokeStyle = C.axis;
    ctx.beginPath(); ctx.moveTo(x0, Yt(0)); ctx.lineTo(x1, Yt(0)); ctx.moveTo(x0, Yb(0)); ctx.lineTo(x1, Yb(0)); ctx.stroke();

    function curve(fn, Y, color, width, dash) {
      ctx.beginPath();
      for (var i = 0; i <= N; i++) {
        var th = i / N * TH, x = X(th), y = Y(fn(th));
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    }
    function vel(th) { return Math.sin(th); }
    function tq(th) { return -Math.sin(th - phi); }
    function ideal(th) { return -Math.sin(th); }
    function pow(th) { return tq(th) * vel(th); }

    curve(ideal, Yt, C.ideal, 1.2, [2, 4]);
    curve(vel, Yt, C.vel, 2, []);
    curve(tq, Yt, C.kd, 2, [7, 5]);

    function fill(sign, color) {
      ctx.beginPath(); ctx.moveTo(X(0), Yb(0));
      for (var i = 0; i <= N; i++) {
        var th = i / N * TH, p = pow(th);
        ctx.lineTo(X(th), Yb(sign > 0 ? Math.max(p, 0) : Math.min(p, 0)));
      }
      ctx.lineTo(X(TH), Yb(0)); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    }
    fill(1, C.add); fill(-1, C.rem);
    curve(pow, Yb, C.text, 1.2, []);

    var avg = -c / 2;
    ctx.strokeStyle = C.text; ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(x0, Yb(avg)); ctx.lineTo(x1, Yb(avg)); ctx.stroke(); ctx.setLineDash([]);

    ctx.fillStyle = C.muted; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    ctx.fillText('0', L - 8, Yt(0)); ctx.fillText('0', L - 8, Yb(0));
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = C.addLine; ctx.fillText('Torque adds energy', x0 + 6, botA + 2);
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = C.remLine; ctx.fillText('Torque removes energy', x0 + 6, botB - 2);
    ctx.fillStyle = C.text; ctx.textAlign = 'right';
    ctx.textBaseline = avg > 0 ? 'bottom' : 'top';
    ctx.fillText('average', x1 - 6, Yb(avg) + (avg > 0 ? -3 : 3));
    ctx.fillStyle = C.muted; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    for (var k = 0; k <= 2; k++) ctx.fillText(k + (k === 1 ? ' cycle' : (k === 0 ? '' : ' cycles')), Math.min(Math.max(X(k * 2 * Math.PI), x0 + 4), x1 - 22), botB + 8);
  }

  fEl.addEventListener('input', draw);
  dEl.addEventListener('input', draw);
  root.querySelector('#kd-presets').addEventListener('click', function (e) {
    var f = e.target && e.target.getAttribute('data-f');
    if (f) { fEl.value = f; draw(); }
  });
  window.addEventListener('resize', draw);
  draw();
})();
