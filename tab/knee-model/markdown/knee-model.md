# Knee Position and Velocity: Second-Order Model Against the Measurement

The two plots compare the measured left knee position and velocity from one march with the position and velocity predicted by a single-joint model. The model is

\[
J\,\ddot q + K_d\,\dot q + K_p\,q = \tau_{\mathrm{ff}} + K_p\,q_{\mathrm{ref}} + K_d\,\dot q_{\mathrm{ref}}.
\]

The three terms on the right are the torques the controller asks for:

* **Feed-forward torque:** \(\tau_{\mathrm{ff}}\)
* **Restoring torque:** \(K_p\,q_{\mathrm{ref}}\)
* **Damping torque:** \(K_d\,\dot q_{\mathrm{ref}}\)

The recording supplies \(\tau_{\mathrm{ff}}\), \(q_{\mathrm{ref}}\) and \(\dot q_{\mathrm{ref}}\) exactly as they were sent to the motor. The sliders start at the gains used in the experiment, \(K_p = 99.1\) N·m/rad and \(K_d = 6.309\) N·m·s/rad. The inertia is fixed at \(J = 0.139\) kg·m², the link inertia of the swinging shank and foot (0.114) plus the rotor armature (0.025). The model starts from the measured position and velocity. Move the Kp and Kd sliders to see how the modelled position and velocity change.

The cutoff frequency slider low-passes the feed-forward torque \(\tau_{\mathrm{ff}}\) before it drives the model, with a filter that adds no delay. It changes the model curves only; the measured curves stay raw. The zoom window slider moves a 1.5 s window, shaded in the top two rows and enlarged in the bottom two.

<div id="knee-model-widget" data-src="../../src/nov_30_exp_armature_gain_set_left_knee_model_inputs_during_march.csv" data-inertia="0.139" data-cutoff="9" data-zoom-start="5.3"></div>
<script src="../../src/knee_model_widget.js"></script>
