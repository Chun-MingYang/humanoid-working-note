# What is Watchdogs?

Watchdogs monitor the robot's state and override the controller when unsafe conditions are detected. Two watchdogs are implemented: the joint watchdog and the pelvis watchdog.

![Watchdog chain](figures/watchdog_chain.svg)


## Joint Watchdog

The joint watchdog monitors joint velocity and position tracking error. It triggers when either quantity exceeds its safety limit:

\[
|\dot q_i| > \dot q_{\max,i}
\qquad\text{or}\qquad
|q_{\mathrm{ref},i}-q_i| > e_{\max,i}.
\]

The condition must persist for several consecutive control ticks to avoid false triggers caused by measurement noise.


![Joint watchdog](figures/watchdog_joint_with_humanoid.svg)

Once triggered, the controller is overridden by a damping command that brakes joint motion.

## Pelvis Watchdog

The pelvis watchdog monitors the robot's overall stability through pelvis tilt and height.

It triggers when

\[
\theta > \theta_{\max}
\qquad\text{or}\qquad
h < h_{\min}.
\]

Once triggered, the commanded torque is gradually reduced to zero.

![Pelvis watchdog](figures/watchdog_pelvis_with_humanoid.svg)

The pelvis height check requires a meaningful ground reference and is therefore disabled while the robot is hanging.


## Hardware Experiments

The watchdogs are tested by manually disturbing the robot while it hangs from a gantry. The robot is set to zero-torque mode while the watchdog program runs in the background. 

Swinging the arm or the leg (see below 1, 2) drives a joint velocity past its limit, which triggers the joint watchdog and activates damping. Tilting the whole robot past the tilt limit (see below 3) triggers the pelvis watchdog and releases the robot.

![Watchdog test by hand](figures/watchdog_test_storyboard.svg)

Experiment Video:


<video controls muted playsinline preload="metadata" style="width: 100%; max-width: 720px;">
  <source src="../videos/watchdog_test_highlights.mp4" type="video/mp4">
</video>

## Practical Insights
Watchdogs are particularly important when working with hardware. Unlike in simulation, where we can afford to let the robot fall, hardware experiments have higher stakes. One way to accelerate hardware development is to reduce the mental pressure associated with the fear of damaging the robot. With well-designed watchdogs, we can experiment with greater confidence and interact physically with the robot when it is safe to do so. Such hands-on interactions often provide valuable engineering intuition.
