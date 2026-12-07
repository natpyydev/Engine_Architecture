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
  'Christmas is a snowy festive winter-night theme: midnight-navy surfaces with a moonlit starry sky, warm gold and crimson accents, snow-white text, a snowy ground with snow-capped pine trees and twinkling lights around the engine, gently falling 3D snowflakes, golden-red combustion glow, ' +
  'a gold and crimson hand skeleton and P-V curve, and a Christmas music track (turn Music on; it pauses when you switch theme or leave the app).';

export const APP_PRESETS =
  'Quick Presets (top of the control panel) set RPM, heat input Q_in, displacement and cylinder material in one click: ' +
  'Cold Idle (900 rpm, 40% heat, 3.5 L, Cast Iron); Peak Efficiency (3500 rpm, 100% heat, 5.0 L, Aluminum Alloy); ' +
  'Thermal Overheat (6500 rpm, 150% heat, 6.5 L, Titanium, so the wall temperature passes the material limit and the OVERHEATING warning appears); ' +
  'High Conduction (2800 rpm, 120% heat, 4.97 L, Aluminum Alloy, the material with the highest thermal conductivity k = 150 W/(m·K)).';

export const APP_VOICE =
  'J.A.R.V.I.S. voice commands (Voice button in the header; needs a microphone and a browser with speech recognition such as Chrome, Edge or Safari; it is hidden where unsupported). ' +
  'Say a phrase, optionally starting with "Jarvis" or "Hey Jarvis". It answers out loud and shows what it heard in a pill at the top of the 3D view. Commands: ' +
  '"mask on" / "engage AR" / "hand control on" / "camera on" turns on Hand Control with the AR backdrop ("Mask engaged"); "mask off" / "disengage AR" / "hand control off" / "camera off" turns it off ("Standing by"). ' +
  '"explode" = Exploded view at 75%; "assemble" or "normal view" = Normal view; "cutaway" = Cutaway view. ' +
  '"shift up" / "gear up" and "shift down" / "gear down" change gear. "idle" = 900 rpm; "rev" / "full throttle" / "redline" = 6500 rpm; "set rpm 3000" sets a number from 500 to 7000. ' +
  'Themes: "ultra", "red room", "deep space", "moss green", "christmas", "light theme". ' +
  'Quick Presets: "cold idle", "peak efficiency", "thermal overheat", "high conduction". ' +
  '"pause" / "stop simulation" and "play" / "resume" / "start"; "slow motion" = 0.25x and "normal speed" = 1x; "hide UI" / "presentation mode" and "show UI".';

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
  'VOICE COMMANDS: the Voice button listens for phrases like "Jarvis, mask on" (hand control + AR), "explode", "assemble", "cutaway", "shift up/down", "idle" (900 rpm), "rev" (6500 rpm), "set rpm 3000", theme names, the 4 preset names, "pause", "play", "slow motion", "hide UI". ' +
  'ABOUT THIS APP (always correct, use it when asked about the app): ' +
  'Physics Engine Lab was built by Group 6 of Muntinlupa National High School (MNHS Main, STEM) for the Physics 2 Performance Task. ' +
  'It simulates an interactive 3D four-stroke V8 Otto-cycle engine with real-time thermodynamics, conduction and thermal expansion, fully offline. ' +
  'Hand gestures (webcam): open hand with 4+ fingers moving up/down = engine RPM/throttle 500-7000; one-hand pinch (thumb+index) and drag = orbit the camera; ' +
  'two hands moving apart/together = Explode View 0-100%; thumbs up or peace sign (2 fingers) = shift gear up (+1); closed fist held about 0.6 s = play/pause. ' +
  'Features: 6-speed gearbox (E shifts up, Q shifts down), view modes Normal/Cutaway/Exploded, 6 themes (Deep Space, Light, Red Room, Moss Green, Ultra thermal-reactive green/amber/crimson, Christmas), ' +
  'slow motion 0.25x/0.5x/1x, Presentation Mode (H key), Auto-Orbit, procedural V8 engine sound, theme BGM (Christmas plays an MP3) and text-to-speech, ' +
  'and 4 Quick Presets: Cold Idle (900 rpm, 40% heat, 3.5 L, Cast Iron), Peak Efficiency (3500 rpm, 100%, 5.0 L, Aluminum), ' +
  'Thermal Overheat (6500 rpm, 150%, 6.5 L, Titanium), High Conduction (2800 rpm, 120%, 4.97 L, Aluminum, highest k). ' +
  'The group also wrote a Technical Binder (Sections 1 to 6: summary, equations and constants, architecture, user guide, data analysis, AI declaration); the tutor can explain every section.';

/* ------------------------------------------------------------------ Technical Binder (structured, offline) */

/** One searchable piece of the Written Technical Binder (or of the app manual). Plain text only. */
export interface BinderEntry {
  id: string;
  /** Binder section 1..6; 0 = whole binder / references / app manual */
  section: number;
  /** Where it lives, e.g. "Section 2.4, Table 2.5" */
  ref: string;
  /** Short reference ids a question can name: "2.4", "table 2.5" (lower case) */
  refs: string[];
  title: string;
  keywords: string[];
  text: string;
  source: 'binder' | 'app';
}

export const BINDER_SECTION_TITLES: Record<number, string> = {
  1: 'Title Page & Executive Summary',
  2: 'Physics Engine & Mathematical Documentation',
  3: 'System Architecture & 3D Visual Blueprint',
  4: 'Applet User Guide & 3-Control Mapping',
  5: 'Simulation Data & Analysis Report',
  6: 'AI Usage Declaration & Member Sign-Off Log',
};

/** One-paragraph map of the whole binder (used by "summarize our binder"). */
export const BINDER_OVERVIEW =
  'Written Technical Binder: "Physics Engine Lab: Four-Stroke V8 Engine Thermodynamics Simulator", Physics 2 Performance Task, Category 1 (Mechanical Heat Engines & Cycles), Muntinlupa National High School, Senior High STEM, Grade 12 STEM - Newton, Group 6, teacher Rico P. Bantiles, submitted December 1, 2026. ' +
  'Reference engine: Lexus LC 500 2UR-GSE 5.0 L V8 (94.0 x 89.5 mm, 12.3:1, firing order 1-5-6-3-4-2-7-8). ' +
  'Six sections plus References: (1) Title Page & Executive Summary; (2) Physics Engine & Mathematical Documentation (equations, constants, two hand-calculated test cases, consistency checks); ' +
  '(3) System Architecture & 3D Visual Blueprint; (4) Applet User Guide & 3-Control Mapping; (5) Simulation Data & Analysis Report (tables 5.1 to 5.4, analysis, limitations, conclusion); (6) AI Usage Declaration & Member Sign-Off Log. ' +
  'The three controls are Heat Input Q_in (Control 1, thermal), Displacement (Control 2, mechanical) and Cylinder Material (Control 3). They act through the First Law, Fourier conduction, linear thermal expansion and the heat-engine efficiency law.';

