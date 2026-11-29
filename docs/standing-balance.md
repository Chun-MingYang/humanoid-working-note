# Standing Balance: Light and Heavy Model

The Unitree G1 stands on the ground under the whole-body controller. Two standing runs used the same command and the same settings, and differed only in the MuJoCo model that the controller loads. The model mass is also the mass used by the MPC.

| | Light model | Heavy model |
|---|---|---|
| Model mass | 33.34 kg | 39.02 kg |
| Standing time analysed | 65 s | 71 s |

In both runs, both feet stayed on the ground, no solver failed, and no watchdog tripped.

## Result

![Pelvis shift to the left and left knee angle while standing, for the light and the heavy model](figures/standing_test_light_vs_heavy.svg)

Time is measured from the moment the whole-body controller took over. The shift is computed from the leg joints, so it is the movement of the pelvis over the feet.

* With the light model, the robot stood still for about 24 s. The pelvis then moved about 27 mm to the left in four steps over 6.5 s and stayed there.
* With the heavy model, the pelvis settled 3 mm to the left in the first 5 s and then stayed within 1 mm.

The light model also stands lower. Both knees are about 2° more bent than with the heavy model, and the pelvis is about 2 mm lower.

The two recordings below show the robot from the front in each run. The robot faces the camera, so its left side is on the right of the picture.

<div style="display: flex; gap: 2%; margin-bottom: 24px;">
  <figure style="width: 49%; margin: 0;">
    <img src="../figures/light_model_drift.gif" alt="Front view of the robot standing with the light model: the pelvis shifts to the robot's left" style="width: 100%; aspect-ratio: 558 / 718; object-fit: cover; display: block;">
    <figcaption>Light model: the pelvis shifts to the robot's left.</figcaption>
  </figure>
  <figure style="width: 49%; margin: 0;">
    <img src="../figures/heavy_model_not_drift.gif" alt="Front view of the robot standing with the heavy model: the robot stays in place" style="width: 100%; aspect-ratio: 558 / 718; object-fit: cover; display: block;">
    <figcaption>Heavy model: the robot stays in place.</figcaption>
  </figure>
</div>

## The First Slip

![The first slip with the light model: the left knee gives way, then the pelvis slides left](figures/standing_test_first_slip.svg)

The shift is a slip in steps, not a steady drift. In the first step, the left knee bent about 0.7° in 0.4 s while the pelvis had moved sideways by less than 2 mm. The sideways slide of about 7 mm came in the half second after, once the knee had stopped. The right knee did not move.

The order is therefore: the left knee gives way, then the pelvis slides to the left. Steps with pauses between them are what a joint held by friction does when it lets go and catches again.

## Likely Cause

![Front view of the robot with each model: with the light model the planned support is too small, the left knee sags and the pelvis slides left](figures/standing_light_vs_heavy_with_humanoid.svg)

The force between the feet and the ground is always the real weight of the robot. What changes with the model is the force the controller plans, and with it the leg torque it sends. The motion in the illustration is exaggerated; the real shift was about 30 mm.

![Vertical force planned by the controller with each model, next to an earlier estimate of the robot weight](figures/standing_test_planned_support.svg)

The controller plans 330 N with the light model and 383 N with the heavy model. An earlier estimate from a walking recording put the robot at roughly 37 to 41 kg. If that is right, the light model plans only about 81 to 90 % of the real weight, and joint friction has to carry the rest. The legs are under-supported, the left knee slowly sags, then gives way, and the pelvis slides after it.

Two more observations hold for both runs. They do not explain the difference between the models, but they explain the direction and why the shift stays:

* The controller pushes the robot to the left with about 10 N all the time, in response to a small offset in the velocity estimate.
* Nothing in the controller pulls the pelvis back to the middle between the feet, so once it has slid, it stays there.

The left knee is the one that gives way because the left foot stood about 3 cm in front of the right one, which leaves the left knee more bent and working harder.

## How Sure This Is

* **Well supported:** the shift is real and happens in steps, the left knee moves first, the light model stands lower, and the heavy model did not slip.
* **Supported but not proven:** that the cause is too little planned support. It rests on one run per model and on a robot weight that was never measured directly.

## Next Steps

1. Use the heavy model as the standard for standing.
2. Repeat the comparison, with several runs per model.
3. Weigh the robot with a scale under the feet.
