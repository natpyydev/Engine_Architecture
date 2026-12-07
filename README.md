# Physics Engine Lab

Interactive 3D simulation of a four-stroke **Crossplane V8** engine with live thermodynamics.

**Muntinlupa National High School Main · STEM Strand · Physics 2 Performance Task · Group 6**

Based on the open-source project "3D Engine Lab" by [shuen-05/Engine_Architecture](https://github.com/shuen-05/Engine_Architecture) (MIT License).

## Use it

| Platform | How |
| --- | --- |
| **Web app** (iPhone, iPad, laptop) | Open <https://natpyydev.github.io/Engine_Architecture/>. After one visit it works **offline** and can be added to the Home Screen / installed as an app. |
| **Android** (`.apk`) | GitHub **Releases** > latest release > download `Physics-Engine-Lab-Android.apk`, open it and allow "install unknown apps". |
| **Windows** (`.exe` / `.msi`) | GitHub **Releases** > download the NSIS `.exe` setup or the `.msi` installer and run it. |
| **macOS** (`.dmg`) | GitHub **Releases** > download the universal `.dmg` (Apple Silicon and Intel), drag the app to Applications. First launch: right-click > Open. |

Installers are built by GitHub Actions (`.github/workflows/build-installers.yml`) on every `v*` tag, or by hand from the Actions tab.

## Features

* **3D Crossplane V8**: procedural block, pistons, rods, crankshaft, cams and valves, with Normal, Cutaway and Exploded views, camera presets, Auto-Orbit and 0.25x / 0.5x / 1x slow motion.
* **6-speed gearbox** with Neutral: `E` shift up, `Q` shift down, clutch-shift rpm glide and redline protection.
* **6 visual themes**: Light, Deep Space, Red Room, Moss Green, **Ultra** (thermal-reactive: green, amber, then crimson as the cylinder wall nears its limit) and Christmas.
* **AR Webcam Hand Gesture Controls** (optional, runs on-device with MediaPipe), see the table below.
* **J.A.R.V.I.S. Voice Commands** (optional): the **Voice** button in the header listens through the browser's built-in speech recognition (0 MB added), see the table below.
* **Click-to-Inspect**: tap any 3D part to see its material, mass, role and live temperature / thermal expansion.
* **Quick Presets**: Cold Idle, Peak Efficiency, Thermal Overheat, High Conduction (rpm, heat input, displacement and material in one click).
* **Guided Defense Tour**: the **Guided Tour** button in the header runs 5 short steps (V8 kinematics, First Law / Otto cycle, wall conduction, thermal expansion, hand controls and AI Tutor) that set the camera, theme and physics for you. Use Next / Previous / Exit, or the arrow keys and `Esc`.
* **Procedural audio**: synthesised V8 engine sound, theme background music (BGM) and effects, plus text-to-speech for the tutor.
* **CSV Telemetry Export**: download every input and calculated output from the Results panel.
* **Offline Technical Binder AI Tutor**: answers physics questions and explains every section of our Technical Binder. It uses a built-in knowledge base and an optional small language model that runs fully in your browser.
* **Offline PWA**: manifest + service worker cache the whole app after the first visit (browser build only).

### Controls

| Control | Effect |
| --- | --- |
| Heat Input (Q_in), 20 to 150 % | peak temperature and pressure, efficiency, flame colour |
| Displacement, 3.5 to 6.5 L | bore and stroke, piston travel, power |
| Cylinder Material | thermal conductivity k, wall temperature, heat loss, thermal expansion |
| Engine speed, 500 to 7000 rpm | power, fuel use, animation and sound |

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `Q` | Shift down |
| `E` | Shift up |
| `H` | Hide / show the panels (Presentation mode, desktop) |

### Hand gesture reference

| Gesture | Action |
| --- | --- |
| Open hand (4+ fingers), move up / down | Engine RPM / throttle, 500 to 7000 |
| One-hand pinch (thumb + index) and drag | Orbit the camera |
| Two hands moving apart / together | Explode view, 0 to 100 % |
| Thumbs up or peace sign | Shift up one gear |
| Closed fist held about 0.6 s | Play / Pause |

Tip: keep your hand fully in view with good light.

### J.A.R.V.I.S. voice commands

Click **Voice** in the header and allow the microphone. Say a phrase, optionally starting with "Jarvis" or "Hey Jarvis"; the lab answers out loud and a pill at the top of the 3D view shows what it heard. The button is hidden in browsers without speech recognition (Chrome, Edge and Safari have it; Chrome and Edge need an internet connection for it, and Android / desktop app shells may not support it).

| Say | Action |
| --- | --- |
| "mask on", "engage AR", "hand control on", "camera on" | Hand Control + AR backdrop ("Mask engaged") |
| "mask off", "disengage AR", "hand control off", "camera off" | Hand Control off ("Standing by") |
| "explode" / "assemble", "normal view" / "cutaway" | Exploded view (75 %) / Normal view / Cutaway view |
| "shift up", "gear up" / "shift down", "gear down" | Gearbox +1 / -1 |
| "idle" / "rev", "full throttle", "redline" | 900 rpm / 6500 rpm |
| "set rpm 3000" | Any rpm, clamped to 500 to 7000 |
| "ultra", "red room", "deep space", "moss green", "christmas", "light theme" | Switch theme |
| "cold idle", "peak efficiency", "thermal overheat", "high conduction" | Quick Presets |
| "pause", "stop simulation" / "play", "resume", "start" | Pause / play |
| "slow motion" / "normal speed" | 0.25x / 1x |
| "hide UI", "presentation mode" / "show UI" | Presentation mode on / off |

## Run from source

```bash
npm install        # also copies the ONNX Runtime and MediaPipe wasm files into public/
npm run dev        # development server
npm run build      # type-check (strict) + production build into dist/
npm run preview    # serve the production build at http://localhost:4173
```

Build size: `scripts/copy-ort-wasm.mjs` copies only the single ONNX Runtime `.mjs` + `.wasm` pair the tutor needs; the copied `public/ort-wasm*` and `public/mediapipe/wasm/` files are git-ignored and regenerated by `postinstall` / `prebuild`.

## Code map

```
src/
  main.tsx                   entry point, theme provider, offline service worker registration
  App.tsx                    layout, animation loop, gearbox, shortcuts, shared state
  theme.tsx                  6 themes + Ultra thermal stages
  components/
    ControlPanel.tsx         sliders, presets, material, views
    GearboxSection.tsx       6-speed gearbox UI
    ResultsPanel.tsx         live results, CSV export
    PVDiagram.tsx            live pressure-volume diagram of cylinder 1
    GuidedTour.tsx           5-step Guided Defense Tour narration card
    HandControlOverlay.tsx   webcam AR hand-gesture overlay
    PhysicsAssistant.tsx     offline Technical Binder AI Tutor drawer
    JarvisVoiceControl.tsx   Voice mic button and HUD pill
    AudioControls.tsx, ThemeToggle.tsx, IntroOverlay.tsx, DisplacementControl.tsx, LabUi.tsx
  engine/                    physics, no graphics
    engineParams.ts          bore, stroke, heat input, material, derived volumes
    cylinderMaterials.ts     k, expansion coefficient, density, service temperature
    thermodynamics.ts        Otto cycle, heat input, wall conduction, power
    kinematics.ts, firingOrder.ts, drivetrain.ts   slider-crank motion, 8-cylinder state, gearbox
    experimentPresets.ts, partInspector.ts, componentSpecs.ts
    physicsKnowledgeBase.ts, appKnowledge.ts, speech.ts   tutor knowledge and text-to-speech
  three/                     3D scene (Three.js)
    V8Assembly.ts, FlowVisualizer.ts, materials.ts, deviceProfile.ts, EngineCanvas.tsx
  vision/handTracker.ts      MediaPipe hand tracking and gesture mapping
  voice/jarvisCommands.ts    J.A.R.V.I.S. voice-command parser and SpeechRecognition listener
  audio/                     procedural V8 sound, BGM, effects
  workers/                   offline AI tutor (transformers.js in a Web Worker)
public/                      logos, manifest.webmanifest, sw.js, copied wasm runtimes
scripts/                     copy-ort-wasm.mjs, copy-mediapipe.mjs, patch-android-manifest.mjs
src-tauri/                   Windows / macOS desktop shell (Tauri v2)
```

## Main equations

* First law over one cycle: W_net = Q_in - Q_out (delta U = 0)
* Efficiency: eta = 1 - Q_out / Q_in; ideal Otto eta = 1 - r^(1 - gamma)
* Wall conduction: q = k A delta_T / d (full wall model: q = (T_gas - T_coolant) / (1/h_g + t/k + 1/h_c))
* Thermal expansion: delta_L = alpha L0 delta_T
* Power = W_net x 8 cylinders x rpm / 120

## License

MIT. Original engine simulation (c) shuen-05, [shuen-05/Engine_Architecture](https://github.com/shuen-05/Engine_Architecture); Physics Engine Lab adaptation by Group 6, MNHS Main STEM. See `LICENSE`.