export const BINDER_ENTRIES: BinderEntry[] = [
  {
    id: 'b-overview', section: 0, ref: 'Binder overview', refs: ['binder'], source: 'binder',
    title: 'Technical Binder: overview and structure',
    keywords: ['binder', 'technical binder', 'written binder', 'paper', 'document', 'sections', 'structure', 'outline', 'table of contents', 'summary', 'summarize', 'what is in'],
    text: BINDER_OVERVIEW,
  },
  {
    id: 'b1-title', section: 1, ref: 'Section 1, title page', refs: ['1'], source: 'binder',
    title: 'Section 1: title page, system and platform',
    keywords: ['title page', 'section 1', 'system title', 'reference engine', 'lexus', 'lc 500', '2ur-gse', 'teacher', 'bantiles', 'submitted', 'date', 'software', 'platform', 'zero cost', 'deped'],
    text:
      'System: Four-Stroke Automotive Engine, V8 Engine Thermodynamics Simulator (Physics Engine Lab), a real-world system in Category 1: Mechanical Heat Engines & Cycles. ' +
      'Reference engine: Lexus LC 500 2UR-GSE, 5.0 L (4,969 cc) naturally aspirated 90° crossplane V8, bore x stroke 94.0 x 89.5 mm, compression ratio 12.3:1, firing order 1-5-6-3-4-2-7-8. ' +
      'Class: Muntinlupa National High School, Senior High STEM, Physics 2, Grade 12 STEM - Newton, Group 6. Teacher: Rico P. Bantiles. Submitted December 1, 2026. ' +
      'Platform: React 18, TypeScript, Three.js r169 (WebGL), Vite 5, Tailwind CSS; all free and open source, fully offline (zero-cost policy, DepEd Order No. 009, s. 2026).',
  },
  {
    id: 'b1-team', section: 1, ref: 'Section 1, team roster', refs: ['1', 'roster'], source: 'binder',
    title: 'Group 6 members and assigned roles',
    keywords: ['member', 'members', 'roles', 'role', 'roster', 'team', 'group 6', 'leader', 'who did', 'who are', 'presenter', 'programmer', 'modeler', 'writer', 'longalong', 'diaz', 'cawaling', 'calabio', 'reformado'],
    text:
      '1. Group Leader / Project Manager: John Nathan A. Longalong. 2. Lead Physics Engineer: Raphael Diaz. 3. Lead 3D Modeler / Animator: Cyrus Bucio Cawaling. ' +
      '4. Script / Code Programmer: John Nathan A. Longalong (also holds role 1). 5. Technical Binder Writer: Cris Calabio. 6. Live Exhibit Presenter: Mark Troll Reformado.',
  },
  {
    id: 'b1-summary', section: 1, ref: 'Section 1, executive summary', refs: ['1', 'executive summary'], source: 'binder',
    title: 'Section 1: executive summary and baseline result',
    keywords: ['executive summary', 'introduction', 'objective', 'objectives', 'purpose', 'goal', 'section 1', 'baseline', 'overview', 'three controls', 'control 1', 'control 2', 'control 3', 'what does the project do'],
    text:
      'Objective: an interactive 3D simulation of the real 5.0 L 2UR-GSE V8 showing how fuel chemical energy becomes mechanical work through the Otto cycle (intake, compression, power, exhaust). ' +
      'Control 1 (Thermal): Heat Input Q_in 20% to 150% of baseline fuel energy. Control 2 (Mechanical): displacement 3.5 to 6.5 L (bore and stroke scale together). Control 3 (Material): Aluminum Alloy, Cast Iron, Forged Steel or Titanium (sets conductivity k). ' +
      'Baseline (5.0 L, 100% heat, Aluminum Alloy, full load): Q_in = 2,204 J, W_net = 837 J, η = 38.0%, Q_out = 1,367 J per cylinder per cycle. At 3,000 rpm: 167.5 kW, 533 N·m (real peak 540 N·m), 51.3 L/h, ₱3,335/h at ₱65.00/L.',
  },
  {
    id: 'b2-governing', section: 2, ref: 'Section 2.1, Table 2.1', refs: ['2.1', 'table 2.1', '2'], source: 'binder',
    title: 'Section 2.1: the four governing equations',
    keywords: ['governing equations', 'four equations', 'first law', 'fourier', 'conduction law', 'thermal expansion', 'heat engine efficiency', 'section 2', 'equations', 'delta u', 'q/t', 'kadt', 'table 2.1'],
    text:
      '1) ΔU = Q − W (First Law): over a full cycle ΔU = 0 so W_net = Q_in − Q_out; during constant-volume combustion W = 0 so ΔU = Q, which sets the gas temperature rise. ' +
      '2) Q/t = k A ΔT / d (conduction): heat flux through the wall q″ = (T_gas − T_coolant) / (1/h_g + d/k + 1/h_c); the d/k term is this law per unit area and the material sets k. ' +
      '3) ΔL = α L₀ ΔT (linear expansion): bore growth ΔL = α × bore × (T_wall − 298 K). ' +
      '4) η = 1 − Q_C/Q_H (heat-engine efficiency): η = 1 − Q_out/Q_in = W_net/Q_in; the ideal Otto cycle gives η_Otto = 1 − r_c^(1−γ).',
  },
  {
    id: 'b2-geometry', section: 2, ref: 'Section 2.2, Table 2.2 (geometry)', refs: ['2.2', 'table 2.2'], source: 'binder',
    title: 'Section 2.2: geometry and slider-crank equations',
    keywords: ['piston area', 'displacement volume', 'clearance volume', 'slider crank', 'slider-crank', 'piston displacement', 'cylinder volume', 'connecting rod length', 'kinematics', 'bore', 'stroke', 'enginep', 'table 2.2'],
    text:
      'Piston area A = π(B/2)². Swept volume V_d = A × S. Clearance volume V_c = V_d / (r_c − 1) with r_c = 12.3. ' +
      'Piston displacement s(φ) = r(1 − cos φ) + l(1 − √(1 − λ² sin² φ)), r = S/2, λ = r/l. Cylinder volume V(φ) = V_c + A × s(φ). ' +
      'Rod length l = 151.0 + 44.75 − r (mm): the deck height is fixed, so the rod changes when the stroke changes. Code: engineParams.ts, kinematics.ts.',
  },
  {
    id: 'b2-thermo', section: 2, ref: 'Section 2.2, Table 2.2 (charge and Otto cycle)', refs: ['2.2', 'table 2.2'], source: 'binder',
    title: 'Section 2.2: air, fuel, heat input, Otto cycle and heat-loss equations',
    keywords: ['air mass', 'fuel mass', 'heat input per cycle', 'otto efficiency', 'peak temperature', 'peak pressure', 'heat loss fraction', 'loss fraction', 'net work', 'q out', 'expansion stroke', 'thermodynamics.ts', 'lhv', 'afr', 'equation', 'equations programmed', 'table 2.2', 'otto cycle equations'],
    text:
      'm_air = p_int (V_c + V_d) / (R T_int), p_int = 1.02 bar, T_int = 310 K, R = 287 J/(kg·K). Fuel m_f = h m_air / 14.7, h = heat input/100. Q_in = m_f × LHV × η_c, LHV = 44 MJ/kg, η_c = 0.95. ' +
      'η_Otto = 1 − r_c^(1−γ), γ = 1.35. End of compression T_start = 800 K, P_comp = p_int r_c^γ. Peak gas temperature T_peak = 800 + 1900 h (K) from ΔU = m c_v ΔT, c_v ≈ 1,400 J/(kg·K). ' +
      'P_peak = P_comp × T_peak / T_start (constant volume). f_loss = 0.20 + 0.15 θ, θ = [(T_peak − 450)/(2700 − 450)] × (R_Al/R_mat). η = η_Otto (1 − f_loss); W_net = η Q_in; Q_out = Q_in − W_net. ' +
      'Expansion P = P_peak (V_ref/V)^n with n solved so the P–V loop area equals W_net.',
  },
  {
    id: 'b2-power-cost', section: 2, ref: 'Section 2.2, Table 2.2 (power and cost)', refs: ['2.2', 'table 2.2'], source: 'binder',
    title: 'Section 2.2: power, torque, fuel use and peso cost',
    keywords: ['power', 'torque', 'fuel use', 'fuel cost', 'peso', 'php', 'cost per kwh', 'liters per hour', 'l/h', 'indicated power', 'table 2.2'],
    text:
      'Power = W_net × 8 × rpm / 120. Torque = 8 W_net / (4π). Fuel mass flow ṁ_f = m_f × 8 × (rpm/120) × 3600 kg/h; L/h = ṁ_f / 0.74; ₱/h = L/h × 65.00; ₱/kWh = (₱/h) / kW. ' +
      'Fuel density 0.74 kg/L, price ₱65.00/L (planning values; Metro Manila pump prices late November 2026 were about ₱60 to ₱70/L). Power and torque are indicated values (friction and pumping losses not included).',
  },
  {
    id: 'b2-wall', section: 2, ref: 'Section 2.2, Table 2.2 (cylinder wall)', refs: ['2.2', 'table 2.2'], source: 'binder',
    title: 'Section 2.2: cylinder wall conduction model',
    keywords: ['cylinder wall', 'wall temperature', 'wall resistance', 'heat flux', 'conduction', 'margin', 'overheating', 'gas side', 'coolant side', 'hg', 'hc', 'wall conduction', 'series resistance', 'table 2.2'],
    text:
      'T_gas,eff = 0.45 T_peak. Wall resistance R_w = 1/h_g + d/k + 1/h_c with h_g = 800, h_c = 4,000 W/(m²·K), d = 8 mm, T_coolant = 363 K. Heat flux q″ = (T_gas,eff − 363) / R_w. ' +
      'Wall temperature T_wall = T_gas,eff − q″/h_g. Margin = T_max − T_wall (negative = overheating). Status: OVERHEATING if margin < 0, NEAR LIMIT within the warning margin, else WITHIN LIMIT. ' +
      'Bore growth ΔL = α × bore × (T_wall − 298 K).',
  },
  {
    id: 'b2-materials', section: 2, ref: 'Section 2.3, Table 2.3', refs: ['2.3', 'table 2.3'], source: 'binder',
    title: 'Section 2.3: material property table (Control 3)',
    keywords: ['material', 'materials', 'aluminum', 'aluminium', 'cast iron', 'forged steel', 'titanium', 'conductivity', 'thermal conductivity', 'expansion coefficient', 'density', 'max wall temperature', 'service limit', 'table 2.3', 'k value'],
    text:
      'Aluminum Alloy: k = 150 W/(m·K), α = 23.0×10⁻⁶ /K, ρ = 2,700 kg/m³, limit 573 K (300 °C). Cast Iron: k = 50, α = 10.5×10⁻⁶, ρ = 7,200, limit 723 K (450 °C). ' +
      'Forged Steel: k = 45, α = 12.3×10⁻⁶, ρ = 7,850, limit 873 K (600 °C). Titanium: k = 7, α = 8.6×10⁻⁶, ρ = 4,430, limit 853 K (580 °C). ' +
      'k, α and ρ are rounded handbook values; the maximum wall temperature is a practical service limit chosen per material.',
  },
  {
    id: 'b2-constants', section: 2, ref: 'Section 2.3, Table 2.4', refs: ['2.3', 'table 2.4'], source: 'binder',
    title: 'Section 2.3: constants and assumptions table',
    keywords: ['constants', 'constant', 'assumptions', 'assumption', 'gamma', 'γ', 'gas constant', 'wall thickness', 'coolant temperature', 'heating value', 'lhv', 'fuel price', 'fuel density', 'afr', 'air fuel ratio', 'combustion efficiency', 'heat transfer coefficient', 'table 2.4', 'what values'],
    text:
      'Bore x stroke 94.0 x 89.5 mm; r_c 12.3:1; rod 151.0 mm; N = 8; γ = 1.35 (hot air-fuel mixture); p_int 1.02 bar, T_int 310 K (full load); R = 287 J/(kg·K); AFR 14.7; LHV 44 MJ/kg; η_c 0.95 (assumption); ' +
      'T_start 800 K (assumption, includes hot residual gas); T_peak 2,700 K at 100% heat (assumption); h_g 800 and h_c 4,000 W/(m²·K) (typical engine values); wall d = 8 mm, T_coolant 363 K (assumption); ' +
      'effective gas temperature factor 0.45 (assumption); loss constants 0.20 and 0.15 (chosen so baseline η = 38.0%); fuel 0.74 kg/L at ₱65.00/L.',
  },
  {
    id: 'b2-case1', section: 2, ref: 'Section 2.4, Table 2.5', refs: ['2.4', 'table 2.5'], source: 'binder',
    title: 'Section 2.4: Test Case 1 by hand (baseline)',
    keywords: ['test case 1', 'case 1', 'manual calculation', 'hand calculation', 'proof', 'baseline calculation', 'step by step', 'table 2.5', 'verify', 'derivation'],
    text:
      'Baseline 5.0 L, 100% heat, Aluminum Alloy, 3,000 rpm. A = 69.40 cm²; V_d = 621.1 cm³; V_c = 54.97 cm³; m_air = 7.751×10⁻⁴ kg; m_f = 5.273×10⁻⁵ kg; Q_in = 2,204.0 J; η_Otto = 1 − 12.3^(−0.35) = 0.5845; T_peak = 2,700 K; ' +
      'P_comp = 30.20 bar, P_peak = 101.9 bar; R_w = 1.5533×10⁻³ m²K/W; θ = 1.0000, f_loss = 0.350; η = 0.5845 × 0.650 = 38.0%; W_net = 837.4 J; Q_out = 1,366.6 J; ' +
      'q″ = 548.5 kW/m²; T_wall = 529.4 K; margin +43.6 K; ΔL = 0.50 mm; power 167.5 kW; torque 533 N·m; 51.3 L/h = ₱3,335/h = ₱19.91/kWh.',
  },
  {
    id: 'b2-case2', section: 2, ref: 'Section 2.4, Table 2.6', refs: ['2.4', 'table 2.6'], source: 'binder',
    title: 'Section 2.4: Test Case 2 by hand (stress case)',
    keywords: ['test case 2', 'case 2', 'stress case', 'titanium 150', 'overheating case', 'table 2.6', 'manual calculation'],
    text:
      'Stress case 5.0 L, 150% heat, Titanium, 3,000 rpm. m_f = 7.909×10⁻⁵ kg; Q_in = 3,306.0 J; T_peak = 3,650 K; P_peak = 137.8 bar; R_w = 2.6429×10⁻³ m²K/W; θ = 0.8359; f_loss = 0.325; η = 39.4%; ' +
      'W_net = 1,303.7 J; Q_out = 2,002.3 J; T_gas,eff = 1,642.5 K; q″ = 484.1 kW/m²; wall drop q″d/k = 553.3 K; T_wall = 1,037.3 K; margin 853 − 1,037.3 = −184.3 K (OVERHEATING); ΔL = 0.60 mm; 260.7 kW; 830 N·m; 77.0 L/h = ₱5,002/h = ₱19.18/kWh.',
  },
  {
    id: 'b2-compare', section: 2, ref: 'Section 2.4, Table 2.7', refs: ['2.4', 'table 2.7'], source: 'binder',
    title: 'Section 2.4: hand calculation compared with the applet',
    keywords: ['hand versus applet', 'compared with applet', 'agree', 'match', 'validation', 'validate', 'accuracy', 'table 2.7', '22 comparisons', 'verification'],
    text:
      'All 22 comparisons agree to the digits the applet shows. Case 1: Q_in 2,204 J, Q_out 1,367 J, W_net 837 J, η 38.0%, f_loss 0.350, T_peak 2,700 K, P_peak 102 bar, T_wall 529 K, flux 548 kW/m², margin +44 K, ΔL 0.50 mm (WITHIN LIMIT). ' +
      'Case 2: 3,306 J, 2,002 J, 1,304 J, 39.4%, 0.325, 3,650 K, 138 bar, 1,037 K, 484 kW/m², margin −184 K, ΔL 0.60 mm (OVERHEATING).',
  },
  {
    id: 'b2-checks', section: 2, ref: 'Section 2.5, Table 2.8', refs: ['2.5', 'table 2.8'], source: 'binder',
    title: 'Section 2.5: consistency checks',
    keywords: ['consistency', 'consistency checks', 'checks', 'energy conserved', 'p-v area', 'area of the p-v loop', 'ideal gas', 'real engine torque', 'specific fuel consumption', 'sfc', 'table 2.8', 'validated', 'reliable'],
    text:
      'Check 1 First Law: Q_in − Q_out = 2,204.0 − 1,366.6 = 837.4 J = W_net. Check 2: numerical ∮P dV = 837.4 J (expansion exponent n = 1.428). Check 3 constant volume: P_comp/T_start = P_peak/T_peak = 0.03775 bar/K. ' +
      'Check 4: indicated torque 533 N·m vs published 540 N·m at 4,800 rpm. Check 5: specific fuel consumption 227 g/kWh (typical gasoline 210 to 260). Baseline aluminum wall 529 K (256 °C) is in the usual range for production engines.',
  },
  {
    id: 'b2-derive-eff', section: 2, ref: 'Sections 2.1, 2.2 and 2.4 (derivation of η)', refs: ['2.1', '2.2', '2.4'], source: 'binder',
    title: 'How thermal efficiency is derived (step by step)',
    keywords: ['derive', 'derived', 'derivation', 'thermal efficiency', 'how did we derive', 'prove', 'efficiency equation', 'efficiency formula', 'η', 'eta', 'otto efficiency derivation', 'where does efficiency come from'],
    text:
      'Step 1, First Law over one cycle: ΔU = Q − W = 0, so W_net = Q_in − Q_out. Step 2, definition: η = W_net/Q_in = 1 − Q_out/Q_in. ' +
      'Step 3, ideal Otto cycle (the binder states the result; standard steps): heat is added at constant volume, Q_in = m c_v (T3 − T2), and rejected at constant volume, Q_out = m c_v (T4 − T1); with adiabatic strokes T2/T1 = T3/T4 = r_c^(γ−1), so η_Otto = 1 − r_c^(1−γ) = 1 − 12.3^(−0.35) = 58.45%. ' +
      'Step 4, real heat loss to the wall: η = η_Otto (1 − f_loss), f_loss = 0.20 + 0.15 θ; baseline f_loss = 0.350 so η = 0.5845 × 0.650 = 38.0%. Step 5, W_net = η Q_in = 837.4 J and Q_out = Q_in − W_net = 1,366.6 J; check 1 − 1,366.6/2,204.0 = 38.0%.',
  },
  {
    id: 'b2-wall-assumptions', section: 2, ref: 'Sections 2.1, 2.3, 5.5 (wall conduction assumptions)', refs: ['2.3', '5.5'], source: 'binder',
    title: 'Assumptions Group 6 made for wall conduction',
    keywords: ['assumptions', 'assumption', 'wall conduction', 'conduction assumptions', 'wall model', 'what assumptions', 'limitations of wall', 'one dimensional', 'steady state', 'heat transfer coefficients', 'wall thickness'],
    text:
      'Wall conduction is modelled as steady, one-dimensional heat flow through a flat 8 mm wall in series with two convection films: q″ = (T_gas,eff − T_coolant) / (1/h_g + d/k + 1/h_c). ' +
      'Assumed values: effective (cycle-averaged) gas temperature = 0.45 × T_peak; h_g = 800 and h_c = 4,000 W/(m²·K) (typical engine values); d = 8 mm; coolant 363 K; k, α, ρ from handbooks and the maximum wall temperature a practical service limit per material. ' +
      'Heat loss is one lumped fraction f_loss = 0.20 + 0.15 θ (constants chosen so baseline η = 38.0%), not a full heat-release model; expansion is referenced to 298 K; the model is full-load only.',
  },
  {
    id: 'b3-modules', section: 3, ref: 'Section 3.1, Table 3.1', refs: ['3.1', 'table 3.1', '3'], source: 'binder',
    title: 'Section 3.1: three-layer architecture and main modules',
    keywords: ['architecture', 'system architecture', 'modules', 'layers', 'engineparams', 'section 3', 'files', 'source code', 'thermodynamics.ts', 'kinematics.ts', 'v8assembly', 'flowvisualizer', 'data flow', 'software architecture', 'table 3.1'],
    text:
      'Three layers: the user interface collects settings; a physics layer with no graphics code computes pressures, temperatures, work, power and wall temperature; a Three.js 3D layer draws the engine from the same numbers. One shared EngineParams object (bore, stroke, heat input, material) keeps every readout, the P–V diagram and the 3D scene in the same state. ' +
      'Modules: engineParams.ts (settings, derived volumes), thermodynamics.ts (Otto model, wall heat transfer, power, cost), kinematics.ts (slider-crank, volume, valve lift), cylinderMaterials.ts, firingOrder.ts (8 cylinders, 1-5-6-3-4-2-7-8), V8Assembly.ts, FlowVisualizer.ts (spark, flame, puffs), materials.ts (finishes, heat map), EngineCanvas.tsx, ControlPanel / ResultsPanel / PVDiagram.',
  },
  {
    id: 'b3-slider', section: 3, ref: 'Section 3.2', refs: ['3.2'], source: 'binder',
    title: 'Section 3.2: slider-crank mechanism',
    keywords: ['slider crank mechanism', 'crank radius', 'rod length', 'crankpin', 'top dead centre', 'tdc', 'piston travel', 'stroke equals 2r', 'figure 3.1'],
    text:
      'The crankpin moves on a circle of radius r = S/2 = 44.75 mm; the rod of length l = 151.0 mm pushes the piston, so S = 2r = 89.5 mm. At 60° after TDC the piston has moved s = 27.4 mm. ' +
      'When Control 2 changes the stroke, the crank radius and the rod length change together so the piston always reaches the same deck height at TDC.',
  },
  {
    id: 'b3-3d', section: 3, ref: 'Sections 3.3 and 3.4', refs: ['3.3', '3.4'], source: 'binder',
    title: 'Sections 3.3 and 3.4: data flow and the procedural 3D engine',
    keywords: ['3d engine', 'procedural', 'three.js', 'threejs', 'data flow', 'cutaway', 'exploded', 'heat map', 'flame colour', 'flame color', 'visual effects', 'camshafts', 'crankshaft', 'figure 3.2', 'figure 3.3'],
    text:
      'The controls and rpm change EngineParams; the physics layer calculates results and the eight cylinder states and passes them to the results panel, the P–V diagram and the 3D scene; the scene also reads EngineParams to resize pistons, cylinders and crank throw without rebuilding the model. ' +
      'The engine is built from code: 90° V block, two heads with four valves per cylinder, eight pistons, eight rods, a four-throw crossplane crankshaft and four camshafts. Views: Normal, Cutaway, Exploded. ' +
      'Flame colour follows heat input (dim red, orange-red, yellow-white); parts are coloured by wall temperature from blue through cyan and amber to red, with a red glow past the limit.',
  },
  {
    id: 'b4-guide', section: 4, ref: 'Sections 4.1 and 4.2', refs: ['4.1', '4.2', '4'], source: 'binder',
    title: 'Section 4: screen layout and quick start',
    keywords: ['user guide', 'applet user guide', 'section 4', 'quick start', 'layout', 'how to use', 'demonstration', 'screen layout', 'reset everything', 'save image', 'browser requirements'],
    text:
      'Layout: left panel = all controls in demo order (Engine, Control 1, Control 2, Control 3, 3D view); centre = 3D engine; right panel = every result and the live P–V diagram. Nothing is typed. ' +
      'Quick start: the engine opens in Cutaway at baseline (5.0 L, 100% heat, Aluminum Alloy, 3,000 rpm) showing Table 2.7 Case 1; drag to rotate, scroll to zoom, Play/Pause; move Control 1, 2 or 3 and read the right panel; the rpm slider changes power, torque and fuel use; Animation speed only slows the picture; Reset returns to baseline; Save image stores a PNG. Runs in current Chrome, Edge or Firefox with WebGL, no internet needed.',
  },
  {
    id: 'b4-mapping', section: 4, ref: 'Section 4.3, Table 4.1', refs: ['4.3', 'table 4.1'], source: 'binder',
    title: 'Section 4.3: control mapping from input to code to screen',
    keywords: ['control mapping', '3-control mapping', 'three controls', 'control 1', 'control 2', 'control 3', 'heatinputpct', 'getpeakcombustiontempk', 'getcyclesummary', 'getderivedgeometry', 'getwallthermalstate', 'table 4.1', 'what changes'],
    text:
      'Control 1 Thermal: heatInputPct → getPeakCombustionTempK(), getCycleSummary(); changes Q_in, Q_out, W_net, η, peak T and P, power, fuel cost, flame colour and brightness, P–V loop height, wall heat map. ' +
      'Control 2 Mechanical: boreMm, strokeMm → getDerivedGeometry(), V8Assembly.setEngineParams(); changes bore, stroke, volume per cylinder, piston travel, cylinder width and crank throw in 3D, Q_in, W_net, power, torque, P–V loop width. ' +
      'Control 3 Material: material → CYLINDER_MATERIALS, getWallThermalState(); changes k, α and limit, wall temperature, heat flux, margin, ΔL, status, efficiency, metal finish and heat-map colours.',
  },
  {
    id: 'b4-controls', section: 4, ref: 'Sections 4.4 to 4.7', refs: ['4.4', '4.5', '4.6', '4.7'], source: 'binder',
    title: 'Sections 4.4 to 4.7: how each control behaves',
    keywords: ['heat input control', 'displacement control', 'material control', 'play pause', 'engine speed', 'animation speed', 'view mode', 'exploded', 'what happens when', 'increase heat input', 'larger displacement'],
    text:
      'Heat input (20% to 150%, baseline 2,204 J): hotter gas raises peak pressure (ideal gas at constant volume) and wall temperature, so more heat is lost and η falls a little while net work rises strongly. ' +
      'Displacement (3.5 to 6.5 L): bore and stroke scale together; pressure and temperature stay the same because r_c is fixed at 12.3, but each cylinder holds more charge so the P–V loop widens. ' +
      'Material: high k (aluminum) keeps the wall cool but loses more heat from the gas; low k (titanium) keeps more heat in the gas (higher η) but the wall runs much hotter; past the limit the status turns OVERHEATING and parts glow red. ' +
      'Other: Play/Pause, rpm 500 to 7,000, Animation speed (slow motion only, results unchanged), views Normal/Cutaway/Exploded, mouse drag/scroll/hover, Save image, Reset.',
  },
  {
    id: 'b5-t51', section: 5, ref: 'Section 5.2, Table 5.1', refs: ['5.2', 'table 5.1', '5.1'], source: 'binder',
    title: 'Section 5: Table 5.1, effect of heat input (5.0 L, Aluminum Alloy)',
    keywords: ['table 5.1', 'heat input data', 'effect of heat input', 'data table', 'results data', 'section 5', 'simulation data', '20%', '135%', '150%'],
    text:
      'Heat | Q_in | W_net | η | f_loss | T_peak | P_peak | T_wall | status: 20% | 444 J | 195 J | 43.9% | 0.249 | 1,180 K | 45 bar | 396 K | within (+177 K). 50% | 1,109 | 462 | 41.7% | 0.287 | 1,750 | 66 | 446 | within (+127). ' +
      '100% | 2,204 | 837 | 38.0% | 0.350 | 2,700 | 102 | 529 | within (+44). 135% | 2,975 | 1,053 | 35.4% | 0.394 | 3,365 | 127 | 588 | OVERHEATING (−15 K). 150% | 3,306 | 1,134 | 34.3% | 0.413 | 3,650 | 138 | 613 | OVERHEATING (−40 K).',
  },
  {
    id: 'b5-t52', section: 5, ref: 'Section 5.2, Table 5.2', refs: ['5.2', 'table 5.2'], source: 'binder',
    title: 'Section 5: Table 5.2, effect of cylinder material (5.0 L, 100% heat)',
    keywords: ['table 5.2', 'material data', 'effect of material', 'aluminum vs titanium', 'material comparison', 'heat flux by material', 'overheat at 135'],
    text:
      'Material | k | q″ | T_wall | margin | ΔL | η | status at 100% / 135%: Aluminum Alloy | 150 | 548 kW/m² | 529 K | +44 K | 0.50 mm | 38.0% | within / OVERHEATING. Cast Iron | 50 | 513 | 573 | +150 | 0.27 | 38.6% | within / within. ' +
      'Forged Steel | 45 | 508 | 580 | +293 | 0.33 | 38.6% | within / within. Titanium | 7 | 322 | 812 | +41 | 0.42 | 41.6% | within / OVERHEATING.',
  },
  {
    id: 'b5-t53', section: 5, ref: 'Section 5.2, Table 5.3', refs: ['5.2', 'table 5.3'], source: 'binder',
    title: 'Section 5: Table 5.3, effect of displacement (Aluminum Alloy, 100% heat)',
    keywords: ['table 5.3', 'displacement data', 'effect of displacement', 'power by displacement', '3.5 l', '6.5 l'],
    text:
      'Displacement | bore x stroke | V_d | Q_in | W_net | η | P_peak | power at 3,000 rpm | torque: 3.50 L | 83.6 x 79.6 | 437 cc | 1,552 J | 590 J | 38.0% | 102 bar | 118.0 kW | 376 N·m. 4.50 L | 90.9 x 86.6 | 562 | 1,996 | 758 | 151.7 kW | 483. ' +
      '4.97 L | 94.0 x 89.5 | 621 | 2,204 | 837 | 167.5 | 533. 5.50 L | 97.2 x 92.6 | 688 | 2,440 | 927 | 185.4 | 590. 6.50 L | 102.8 x 97.9 | 813 | 2,883 | 1,095 | 219.1 | 697.',
  },
  {
    id: 'b5-t54', section: 5, ref: 'Section 5.2, Table 5.4', refs: ['5.2', 'table 5.4'], source: 'binder',
    title: 'Section 5: Table 5.4, fuel cost in pesos at 3,000 rpm',
    keywords: ['table 5.4', 'fuel cost table', 'peso', 'php', 'cost per kwh', 'cost in pesos', 'how much does it cost'],
    text:
      'Scenario | L/h | ₱/h | kW | ₱/kWh: 20% heat 10.3 | 667 | 38.7 | 17.23. 50% 25.7 | 1,667 | 91.9 | 18.14. Baseline 51.3 | 3,335 | 167.5 | 19.91. 135% 69.3 | 4,502 | 210.7 | 21.37. 150% 77.0 | 5,002 | 226.7 | 22.06. ' +
      'Cast Iron 51.3 | 3,335 | 170.0 | 19.62. Titanium 51.3 | 3,335 | 183.4 | 18.18. 3.5 L 36.1 | 2,349 | 118.0 | 19.91. 6.5 L 67.1 | 4,362 | 219.1 | 19.91. Cost per kWh = (L/h × ₱65.00) ÷ kW. Price ₱65.00/L, density 0.74 kg/L.',
  },
  {
    id: 'b5-analysis-heat', section: 5, ref: 'Section 5.4, Control 1', refs: ['5.4'], source: 'binder',
    title: 'Section 5.4 analysis: Control 1, heat input',
    keywords: ['analysis', 'technical analysis', 'heat input analysis', 'why efficiency falls', 'efficiency falls', 'more fuel', 'peak pressure rises', 'conclusion about heat input'],
    text:
      'Raising heat input from 20% to 150% raises T_peak from 1,180 to 3,650 K and P_peak from 45 to 138 bar (ideal gas at constant volume, P ∝ T). Net work rises 5.9 times (194 to 1,134 J) because Q_in rises 7.5 times, but η falls from 43.9% to 34.3%: ' +
      'the ideal Otto efficiency 58.5% depends only on r_c, while hotter gas loses a larger share to the wall (f_loss 0.249 to 0.413). More fuel gives more power but a worse return per unit of fuel energy.',
  },
  {
    id: 'b5-analysis-material', section: 5, ref: 'Section 5.4, Control 3', refs: ['5.4'], source: 'binder',
    title: 'Section 5.4 analysis: Control 3, cylinder material',
    keywords: ['material analysis', 'why titanium', 'why aluminum', 'aluminum overheats', 'titanium overheats', 'defend material', 'material defense', 'wall temperature difference', 'low conductivity', 'high conductivity', 'which material', 'overheat slower', 'overheats slower', 'cooler wall'],
    text:
      'Baseline: the aluminum wall carries 548 kW/m² and stays at 529 K (256 °C), 44 K below its 573 K limit. Cast Iron and Forged Steel have about one third of aluminum’s k, so walls are 45 to 50 K hotter, but their limits are much higher and they stay safe even at 150% heat. ' +
      'Titanium has k = 7 W/(m·K), 21 times lower than aluminum: wall 812 K (539 °C), only 41 K below its 853 K limit, heat flux down to 322 kW/m², and the gas keeps more heat so η rises 38.0% to 41.6%. At 135% heat both Aluminum Alloy and Titanium exceed their limits and the applet reports OVERHEATING. ' +
      'Real engines cool aluminum well and use titanium only where low weight and strength justify the heat problem. Bore growth ΔL = α L₀ ΔT is about 0.50 mm (aluminum) and 0.42 mm (titanium), so builders leave piston-to-cylinder clearance.',
  },
  {
    id: 'b5-analysis-disp-cost', section: 5, ref: 'Section 5.4, Control 2 and cost', refs: ['5.4'], source: 'binder',
    title: 'Section 5.4 analysis: Control 2 displacement and cost in pesos',
    keywords: ['displacement analysis', 'cost analysis', 'bigger engine', 'larger engine', 'cost per kwh same', 'fuel economy', 'peso analysis', 'why efficiency does not change with displacement'],
    text:
      'Displacement 3.5 to 6.5 L changes bore and stroke by the same factor, so each cylinder volume changes (438 to 812 cc); air mass, fuel energy and net work scale with volume, so power at 3,000 rpm rises 118.0 to 219.1 kW. η (38.0%) and P_peak (102 bar) are unchanged because r_c, intake conditions and heat per kg of charge are unchanged. ' +
      'Cost: baseline 51.3 L/h = ₱3,335/h = ₱19.91/kWh; at 150% heat ₱22.06/kWh (+10.8%) because η falls; at 20% ₱17.23; Titanium ₱18.18/kWh (−8.7%, titanium part cost not included); ₱/kWh is the same (₱19.91) for every displacement.',
  },
  {
    id: 'b5-limits', section: 5, ref: 'Section 5.5', refs: ['5.5'], source: 'binder',
    title: 'Section 5.5: reliability and limitations of the model',
    keywords: ['limitations', 'limitation', 'reliability', 'weaknesses', 'what are the limits', 'assumptions of the model', 'volumetric efficiency', 'friction', 'brake power', 'part load', 'full load', 'accuracy of model', 'teaching model'],
    text:
      'Teaching model with these limits: (1) full-load operation only; (2) air mass uses the whole cylinder volume at 1.02 bar and 310 K, so volumetric efficiency is 100%; (3) heat input above 100% is a what-if setting because stoichiometric 100% is already the maximum fuel energy the air can burn; ' +
      '(4) T_start 800 K, heat-transfer coefficients and loss constants are assumed (chosen so baseline η = 38.0%); (5) heat loss is one fraction, not a heat-release model, so 102 bar is an ideal-cycle value above a measured NA peak; (6) friction and pumping losses are excluded, so power and torque are indicated, not brake, values.',
  },
  {
    id: 'b5-conclusion', section: 5, ref: 'Section 5.6', refs: ['5.6'], source: 'binder',
    title: 'Section 5.6: conclusion and recommendations',
    keywords: ['conclusion', 'conclusions', 'recommendation', 'recommendations', 'future work', 'improvement', 'improvements', 'what did we learn', 'findings', 'result summary'],
    text:
      'Each control acts through a different physical law and the laws work together: heat input changes the energy and temperature of the gas, displacement changes how much gas there is, and cylinder material changes how heat leaves through the wall. ' +
      'Results are reasonable for a 5.0 L V8, reproducible by hand from Section 2, and expressible as peso cost. Recommended improvements: part-load operation, friction and pumping losses, and a combustion heat-release model.',
  },
  {
    id: 'b6-ai', section: 6, ref: 'Section 6', refs: ['6', '6.1', '6.2', '6.3', '6.4'], source: 'binder',
    title: 'Section 6: AI usage declaration and verification',
    keywords: ['ai usage', 'ai declaration', 'declaration', 'generative ai', 'claude', 'anthropic', 'prompts', 'ai log', 'section 6', 'open source', 'shuen', 'mit license', 'how did you check', 'verification of ai'],
    text:
      'Declaration: the group used Claude (Anthropic, Claude Sonnet 5.5) through the chat app between November 23 and 27, 2026 to inspect and customize an open-source simulator, write and debug code for the three controls, check formulas, generate data tables from the simulator code and help draft the binder. Ideas, requirements, browser testing, decisions and final review were the group’s; no other AI tool was used. ' +
      'Starting code: open-source 3D Engine Lab (Engine_Architecture) by shuen-05, MIT License; the three controls, shared settings, wall heat-transfer and material model, corrected pressure model, heat map, results and P–V panels, fuel-cost analysis and simplified UI were added. ' +
      'Checks: built and ran after every change; two hand cases match the applet (22/22); Section 5 tables generated from the app’s own code; consistency checks in Table 2.8. Sign-off: all six members confirm correctness, honest AI declaration and ability to explain the simulator; teacher Rico P. Bantiles.',
  },
  {
    id: 'b-references', section: 0, ref: 'References', refs: ['references'], source: 'binder',
    title: 'Binder references',
    keywords: ['references', 'sources', 'citations', 'bibliography', 'heywood', 'nist', 'engineering toolbox', 'department of energy'],
    text:
      'Lexus LC 500 specifications (2UR-GSE: 4,969 cc, 94 x 89.5 mm, 12.3:1, 540 N·m at 4,800 rpm); NIST Cryogenics Technologies Group, Ti-6Al-4V properties; U.S. DOE EERE thermal properties of cast iron and titanium alloys (FY 2005); ' +
      'The Engineering ToolBox (thermal conductivity and expansion of metals); Heywood, Internal Combustion Engine Fundamentals (McGraw-Hill); Department of Energy (Philippines) and news reports on Metro Manila pump prices, November 2026.',
  },
];

