# Roadmap

- **Phase 1 (done):** the platform, forked from learn.ai: lesson engine, Python in the browser, accounts (passkeys, email codes, QR sign-in), progress sync, study plans, email platform, notifications and admin. Setup and deploy steps: [SETUP.md](SETUP.md).
- **Phase 2 (done):** the robotics course. The "Blueprint" brand, a robotics drawing kit for visuals, a live particle-filter hero, and sixteen chapters in four acts (from the sense–think–act loop to wheels, arms, legs, wings and learning), each with interactive simulations, quick checks, Python exercises and a project.

## Next

- **A 3D chapter.** Everything so far is planar on purpose. A chapter on 3D rotations (rotation matrices, Euler angles and their gimbal lock, quaternions) and a 6-DOF arm would bridge to real hardware.
- **Full dynamics.** The manipulators chapter covers gravity torques; a deeper track on equations of motion, computed-torque control and impedance control would follow it.
- **Multi-robot systems.** Fleets of AMRs sharing a warehouse: traffic rules, task allocation, swarms.
- **ROS 2 bridge.** A capstone that maps every concept to its ROS 2 counterpart (tf2 frames, nav2 planners, AMCL, slam_toolbox) so learners can move to a real robot or simulator.
- **Project submissions** with pass rates per milestone in the admin.
- **Web push** for the bell's notices (the notifications table and per-kind switches are ready for a third channel).
- **Placement quiz** to suggest a start chapter.
- **Spaced-repetition review cards** built from each lesson's quizzes.
- **Shareable project pages**, e.g. a learner's map from chapter 8 or their trained policy from chapter 10.
