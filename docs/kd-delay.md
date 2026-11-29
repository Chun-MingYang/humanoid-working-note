# Why a Late Velocity Turns Damping Into Pushing

A joint motor applies

\[
\tau = \tau_{\mathrm{ff}} + k_d\left(\dot q_{\mathrm{ref}} - \dot q\right).
\]

The \(k_d\) term is computed inside the motor from its own velocity measurement, and that measurement is always slightly late. The widget below shows what the delay does to the \(k_d\) torque. The joint velocity is modelled as a unit sine at frequency \(f\), and the \(k_d\) torque as \(-\sin(\theta - \varphi)\), where \(\varphi = 2\pi f \cdot \text{delay}\) is the lag.

<div id="kd-delay-widget"></div>
<script src="../javascripts/kd_delay_widget.js"></script>

## The Four Presets

Leave the velocity delay at 1.15 ms and press the presets in order.

1. **20 Hz.** The lag is 8°, or 0.02 of a cycle. The \(k_d\) torque sits almost exactly on the ideal one and opposes the velocity nearly all the time. The power stays below zero, and \(k_d\) gives 99 % of its ideal damping.
2. **120 Hz.** The lag is 50°, or 0.14 of a cycle. In each half cycle there is now a short stretch where the torque points the same way as the velocity and adds energy. The average is still below zero, and \(k_d\) gives 65 % of its ideal damping.
3. **220 Hz.** The lag is 91°, a quarter of a cycle. The torque adds as much energy as it removes, the average sits on zero, and \(k_d\) does nothing.
4. **350 Hz.** The lag is 145°, or 0.40 of a cycle. The torque now points the same way as the velocity most of the time. The average is above zero, and \(k_d\) adds energy at 82 % of its strength. The damping term has become a push.

## Where the Sign Flips

The average power is \(-\cos(\varphi)/2\). It changes sign when the lag reaches a quarter of a cycle, which is where

\[
f \cdot \text{delay} = 0.25.
\]

With a delay of 1.15 ms, that is about 217 Hz. Below it \(k_d\) damps, and above it \(k_d\) pushes. A shorter delay moves the flip to a higher frequency.

The damping also weakens well before the flip, because the share of ideal damping is \(\cos(\varphi)\). At three quarters of a cycle the sign flips back, which the sliders can reach at high frequency and long delay.

## Limits of the Model

* **Pure delay.** The real velocity path also contains filtering, whose lag changes with frequency.
* **Single sine.** Real joint motion contains several frequencies at once, and each one has its own lag.
* **No structure or other joints.** The model ignores the inertia and flexibility of the link, the gearbox, and the coupling between joints. It says whether \(k_d\) adds or removes energy at a given frequency, not whether the joint will ring there.
