# Motor Jitter Analysis

Motor jitter is a fast back-and-forth motion of the joints while the robot should be standing still. It shows directly in the joint velocity sensor reading: the reading is flat when the robot is quiet and oscillates when the motors jitter. This page uses that reading to study where jitter comes from.

Two groups of causes are considered:

* **Jagged sensing or estimation.** A noisy signal that the controller turns into torque. The case study below covers the pelvis velocity estimate.
* **Motor impedance gains.** A position gain that is too large, or a velocity gain that is too small or too large. This study is pending.

## Case 1: Jagged Pelvis Velocity Estimate

The robot stood on the ground under the whole-body controller. During one stand, the [complementary filter](../../velocity-estimation/markdown/velocity-estimation.md) of the pelvis velocity estimate was switched off and on again three times. With the filter off, the controller uses the low-pass leg odometry instead.

![Pelvis velocity estimate and joint velocity over the stand, with the three sections where the filter was off](../doc/jitter_test_pelvis_vs_joint_velocity.svg)

* With the filter on, the pelvis velocity estimate and the joint velocity are both flat.
* Each time the filter was switched off, both turned jagged within 0.1 to 0.3 s.
* Each time it was switched back on, both went quiet again within about 0.3 s.

The speed of the leg joints was about 0.012 rad/s in the quiet state and 0.12 to 0.49 rad/s in the three sections with the filter off, which is 10 to 40 times larger.

The clip below is a camera recording of the legs during this test. The legs jitter in two bursts, a short one and a long one. The trace under the picture is the leg motion measured from the video itself, with the bursts shaded.

<video controls muted playsinline preload="metadata" style="width: 100%; max-width: 720px;">
  <source src="../../doc/jitter_test_highlights.mp4" type="video/mp4">
</video>

![The first half second after one switch-off: the pelvis velocity estimate and the joint velocity start to oscillate together](../doc/jitter_test_switch_off_raw.svg)

After a switch-off, the pelvis velocity estimate and the joint velocity start to oscillate together and at the same frequency.

### Likely Mechanism

![Filter off: the velocity estimate comes from the leg joints, and the estimate and the leg torque feed each other](../doc/jitter_filter_off_with_humanoid.svg)

Without the complementary filter, the pelvis velocity comes from the leg joints. The controller turns that velocity into leg torque, the torque moves the leg joints, and the moving joints change the velocity estimate again. The loop feeds itself and the oscillation grows.

![Filter on: the fast part of the velocity comes from the accelerometer, and the robot stays quiet](../doc/jitter_filter_on_with_humanoid.svg)

With the complementary filter, the fast part of the velocity comes from the accelerometer, and the leg joints only correct it slowly. The loop through the leg joints is cut, and the robot stays quiet.

This mechanism fits the data, but it was not tested directly. The traces in the two illustrations are schematic.

### Limits

The study is one standing run, and the three sections with the filter off lasted between 1 and 5 s. That is enough to see that jitter starts and stops with the filter, but not enough to say how large it finally gets.

## Case 2: Motor Impedance Gains

This study is pending. It will cover three cases:

* Position gain \(K_p\) too large.
* Velocity gain \(K_d\) too small.
* Velocity gain \(K_d\) too large.

## Current Use

The complementary filter stays on while the robot stands.
