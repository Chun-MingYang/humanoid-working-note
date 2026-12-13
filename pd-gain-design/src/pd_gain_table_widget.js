(function () {
  var root = document.getElementById('pd-gain-table-widget');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  var FN0 = parseFloat(root.dataset.fn || 27.5), ZETA0 = parseFloat(root.dataset.zeta || 2.1);
  // Armature inertia at the joint, kg m^2 (BeyondMimic).
  var JOINTS = [['Hip pitch', 0.01018], ['Hip roll', 0.02510], ['Hip yaw', 0.01018],
                ['Knee', 0.02510], ['Ankle pitch', 0.00722], ['Ankle roll', 0.00722]];

  function ctl(name, min, max, step, value) {
    return '<label style="display:flex;align-items:center;gap:10px;font-weight:normal;margin:0 0 8px">' +
      '<span style="min-width:170px">' + name + '</span>' +
      '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" style="flex:0 0 240px;width:240px">' +
      '<output style="white-space:nowrap;font-variant-numeric:tabular-nums"></output></label>';
  }
  var num = ' style="font-variant-numeric:tabular-nums"';
  var rows = JOINTS.map(function (j) {
    return '<tr><td>' + j[0] + '</td><td>' + j[1].toFixed(5) + '</td><td class="kp"' + num + '></td><td class="kd"' + num + '></td></tr>';
  }).join('');

  root.innerHTML =
    ctl('Natural frequency f_n', 1, 50, 0.5, FN0) +
    ctl('Damping ratio zeta', 0.5, 16, 0.1, ZETA0) +
    '<pre><code></code></pre>' +
    '<p>Therefore</p>' +
    '<table class="docutils"><thead><tr><th>Joint</th><th>J armature (kg·m²)</th><th>Kp (N·m/rad)</th>' +
      '<th>Kd (N·m·s/rad)</th></tr></thead><tbody>' + rows + '</tbody></table>';

  var inputs = root.querySelectorAll('input'), outs = root.querySelectorAll('output'), code = root.querySelector('code');
  var kp = root.querySelectorAll('td.kp'), kd = root.querySelectorAll('td.kd');

  function update() {
    var fn = parseFloat(inputs[0].value), zeta = parseFloat(inputs[1].value), wn = 2 * Math.PI * fn;
    outs[0].textContent = fn.toFixed(1) + ' Hz (omega_n = ' + wn.toFixed(1) + ' rad/s)';
    outs[1].textContent = zeta.toFixed(1);
    code.textContent = '{J, f_n = ' + fn.toFixed(1) + ' Hz, zeta = ' + zeta.toFixed(1) + '} >>> {Kp, Kd}\nomega_n = 2 * pi * f_n';
    // Kp = J * omega_n^2,  Kd = 2 * zeta * sqrt(J * Kp) = 2 * zeta * J * omega_n
    for (var i = 0; i < JOINTS.length; i++) {
      kp[i].textContent = (JOINTS[i][1] * wn * wn).toFixed(1);
      kd[i].textContent = (2 * zeta * JOINTS[i][1] * wn).toFixed(2);
    }
  }
  inputs[0].addEventListener('input', update);
  inputs[1].addEventListener('input', update);
  update();
})();