/* ------------------------------------------------------------------ app manual entries (offline, structured) */

export const APP_ENTRIES: BinderEntry[] = [
  {
    id: 'a-gestures', section: 0, ref: 'App: AR hand control', refs: ['hand'], source: 'app',
    title: 'AR Hand Gestures (webcam)',
    keywords: ['hand', 'hand control', 'hand controls', 'gesture', 'gestures', 'webcam', 'camera', 'pinch', 'fist', 'thumbs up', 'peace sign', 'two hand', 'spread', 'open hand', 'skeleton', 'ar mode', 'ar hand'],
    text:
      'Hand Control button in the header turns the webcam on. Open hand (4+ fingers) moving up/down = RPM/throttle 500 to 7,000. One-hand pinch (thumb + index) and drag = orbit the camera. Two hands spreading apart/together = Explode View 0 to 100%. ' +
      'Thumbs up or peace sign = gear up (+1). Closed fist held about 0.6 s = Play/Pause. A 21-point hand skeleton and a readout pill show what the app sees (the skeleton colour follows the theme; in Ultra it follows the thermal stage); AR mode shows the engine over the webcam feed. Keep the hand inside the view with good light.',
  },
  {
    id: 'a-gearbox', section: 0, ref: 'App: gearbox', refs: ['gearbox'], source: 'app',
    title: '6-speed gearbox (Q and E keys)',
    keywords: ['gearbox', 'gear', 'gears', 'transmission', 'shift', 'shift up', 'shift down', 'neutral', 'redline', 'q key', 'e key', '6-speed', 'six speed'],
    text:
      'Neutral plus gears 1 to 6. Press E to shift up and Q to shift down (or use the on-screen buttons; thumbs up / peace sign also shifts up). In gear, engine rpm is locked to road speed; a shift opens the clutch briefly and the rpm glides into the new ratio. ' +
      'A shift is blocked if it would push the engine past the 7,000 rpm redline. Idle is 800 rpm. Ignition-cut burble and throttle-blip sounds play on shifts. The gear is included in the CSV export.',
  },
  {
    id: 'a-inspect', section: 0, ref: 'App: click to inspect', refs: ['inspect'], source: 'app',
    title: 'Click-to-Inspect 3D parts',
    keywords: ['inspect', 'click to inspect', 'tap part', 'part card', 'component', 'parts', 'hover', 'what is this part', 'piston card', 'part temperature'],
    text:
      'Click or tap a part of the 3D engine (a press that is not a drag) to highlight it and open a card with its name, role in the four-stroke cycle, material, live temperature and thermal growth ΔL = α L₀ ΔT from the current settings. ' +
      'Parts: piston, connecting rod, crankshaft, spark plug, valves, engine block, exhaust headers, camshaft, flywheel, intake manifold. Pistons and block follow the wall temperature; rods, crank and cams follow the coolant temperature.',
  },
  {
    id: 'a-presets', section: 0, ref: 'App: Quick Presets', refs: ['presets'], source: 'app',
    title: 'Quick Presets',
    keywords: ['preset', 'presets', 'quick preset', 'cold idle', 'peak efficiency', 'thermal overheat', 'high conduction', 'one click'],
    text: APP_PRESETS + ' Thermal Overheat is the one that drives Ultra to its crimson alert and shows OVERHEATING in the Results panel.',
  },
  {
    id: 'a-pv', section: 0, ref: 'App: P-V diagram', refs: ['p-v'], source: 'app',
    title: 'Live P–V diagram',
    keywords: ['p-v', 'pv diagram', 'pressure volume', 'pressure-volume', 'diagram', 'loop', 'area of the loop', 'cycle diagram', 'graph'],
    text:
      'The P–V diagram plots cylinder 1: dashed grey = baseline engine, coloured curve = current settings (colour follows the theme). The enclosed loop area equals the net work W_net (checked numerically: ∮P dV = 837.4 J at baseline). ' +
      'Heat input changes the loop height (peak pressure), displacement changes its width (volume); compression ratio is fixed at 12.3. Expansion follows P = P_peak (V_ref/V)^n.',
  },
  {
    id: 'a-csv', section: 0, ref: 'App: CSV export', refs: ['csv'], source: 'app',
    title: 'CSV export',
    keywords: ['csv', 'export', 'export csv', 'download data', 'save data', 'spreadsheet', 'excel', 'share', 'copied csv', 'android export'],
    text:
      'Export CSV (Results panel) saves physics-engine-lab-data.csv with the gear, rpm, heat input, displacement, material, k, bore, stroke, compression ratio, Q_in, Q_out, W_net, η, loss fraction, power (kW and hp), torque, peak T and P, wall temperature, heat flux, margin, status and bore growth. ' +
      'Browsers download it directly. In the Android app, the Tauri desktop app or a WebView it opens the share sheet with a .csv file; if sharing is unavailable it copies the CSV text to the clipboard and shows a "Copied CSV!" toast.',
  },
  {
    id: 'a-themes', section: 0, ref: 'App: six themes', refs: ['themes'], source: 'app',
    title: 'The six themes',
    keywords: ['theme', 'themes', 'ultra', 'christmas', 'moss green', 'red room', 'deep space', 'light theme', 'dark theme', 'thermal reactive', 'thermal-reactive', 'thermal ratio', 'palette'],
    text: APP_THEMES,
  },
  {
    id: 'a-voice', section: 0, ref: 'App: voice commands', refs: ['voice'], source: 'app',
    title: 'J.A.R.V.I.S. voice commands',
    keywords: ['voice', 'jarvis', 'j.a.r.v.i.s', 'voice command', 'voice commands', 'voice control', 'speak', 'microphone', 'mic', 'speech recognition', 'mask on', 'say'],
    text: APP_VOICE,
  },
  {
    id: 'a-features', section: 0, ref: 'App: features', refs: ['features'], source: 'app',
    title: 'App features and shortcuts',
    keywords: ['features', 'shortcuts', 'keyboard', 'presentation mode', 'zen', 'auto orbit', 'slow motion', 'view modes', 'camera presets', 'audio', 'bgm', 'music', 'sound', 'text to speech', 'tutor', 'offline'],
    text: APP_FEATURES + ' Presentation Mode hides the panels (H key on desktop). Camera presets: Isometric, Piston & Spark, Crankshaft, Valve Train.',
  },
];

/** Short binder pointer used by the compact on-device language model (the full excerpts are retrieved per question). */
export const APP_PROMPT_FACTS_BRIEF =
  'ABOUT THIS APP: Physics Engine Lab by Group 6, Muntinlupa National High School (STEM), Physics 2 Performance Task; a 3D four-stroke V8 Otto-cycle simulator (Lexus LC 500 2UR-GSE reference, 5.0 L, 12.3:1) with real-time thermodynamics, wall conduction and thermal expansion, fully offline. ' +
  'It has a written Technical Binder (6 sections). When BINDER EXCERPTS are given below, they are the authority: copy formulas and numbers exactly from them and never invent constants.';
