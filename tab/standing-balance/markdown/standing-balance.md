# What If the Model Is Incorrect?


Model-based controllers rely on the robot's physical parameters to compute contact forces and joint torques. This experiment investigates how model mass affects standing balance on a humanoid robot.

## Hardware Experiments

Two standing experiments are conducted with identical MPC + WBC settings, differing only in the model (XML) mass.

| Model | Mass |
|---|---:|
| Light model (XML) | 33.34 kg |
| Heavy model (XML) | 39.02 kg |

## Experimental Results

![Standing balance comparison](../doc/standing_test_light_vs_heavy.svg)

With the light model, the pelvis gradually shifts 27 mm to the left through a series of discrete movements. With the heavy model, the robot remains nearly stationary after the initial settling. The robot also stands with slightly more bent knees when using the light model.

<div style="display: flex; gap: 2%; margin-bottom: 24px;">
  <figure style="width: 49%; margin: 0;">
    <img src="../../doc/light_model_drift.gif" alt="Standing with the light model" style="width: 100%; aspect-ratio: 558 / 718; object-fit: cover; display: block;">
    <figcaption>Light model: the pelvis shifts sideways.</figcaption>
  </figure>
  <figure style="width: 49%; margin: 0;">
    <img src="../../doc/heavy_model_not_drift.gif" alt="Standing with the heavy model" style="width: 100%; aspect-ratio: 558 / 718; object-fit: cover; display: block;">
    <figcaption>Heavy model: the robot remains nearly stationary.</figcaption>
  </figure>
</div>

## How Does the Pelvis Shift?

![Joint motion preceding the pelvis shift](../doc/standing_test_first_slip.svg)

The pelvis does not drift continuously. Instead, it moves in discrete steps.

The left knee bends before the pelvis shifts sideways, suggesting that the pelvis movement originates from changes in leg configuration (knee bending).

A likely cause of the knee bending is joint friction combined with too little knee torque. With the light model, gravity slowly pushes the knee to bend, but friction holds it still until the push grows large enough to overcome it. The knee then slips a small amount and sticks again. This stick-slip cycle would explain why the pelvis moves in steps rather than drifting smoothly. **Note:** This mechanism is only a hypothesis and has not been experimentally verified.
 
## Why Does Model Mass Matter?

During static standing, the planned vertical ground reaction force is approximately

\[
F_{z,L}+F_{z,R}=m_{\mathrm{model}}g.
\]

An underestimated model mass leads to insufficient planned support force and potentially insufficient joint torque.

![Effect of model mass on standing balance](../doc/standing_light_vs_heavy_with_humanoid.svg)

![Comparison of planned support forces](../doc/standing_test_planned_support.svg)

The planned vertical support forces are:

| Model | Planned Support Force |
|---|---:|
| Light model | 330 N |
| Heavy model | 383 N |

If the actual robot is heavier than the model, joint feedback and passive mechanical effects must compensate for the missing support torque.

This may explain why the knees bend further and the pelvis shifts when using the light model.



## Practical Insights

- An accurate robot description file (XML or URDF) is essential for stable control.

