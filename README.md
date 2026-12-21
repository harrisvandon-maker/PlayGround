# PlayGround

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Created using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/harrisvandon-maker/PlayGround)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/harrisvandon-maker/PlayGround)

- 🎮 [Open the project](https://go.ondev.store/harrisvandon-maker/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/harrisvandon-maker/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/harrisvandon-maker/PlayGround).
- 🛠️ [Check build runs](https://github.com/harrisvandon-maker/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/harrisvandon-maker/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/harrisvandon-maker).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->

---

## ASTRA // Orbital Siege

A 3D, turn-based orbital base-defense game rendered with Three.js. Defend the planet **Vesper**, deploy up to three turrets, and use the sun's gravity to sling projectiles into hostile worlds before they break your shields.

### Features

- Real-time 3D orbital system with procedural planet textures, a solar flare, starfield, nebula, and asteroid belt.
- Gravity-bent projectile simulation with a live dashed trajectory preview and solution-lock readout.
- Three weapon types: Kinetic array, Plasma lance, and Gravimetric coil.
- Turn phases for building, aiming, and enemy retaliation, including planetary orbit shifts and shield recharge.
- Mouse/touch camera orbit, wheel/pinch zoom, and raycast planet selection.
- Responsive desktop and mobile layout, sound toggle, help manual, victory, defeat, and restart states.

### Controls

| Action | Control |
| --- | --- |
| Orbit camera | Drag the battlefield |
| Zoom camera | Mouse wheel or pinch |
| Select hostile world | Click/tap a planet, or use the hostile list |
| Build | Choose a weapon card and press **Deploy weapon** |
| Aim | Move the trajectory and launch velocity sliders |
| Fire | Press **Fire weapon** |
| End cycle | Press **End turn** to advance orbits and trigger enemy attacks |

### Run

Open `index.html` through any static server, or run the project start script (`./start.sh`). Three.js r160 is vendored locally at `vendor/three.module.js`, so no runtime CDN is required.
