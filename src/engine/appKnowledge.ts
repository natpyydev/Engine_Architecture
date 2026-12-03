/**
 * Facts about THIS app (Physics Engine Lab), shared by the offline knowledge base and the language-model
 * system prompt so both always say the same thing. Plain text only, no imports (the AI worker uses it too).
 */

export const APP_IDENTITY =
  'Physics Engine Lab was built by Group 6 of Muntinlupa National High School (MNHS Main, STEM strand) for the Physics 2 Performance Task. ' +
  'It is an interactive 3D four-stroke V8 engine that follows the Otto cycle, with real-time thermodynamics (heat input, efficiency, net work, power), ' +
  'heat conduction through the cylinder wall, and thermal expansion of the bore. Students change the engine and watch the physics respond live. ' +
  'It works fully offline.';

export const APP_GESTURES =
  'Hand Control (webcam AR gestures, optional, turn it on with the Hand Control button in the header):\n' +
  '1. Open hand (4 or more fingers extended), move up or down: sets engine RPM / throttle from 500 to 7000 RPM.\n' +
  '2. One-hand pinch (thumb and index finger together) and drag: rotates / orbits the 3D engine camera.\n' +
  '3. Two-hand spread (both hands moving apart or together): sets the Explode View from 0% to 100%.\n' +
  '4. Thumbs up or peace / victory sign (2 fingers): shifts the gearbox up one gear (+1).\n' +
  '5. Closed fist held for about 0.6 seconds: toggles Play / Pause.\n' +
  'Tip: keep your hand fully inside the camera view with good light. The readout pill and the 21-point hand skeleton show what the app sees.';

export const APP_THEMES =
  'There are 6 themes in the top-right switcher: Deep Space (dark), Light, Red Room, Moss Green, Ultra and Christmas. Each theme changes the colours of the panels, the 3D studio, the combustion glow, the hand skeleton and the P-V diagram, ' +
  'and most have their own background music (Deep Space ambient pad, Red Room dark synth, Moss Green warm electric-piano nature-lab pad). ' +
  'Ultra is the thermal-reactive theme: it watches the live thermal stress ratio (cylinder wall temperature divided by the material service limit). ' +
  'Below 0.75 it uses the Moss Green look and music; from 0.75 up to 1.0 (caution) the accents, 3D rim lighting, flames, P-V curve and hand skeleton shift to warm amber / gold (#f59e0b); ' +
  'at 1.0 or more (overheat) everything, including the music, turns into the Red Room crimson alert (#ff1e42), and it cools back down automatically when the wall temperature drops. Try it with the Thermal Overheat preset. ' +
  'Christmas is a festive December theme: deep pine-evergreen surfaces, crimson and gold accents, snow-white text, gently falling 3D snowflakes around the engine, golden-red combustion glow, ' +
  'a gold and crimson hand skeleton and P-V curve, and a Christmas music track (turn Music on; it pauses when you switch theme or leave the app).';

export const APP_PRESETS =
  'Quick Presets (top of the control panel) set RPM, heat input Q_in, displacement and cylinder material in one click: ' +
  'Cold Idle (900 rpm, 40% heat, 3.5 L, Cast Iron); Peak Efficiency (3500 rpm, 100% heat, 5.0 L, Aluminum Alloy); ' +
  'Thermal Overheat (6500 rpm, 150% heat, 6.5 L, Titanium, so the wall temperature passes the material limit and the OVERHEATING warning appears); ' +
  'High Conduction (2800 rpm, 120% heat, 4.97 L, Aluminum Alloy, the material with the highest thermal conductivity k = 150 W/(m·K)).';

export const APP_FEATURES =
  'App features: ' +
  '(1) Controls: Heat Input Q_in (20% to 150%), total Displacement (3.5 L to 6.5 L, bore and stroke scale together), Cylinder Material (Aluminum Alloy, Cast Iron, Forged Steel, Titanium) and Engine speed (500 to 7000 rpm). ' +
  '(2) 6-speed gearbox with Neutral: shift up with the E key, shift down with the Q key (or the on-screen buttons). ' +
  '(3) Three 3D view modes: Normal, Cutaway and Exploded (with an explode slider). ' +
  '(4) Slow-motion time scales 0.25x, 0.5x and 1x, plus an animation speed setting, to watch intake, compression, power and exhaust. ' +
  '(5) Presentation Mode: press H (desktop) to hide the panels for live demos. ' +
  '(6) Auto-Orbit: the camera slowly circles the engine for showcasing. ' +
  '(7) Results panel and live P-V diagram with efficiency, net work, power, wall temperature and bore growth. ' +
  '(8) Six themes: Deep Space, Light, Red Room, Moss Green, Ultra (thermal-reactive: green, amber, then crimson as the wall heats up) and Christmas. ' +
  '(9) Procedural audio, synthesised in the browser: V8 engine sound, theme background music (BGM; the Christmas theme plays a bundled MP3) and sound effects, plus text-to-speech so the tutor can read answers aloud. ' +
  '(10) The AI Tutor (this assistant) works offline with a built-in knowledge base, and can use an optional downloaded language model.';

/** Compact version for the small language model's system prompt. */
export const APP_PROMPT_FACTS =
  'ABOUT THIS APP (always correct, use it when asked about the app): ' +
  'Physics Engine Lab was built by Group 6 of Muntinlupa National High School (MNHS Main, STEM) for the Physics 2 Performance Task. ' +
  'It simulates an interactive 3D four-stroke V8 Otto-cycle engine with real-time thermodynamics, conduction and thermal expansion, fully offline. ' +
  'Hand gestures (webcam): open hand with 4+ fingers moving up/down = engine RPM/throttle 500-7000; one-hand pinch (thumb+index) and drag = orbit the camera; ' +
  'two hands moving apart/together = Explode View 0-100%; thumbs up or peace sign (2 fingers) = shift gear up (+1); closed fist held about 0.6 s = play/pause. ' +
  'Features: 6-speed gearbox (E shifts up, Q shifts down), view modes Normal/Cutaway/Exploded, 6 themes (Deep Space, Light, Red Room, Moss Green, Ultra thermal-reactive green/amber/crimson, Christmas), ' +
  'slow motion 0.25x/0.5x/1x, Presentation Mode (H key), Auto-Orbit, procedural V8 engine sound, theme BGM (Christmas plays an MP3) and text-to-speech, ' +
  'and 4 Quick Presets: Cold Idle (900 rpm, 40% heat, 3.5 L, Cast Iron), Peak Efficiency (3500 rpm, 100%, 5.0 L, Aluminum), ' +
  'Thermal Overheat (6500 rpm, 150%, 6.5 L, Titanium), High Conduction (2800 rpm, 120%, 4.97 L, Aluminum, highest k).';
