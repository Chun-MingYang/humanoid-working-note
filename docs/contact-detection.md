# How to Detect Contact?

Two approaches are explored for detecting foot contact on a humanoid robot: kinematics-based detection and torque-based detection.

## Kinematics-Based Detection

Foot contact is estimated from the relative height of the feet, computed using joint encoder measurements and pelvis orientation.

A foot is considered in contact when its clearance is below a certain threshold.

![Kinematics-based contact detection](figures/kinematics_contact_detection_with_humanoid.svg)

The fundamental limitation is that this method detects geometric proximity, not load. A foot below the height threshold is reported as in contact even when it carries no weight. And because height is measured relative to the lowest foot rather than the actual ground, the method cannot detect when both feet are airborne.
## Torque-Based Detection

Foot contact is estimated from the ground reaction force inferred from motor torque measurements.

Under a quasi-static assumption,

\[
J^\mathsf{T}F \approx g-\tau_{\mathrm{est}}.
\]

The estimated vertical ground reaction force is used to determine whether the foot is supporting a load.

![Torque-based contact detection](figures/tau_est_contact_detection_with_humanoid.svg)

Unlike kinematics-based detection, this approach relies on physical interaction rather than geometric proximity. 

## Hardware Experiments
The robot stood under the Unitree default controller while both contact detection programs ran at the same time on the same sensor data. An experimenter moved the robot through three conditions: weight manually shifted onto the left foot, weight manually shifted onto the right foot, and lifted off the floor by a gantry with both feet in the air. In each condition, the contact flags reported by the two methods were compared against the known loading condition.

**Weight on the Left Foot**

The experimenter moved the robot to the left until the right foot left the ground. Only the left foot was carrying the robot's weight.

![Weight on the left foot](figures/contact_test_weight_on_left.svg)

**Weight on the Right Foot**

The experimenter moved the robot to the right until the left foot left the ground. Only the right foot was carrying the robot's weight.

![Weight on the right foot](figures/contact_test_weight_on_right.svg)

**Both Feet Airborne**

The gantry lifted the robot until both feet left the ground. The experimenter then placed a foot under the robot's right foot.

![Robot lifted off the floor](figures/contact_test_lifted.svg)


## Practical Insights

- Torque-based detection is more trustworthy than kinematics-based detection, at least for locomotion.
- The simplicity of kinematics-based detection may make it more useful for manipulation (see later).

