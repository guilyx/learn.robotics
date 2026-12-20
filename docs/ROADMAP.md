# Roadmap

- **Phase 1 (done):** the platform, forked from learn.ai: lesson engine, Python in the browser, accounts (passkeys, email codes, QR sign-in), progress sync, study plans, email platform, notifications and admin. Setup and deploy steps: [SETUP.md](SETUP.md).
- **Phase 2 (done):** the robotics course. The "Blueprint" brand, a robotics drawing kit for visuals, a live particle-filter hero, and ten chapters in three acts, each with interactive simulations, quick checks, Python exercises and a project.

## Next

- **A 3D chapter.** Everything so far is planar on purpose. A chapter on 3D rotations (rotation matrices, Euler angles and their gimbal lock, quaternions) and a 6-DOF arm would bridge to real hardware.
- **Dynamics.** Mass, torque and why a fast arm needs more than kinematics: a short chapter before feedback control, or a deep-dive track inside it.
- **ROS 2 bridge.** A capstone that maps every concept to its ROS 2 counterpart (tf2 frames, nav2 planners, AMCL, slam_toolbox) so learners can move to a real robot or simulator.
- **Project submissions** with pass rates per milestone in the admin.
- **Web push** for the bell's notices (the notifications table and per-kind switches are ready for a third channel).
- **Placement quiz** to suggest a start chapter.
- **Spaced-repetition review cards** built from each lesson's quizzes.
- **Shareable project pages**, e.g. a learner's map from chapter 8 or their trained policy from chapter 10.
