# What Sound Do Engineers Fear Most?
#### Actuator Rattling
Play <audio controls preload="none" style="width: 220px; vertical-align: middle;" src="../../doc/rattling_sound.mp3"></audio> to hear the audio sample. See the actuation chain:
```
[actuator]-[gearbox]-[linkage]
```
This happens when the teeth of the gearbox collide with each other due to backlash.

this is a common problem when one use the impedance control
```
tau_cmd = tau_ff + tau_pd
```

#### How to "see" rattling from data?
The "rattling" can be "seen" from torque and velocity data. The data we use here is from a hardware experiment where we heard the rattling sound.

<div id="gearbox-rattling-widget" data-src="../../src/nov_30_exp_armature_gain_set_left_knee_torque_and_velocity_during_march.csv" data-cutoff="9" data-share="50"></div>
<script src="../../src/gearbox_rattling_widget.js"></script>
 
#### Can we reduce the rattling by Kp, Kd?
We do the analysis only on [actuator] out of the actuation chain because:

>Within the backlash clearance, the actuator-side gear oscillates independently of downstream dynamics. Assuming the linkage-side gear remains relatively stationary, the actuator-side gear velocity approximates the relative collision velocity. Therefore, isolating the actuator dynamics allows us to investigate how feed-forward torque and PD gains influence potential collision severity and rattling.

Therefore, we use the following model:
```
J*qddot(t) + Kd*qdot(t-T) + Kp*q(t-T) = tau_ff + Kp*q_ref + Kd*qdot_ref

```
For this second-order system, we use the tau_ff from the collected hardware experiment data as the system input, and see how the system velocity qdot reacts to it, with {Kp, Kd, T} as the adjustable parameters.

<div id="actuator-model-widget" data-src="../../src/nov_30_exp_armature_gain_set_left_knee_model_inputs_during_march.csv" data-inertia="0.0251" data-cutoff="9" data-delay-ms="0"></div>
<script src="../../src/actuator_model_widget.js"></script>


<div style="display:flex;align-items:center;gap:10px;margin:8px 0"><button class="actuator-model-preset" data-kp="1000" data-kd="100" data-delay-ms="0" data-cutoff="9">Kp 1000, Kd 100, T 0 ms</button><span>We can see that high Kd along with Kp can reduce the oscillation of the fast velocity and the rattling band (10-20 Hz).</span></div>

Theoretically, therefore, we can say that using high Kd along with Kp can reduce the rattling.

Realistically, the actuator has the delay T:

<div style="display:flex;align-items:center;gap:10px;margin:8px 0"><button class="actuator-model-preset" data-kp="1000" data-kd="100" data-delay-ms="0.3956" data-cutoff="9">Kp 1000, Kd 100, T 0.3956 ms</button><span>We can see that high Kd, Kp are dangerous in the presence of the delay, where damping becomes excitation.</span></div>

In conclusion, trying to reduce the rattling by using high Kd along with Kp has its limits.

#### Can we reduce the rattling by a low pass filter?

The cause of the rattling is the jagged tau_ff, so we can apply the second-order Butterworth low pass filter to smooth it:

<div id="lowpass-delay-widget" data-src="../../src/nov_30_exp_armature_gain_set_left_knee_model_inputs_during_march.csv" data-cutoff="2.46"></div>
<script src="../../src/lowpass_delay_widget.js"></script>


Inevitably, a low pass filter induces delay. We can find out whether this delay affects the control in the following hardware experiment:

**Without the filter:**

<video controls playsinline preload="metadata" style="width: 100%; max-width: 720px;">
  <source src="../../doc/rattle_run_1_no_filter.mp4" type="video/mp4">
</video>

**With the filter (cutoff 6 Hz):**

<video controls playsinline preload="metadata" style="width: 100%; max-width: 720px;">
  <source src="../../doc/rattle_run_2_low_pass.mp4" type="video/mp4">
</video>

**Comparison:**

<video controls playsinline preload="metadata" style="width: 100%; max-width: 720px;">
  <source src="../../doc/rattle_summary.mp4" type="video/mp4">
</video>

Due to the complexity of the humanoid control system, it is difficult to cleanly isolate the effect of the filter alone. Therefore, we instead get the insight from a simplified problem:

```
J*qddot = u_ff + u_pd

u_pd = Kp*(q_ref - q) + Kd*(qdot_ref - qdot)
u_ff = u_mpc + A*sin(2*pi*17.5*t)
```
Here u_mpc comes from an MPC that tracks q_ref, and the 17.5 Hz sine makes u_ff jagged on purpose. We compare two cases:
```
unfiltered:  u_cmd = u_ff + u_pd
filtered:    u_cmd = low_pass(u_ff) + u_pd
```

<div id="mpc-lowpass-widget"></div>
<script src="../../src/mpc_lowpass_widget.js"></script>

<div style="display:flex;align-items:center;gap:10px;margin:8px 0"><button class="mpc-lowpass-preset" data-show="unfiltered">Filter off</button><span>The jagged u_ff makes the fast velocity oscillate strongly, while the slow velocity still tracks the reference well.</span></div>
<div style="display:flex;align-items:center;gap:10px;margin:8px 0"><button class="mpc-lowpass-preset" data-show="both">Filter on</button><span>The low pass smooths u_ff and removes the fast oscillation, but its delay makes the slow velocity lose tracking and wobble.</span></div>


Conclusion: no filter has a better tracking result, but the control profile is not good for the actuator hardware longevity. Filter on makes the control gentle to the hardware but worsens the tracking result.

#### At Last

To confront rattling, we need to face the truth by looking at the bad quality of the tau_ff itself. Instead of avoiding the hard work, hoping the PD or the low pass filter will act as a buffer, we need to work on the controller itself to have a better tau_ff.
