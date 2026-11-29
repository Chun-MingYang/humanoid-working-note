# How to Estimate Velocity?

Two approaches are explored for estimating pelvis velocity: leg odometry and a complementary filter combining leg odometry with IMU measurements.

## Odometry-Based Estimation

Leg odometry estimates pelvis velocity by assuming that the stance foot is stationary.

The velocity of the stance foot is

\[
\mathbf v_{\mathrm{foot}}
=
\mathbf v_{\mathrm{pelvis}}
+
J_{\omega}(q)\boldsymbol\omega_{\mathrm{pelvis}}
+
J_j(q)\dot{\mathbf q}_j.
\]

Assuming zero stance foot velocity, the estimated pelvis velocity is

\[
\hat{\mathbf v}_{\mathrm{odom}}
=
-\left(
J_{\omega}(q)\boldsymbol\omega_{\mathrm{pelvis}}
+
J_j(q)\dot{\mathbf q}_j
\right).
\]

![Odometry-based velocity estimation](figures/velocity_odometry_with_humanoid.svg)

Limitation: the estimate may experience sudden jumps when the stance foot changes and become inaccurate when the stance foot slips.

## Complementary Filter

Another approach is to estimate velocity by integrating acceleration measured by the IMU. However, integration errors accumulate over time, resulting in velocity drift.

![Accelerometer integration](figures/velocity_accelerometer_with_humanoid.svg)

A complementary filter combines accelerometer integration with leg odometry:

\[
\hat{\mathbf v}[k]
=
(1-\alpha)
\left(\hat{\mathbf v}[k-1]+\Delta t\,\mathbf a[k]\right)
+
\alpha\,\hat{\mathbf v}_{\mathrm{odom}}[k].
\]

The accelerometer captures short-term motion, while leg odometry corrects long-term drift.

![Complementary filter](figures/velocity_complementary_filter_with_humanoid.svg)

## Hardware Experiments

The robot is controlled through the Unitree high-level API and commanded to walk forward at 0.3 m/s. The estimation program runs in the background at the same time and does not affect the walking.

Three velocity estimation methods are compared during forward walking:

- Raw odometry
- Low-pass filtered odometry
- Complementary filter

**Velocity Estimation During Walking**

![Velocity estimation comparison](figures/velocity_test_traces.svg)

Raw odometry exhibits sudden jumps at foot switches. Low-pass filtering reduces these jumps, while the complementary filter provides a smoother estimate.

**Effect of Foot Switching**

![Velocity estimates around foot switches](figures/velocity_test_foot_switches_lined_up.svg)

Aligning the velocity estimates around foot switches reveals how each method responds to changes in the stance foot.

![Velocity change by estimation method](figures/velocity_test_jump_by_method.svg)

The typical velocity change within 20 ms of a foot switch is:

| Method | Velocity Change |
|---|---:|
| Raw odometry | 0.224 m/s |
| Low-pass odometry | 0.082 m/s |
| Complementary filter | 0.026 m/s |

**Effect of Odometry Weight**

![Effect of odometry weight](figures/velocity_test_jump_by_weight.svg)

Reducing the odometry weight decreases the disturbance caused by foot switching, but further reduction eventually provides no additional improvement.

## Practical Insights

- Leg odometry is sensitive to foot switching and foot slippage.
- Accelerometer integration provides continuous velocity estimates but suffers from accumulated drift.
- The complementary filter combines the strengths of both estimation methods.
- Selecting the odometry weight involves balancing foot-switch disturbances against drift correction.
- A smoother velocity estimate does not necessarily mean a more accurate estimate.
