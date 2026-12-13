# How to design PD from mechanical principles?

#### Actuation Chain 
```
[actuator]-[gearbox]-[linkage]
```
And its model equation:
```
( J_rotor*(g1*g2)^2 + J_1*g2^2 + J_2 + J_linkage(q) ) * qddot = tau_ff + tau_pd - tau_load
```
Where g1 and g2 can be found in the manufacturer's manual, and J_rotor, J_1, and J_2 can be calculated from the CAD.

#### Mechanical Principle 
```
Kp = J * omega_n^2
Kd = 2 * zeta * sqrt(J * Kp)

J       : effective inertia
omega_n : undamped natural frequency
zeta    : damping ratio
```
The workflow: {omega_n, zeta, J} >>> {Kp, Kd} where {omega_n, zeta} are the engineer's design variables, and J is inherent to the system.


#### Engineering Decision 

We ignore J_linkage(q):
```
J_est : J_rotor*(g1*g2)^2 + J_1*g2^2 + J_2
```
Why: because J_est becomes constant, invariant to the pose q.

However: J_est will be underestimated

Compensation: To compensate for the underestimated J, we increase the
design damping ratio zeta because

```
zeta_real = zeta * sqrt(J / J_true)
```
#### Example
From 
```
@article{liao2026beyondmimic,
  title={Beyondmimic: From motion tracking to versatile humanoid control via guided diffusion},
  author={Liao, Qiayuan and Truong, Takara E and Huang, Xiaoyu and Gao, Yuman and Tevet, Guy and Sreenath, Koushil and Liu, C Karen},
  journal={Science Robotics},
  volume={11},
  number={117},
  pages={eadx8924},
  year={2026},
  publisher={American Association for the Advancement of Science}
}
```
Where

<div id="pd-gain-table-widget" data-fn="27.5" data-zeta="2.1"></div>
<script src="../../src/pd_gain_table_widget.js"></script>

#### 