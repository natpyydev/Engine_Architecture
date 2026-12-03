/**
 * Offline physics & thermodynamics knowledge for the AI tutor.
 *
 * Two jobs, both with zero network access:
 *   1. retrieveKnowledge()  - picks the most relevant topics to put into the language model's prompt.
 *   2. answerOffline()      - a rule-based tutor that answers on its own (used when the language model
 *                             is not downloaded yet, or fails). It reads the live simulation numbers.
 * Formulas are plain Unicode text on purpose (the small model and the chat bubbles do not render LaTeX).
 */
import { EngineParams, DEFAULT_ENGINE_PARAMS, getDerivedGeometry } from './engineParams';
import { getCycleSummary, getOperatingPoint, GAMMA, WALL_MODEL } from './thermodynamics';
import { getCylinderMaterial } from './cylinderMaterials';
import { tryConversion, tryMath } from './safeMath';
import { APP_FEATURES, APP_GESTURES, APP_IDENTITY, APP_PRESETS, APP_THEMES } from './appKnowledge';

/* ------------------------------------------------------------------ telemetry */

/** Everything the tutor knows about the running simulation. */
export interface SimTelemetry {
  rpm: number;
  heatInputPct: number;
  qInJ: number;
  qOutJ: number;
  netWorkJ: number;
  boreMm: number;
  strokeMm: number;
  displacementL: number;
  compressionRatio: number;
  materialLabel: string;
  conductivityWmK: number;
  expansionPerK: number;
  maxServiceTempC: number;
  etaOtto: number;
  etaIndicated: number;
  lossFraction: number;
  powerKw: number;
  torqueNm: number;
  peakTempK: number;
  peakPressureBar: number;
  wallTempC: number;
  wallStatus: 'ok' | 'hot' | 'overheat';
  boreGrowthMm: number;
  /** Same engine at the default settings, used to explain "what changed" */
  baseline: {
    heatInputPct: number;
    etaIndicated: number;
    lossFraction: number;
    conductivityWmK: number;
    powerKw: number;
    peakTempK: number;
    wallTempC: number;
    materialLabel: string;
    displacementL: number;
  };
}

const FIRING_ORDER = '1-5-6-3-4-2-7-8';

/** Builds the telemetry snapshot from the same functions the Results panel uses. */
export function buildTelemetry(params: EngineParams, rpm: number): SimTelemetry {
  const geo = getDerivedGeometry(params);
  const s = getCycleSummary(params);
  const op = getOperatingPoint(params, rpm);
  const mat = getCylinderMaterial(params.material);
  const bGeo = getDerivedGeometry(DEFAULT_ENGINE_PARAMS);
  const bs = getCycleSummary(DEFAULT_ENGINE_PARAMS);
  const bop = getOperatingPoint(DEFAULT_ENGINE_PARAMS, rpm);
  return {
    rpm,
    heatInputPct: params.heatInputPct,
    qInJ: s.qInJ,
    qOutJ: s.qOutJ,
    netWorkJ: s.netWorkJ,
    boreMm: params.boreMm,
    strokeMm: params.strokeMm,
    displacementL: geo.totalDisplacementCc / 1000,
    compressionRatio: geo.compressionRatio,
    materialLabel: mat.label,
    conductivityWmK: mat.conductivityWmK,
    expansionPerK: mat.expansionPerK,
    maxServiceTempC: mat.maxServiceTempK - 273.15,
    etaOtto: s.etaOtto,
    etaIndicated: s.etaIndicated,
    lossFraction: s.lossFraction,
    powerKw: op.indicatedPowerKw,
    torqueNm: s.indicatedTorqueNm,
    peakTempK: s.peakTempK,
    peakPressureBar: s.peakPressureBar,
    wallTempC: s.wall.wallTempK - 273.15,
    wallStatus: s.wall.status,
    boreGrowthMm: s.wall.boreGrowthMm,
    baseline: {
      heatInputPct: DEFAULT_ENGINE_PARAMS.heatInputPct,
      etaIndicated: bs.etaIndicated,
      lossFraction: bs.lossFraction,
      conductivityWmK: getCylinderMaterial(DEFAULT_ENGINE_PARAMS.material).conductivityWmK,
      powerKw: bop.indicatedPowerKw,
      peakTempK: bs.peakTempK,
      wallTempC: bs.wall.wallTempK - 273.15,
      materialLabel: getCylinderMaterial(DEFAULT_ENGINE_PARAMS.material).label,
      displacementL: bGeo.totalDisplacementCc / 1000,
    },
  };
}

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)} %`;

/** Compact telemetry block for the language model's system prompt (kept short: the context window is small). */
export function telemetryToPrompt(t: SimTelemetry): string {
  return [
    `RPM: ${t.rpm.toFixed(0)}`,
    `Heat input: ${t.heatInputPct.toFixed(0)} % of baseline, Q_in = ${t.qInJ.toFixed(0)} J per cylinder per cycle`,
    `Displacement: ${t.displacementL.toFixed(2)} L (bore ${t.boreMm.toFixed(1)} mm, stroke ${t.strokeMm.toFixed(1)} mm), compression ratio ${t.compressionRatio}`,
    `Cylinder material: ${t.materialLabel} (k = ${t.conductivityWmK} W/m·K)`,
    `Otto efficiency (ideal): ${pct(t.etaOtto)}; indicated efficiency (with heat loss): ${pct(t.etaIndicated)}; loss fraction ${pct(t.lossFraction)}`,
    `Net work: ${t.netWorkJ.toFixed(0)} J per cylinder per cycle; Q_out = ${t.qOutJ.toFixed(0)} J`,
    `Indicated power: ${t.powerKw.toFixed(0)} kW; torque ${t.torqueNm.toFixed(0)} N·m`,
    `Peak gas temperature: ${(t.peakTempK - 273.15).toFixed(0)} °C (${t.peakTempK.toFixed(0)} K); peak pressure: ${t.peakPressureBar.toFixed(0)} bar`,
    `Cylinder wall: ${t.wallTempC.toFixed(0)} °C (limit ${t.maxServiceTempC.toFixed(0)} °C, status ${t.wallStatus}); bore growth ${t.boreGrowthMm.toFixed(3)} mm`,
    `Default engine for comparison: heat input ${t.baseline.heatInputPct} %, ${t.baseline.materialLabel}, ${t.baseline.displacementL.toFixed(2)} L, efficiency ${pct(t.baseline.etaIndicated)}, power ${t.baseline.powerKw.toFixed(0)} kW`,
  ].join('\n');
}

/* ------------------------------------------------------------------ topics */

export interface KnowledgeTopic {
  id: string;
  title: string;
  keywords: string[];
  /** Short, factual text (also fed to the language model) */
  text: string;
}

export const KNOWLEDGE_TOPICS: KnowledgeTopic[] = [
  {
    id: 'first-law',
    title: 'First Law of Thermodynamics',
    keywords: ['first law', 'energy', 'conservation', 'internal energy', 'heat', 'work', 'delta u', 'balance'],
    text:
      'Energy is conserved: ΔU = Q − W. Over one complete engine cycle the gas returns to its starting state, so ΔU = 0 and ' +
      'W_net = Q_in − Q_out. Fuel energy that is not turned into work leaves as heat (exhaust gas and cooling through the cylinder walls).',
  },
  {
    id: 'second-law',
    title: 'Second Law of Thermodynamics',
    keywords: ['second law', 'entropy', 'carnot', 'irreversible', 'impossible', '100%', 'waste heat', 'heat engine'],
    text:
      'No heat engine can turn all of its heat input into work: some heat Q_out must always be rejected to a colder place. ' +
      'The best possible efficiency is the Carnot limit, η = 1 − T_cold / T_hot. A real engine is lower still because of friction, ' +
      'finite-rate combustion and heat loss through the walls (all irreversible, they create entropy).',
  },
  {
    id: 'otto-ideal',
    title: 'Ideal Otto cycle',
    keywords: ['otto', 'cycle', 'ideal', 'p-v', 'pv', 'diagram', 'adiabatic', 'isochoric', 'constant volume'],
    text:
      'The ideal Otto cycle has four processes on the P-V diagram: 1→2 adiabatic (isentropic) compression, 2→3 constant-volume heat addition ' +
      '(combustion), 3→4 adiabatic expansion (power stroke), 4→1 constant-volume heat rejection (exhaust). ' +
      'Its efficiency depends only on the compression ratio r and on γ: η = 1 − r^(1−γ).',
  },
  {
    id: 'otto-real',
    title: 'Real four-stroke cycle (intake, compression, power, exhaust)',
    keywords: ['real', 'four stroke', '4 stroke', 'intake', 'compression', 'power', 'exhaust', 'combustion', 'stroke', 'valve', 'spark'],
    text:
      'Real engine, 720° of crank rotation: (1) Intake: piston goes down, intake valve open, fresh air-fuel mixture enters. ' +
      '(2) Compression: both valves closed, piston goes up, pressure and temperature rise. Spark fires just before top dead centre. ' +
      '(3) Combustion / power: the burning gas pushes the piston down; this is the only stroke that produces work. ' +
      '(4) Exhaust: exhaust valve open, piston goes up and pushes the burnt gas out. ' +
      'Real cycles lose work to heat transfer to the walls, finite burn time, friction and gas exchange (pumping), so they are less efficient than the ideal Otto cycle.',
  },
  {
    id: 'efficiency',
    title: 'Thermal efficiency',
    keywords: ['efficiency', 'efficient', 'eta', 'compression ratio', 'gamma', 'thermal efficiency', 'drop', 'lower', 'improve', 'increase'],
    text:
      `Ideal Otto thermal efficiency: η = 1 − r^(1−γ), with γ = ${GAMMA} in this simulator. ` +
      'A higher compression ratio r raises η; a higher γ raises η. Efficiency = W_net / Q_in. ' +
      'In this simulator r is fixed, so the efficiency changes only through heat loss: indicated efficiency = η_Otto × (1 − loss fraction).',
  },
  {
    id: 'net-work',
    title: 'Net work and power',
    keywords: ['net work', 'w net', 'power', 'torque', 'kw', 'horsepower', 'q out', 'q in', 'output'],
    text:
      'Net work per cycle W_net = Q_in − Q_out, which is the area enclosed by the loop on the P-V diagram. ' +
      'Indicated power P = W_net × (number of cylinders) × (cycles per second per cylinder), and one cycle takes 2 revolutions, so P = W_net × n_cyl × RPM / 120. ' +
      'Torque T = P / ω.',
  },
  {
    id: 'conduction',
    title: 'Heat conduction through the cylinder wall',
    keywords: ['conduction', 'conductivity', 'wall', 'material', 'aluminum', 'cast iron', 'steel', 'titanium', 'cooling', 'heat transfer', 'fourier'],
    text:
      'Fourier\'s law: q = k A ΔT / d (heat flow in watts; k = thermal conductivity, A = area, ΔT = temperature difference across the wall, d = wall thickness). ' +
      'A high-k material (aluminum) carries heat to the coolant quickly, so its wall stays cooler. A low-k material (titanium) holds heat in: the gas side gets hotter ' +
      'and the material runs closer to its temperature limit.',
  },
  {
    id: 'expansion',
    title: 'Thermal expansion',
    keywords: ['expansion', 'expand', 'alpha', 'bore growth', 'clearance', 'length', 'grow', 'hot', 'temperature limit', 'overheat'],
    text:
      'Linear thermal expansion: ΔL = α L₀ ΔT. A hot cylinder bore gets larger and the piston grows too; engineers choose materials and clearances so the piston ' +
      'neither seizes (too tight when hot) nor rattles (too loose when cold). Materials with a large α (aluminum) grow more than ones with a small α (titanium, cast iron).',
  },
  {
    id: 'v8-kinematics',
    title: 'V8 kinematics and firing order',
    keywords: ['v8', 'firing order', 'crank', 'crankshaft', 'piston', 'connecting rod', 'slider', 'kinematics', 'crossplane', 'bank', 'tdc', 'bdc', 'stroke', 'bore'],
    text:
      `This V8 has two banks at 90° and a crossplane crankshaft. Firing order ${FIRING_ORDER}; one cylinder fires every 90° of crank rotation, so a power stroke begins 8 times per 720°. ` +
      'Slider-crank: piston position x = r cosθ + √(l² − r² sin²θ), where r = stroke / 2 is the crank radius and l is the connecting-rod length. ' +
      'Piston speed is zero at top and bottom dead centre and highest near mid-stroke. Displacement per cylinder V_d = (π/4) bore² × stroke.',
  },
  {
    id: 'heat-input',
    title: 'Heat input Q_in and peak temperature',
    keywords: ['heat input', 'q in', 'fuel', 'peak temperature', 'peak pressure', 'throttle', 'hotter', 'burn', 'flame'],
    text:
      'Q_in is the fuel energy released per cylinder per cycle (fuel mass × heating value × combustion efficiency). More heat input raises the peak gas temperature and ' +
      'pressure (constant-volume heating: P/T stays constant). It increases work and power, but it also increases heat loss to the walls, so the efficiency does not rise with it: it falls.',
  },
  {
    id: 'rpm-timing',
    title: 'Engine speed and cycle timing',
    keywords: ['rpm', 'speed', 'revolution', 'timing', 'how fast', 'seconds', 'milliseconds', 'frequency'],
    text:
      'One four-stroke cycle takes 2 revolutions = 720°. At N rpm the crank turns 6N degrees per second, so a cycle lasts 120/N seconds and each 180° stroke lasts 30/N seconds. ' +
      'Each cylinder fires once every cycle, so the engine as a whole fires N/15 times per second (8 cylinders).',
  },
  /* ---------------- this app ---------------- */
  {
    id: 'app-about',
    title: 'About Physics Engine Lab (this app)',
    keywords: ['physics engine lab', 'group 6', 'group six', 'mnhs', 'muntinlupa', 'stem', 'performance task', 'physics 2', 'who made', 'who built', 'who created', 'this app', 'this project', 'this simulation', 'about the app', 'about this'],
    text: APP_IDENTITY,
  },
  {
    id: 'app-gestures',
    title: 'Hand gesture controls',
    keywords: ['gesture', 'gestures', 'hand tracking', 'hand control', 'hand controls', 'webcam', 'camera control', 'pinch', 'fist', 'thumbs up', 'peace sign', 'victory', 'spread', 'controls', 'ar mode', 'skeleton'],
    text: APP_GESTURES,
  },
  {
    id: 'app-features',
    title: 'App features and keyboard shortcuts',
    keywords: ['feature', 'features', 'shortcut', 'shortcuts', 'keyboard', 'gearbox', 'gear', 'gears', 'shift', 'view mode', 'cutaway', 'exploded', 'explode', 'slow motion', 'time scale', 'presentation mode', 'auto-orbit', 'auto orbit', 'bgm', 'music', 'sound', 'audio', 'text to speech', 'tts', 'what can this app do', 'how to use', 'how do i use'],
    text: APP_FEATURES,
  },
  {
    id: 'app-themes',
    title: 'Themes (Deep Space, Light, Red Room, Moss Green, Ultra, Christmas)',
    keywords: ['theme', 'themes', 'moss green', 'moss', 'red room', 'deep space', 'ultra', 'christmas', 'thermal reactive', 'light mode', 'dark mode', 'colour', 'color scheme'],
    text: APP_THEMES,
  },
  {
    id: 'app-presets',
    title: 'Quick Presets (physics experiments)',
    keywords: ['preset', 'presets', 'quick presets', 'cold idle', 'peak efficiency', 'thermal overheat', 'high conduction', 'experiment', 'experiments'],
    text: APP_PRESETS,
  },
  /* ---------------- broader science & engineering ---------------- */
  {
    id: 'newton',
    title: "Newton's laws of motion",
    keywords: ['newton', 'newtons', 'laws of motion', 'force', 'inertia', 'acceleration', 'f=ma', 'action reaction', 'mass'],
    text:
      "1) An object keeps its state of motion unless a net force acts on it (inertia). 2) F = m a: the net force equals mass times acceleration (1 N = 1 kg·m/s²). " +
      '3) Every action has an equal and opposite reaction. In the engine, the gas force on the piston accelerates the piston and, through the rod, turns the crank.',
  },
  {
    id: 'energy-work',
    title: 'Energy, work and power',
    keywords: ['kinetic energy', 'potential energy', 'conservation of energy', 'joule', 'joules', 'work done', 'watt', 'watts', 'energy'],
    text:
      'Kinetic energy KE = ½ m v². Gravitational potential energy PE = m g h. Work W = F d cosθ (joules). Power P = W / t (watts; 1 W = 1 J/s; 1 hp ≈ 0.746 kW). ' +
      'Energy is never created or destroyed, only changed from one form to another (chemical → heat → mechanical work).',
  },
  {
    id: 'momentum',
    title: 'Momentum and collisions',
    keywords: ['momentum', 'impulse', 'collision', 'collisions', 'elastic', 'inelastic', 'crash'],
    text:
      'Momentum p = m v. Impulse J = F Δt = Δp. In a closed system total momentum is conserved. In an elastic collision kinetic energy is also conserved; in an inelastic collision some becomes heat, sound or deformation.',
  },
  {
    id: 'gravity',
    title: 'Gravity and free fall',
    keywords: ['gravity', 'gravitational', 'weight', 'free fall', 'orbit', 'orbits', 'escape velocity', 'falling'],
    text:
      'Near Earth, g ≈ 9.81 m/s², weight W = m g. Newton\'s law of gravitation: F = G m₁ m₂ / r² with G = 6.674×10⁻¹¹ N·m²/kg². Free fall from rest: v = g t and d = ½ g t². Escape velocity from Earth is about 11.2 km/s.',
  },
  {
    id: 'electricity',
    title: 'Electricity: Ohm\'s law and circuits',
    keywords: ['ohm', 'ohms', 'voltage', 'current', 'resistance', 'circuit', 'circuits', 'electric', 'electricity', 'battery', 'resistor', 'amps'],
    text:
      "Ohm's law: V = I R. Electric power P = V I = I² R. Resistors in series add: R = R₁ + R₂; in parallel 1/R = 1/R₁ + 1/R₂. A car's 12 V battery supplying 100 A delivers 1200 W.",
  },
  {
    id: 'waves-light-sound',
    title: 'Waves, light and sound',
    keywords: ['wave', 'waves', 'wavelength', 'frequency', 'sound', 'light', 'speed of light', 'doppler', 'hertz', 'amplitude', 'electromagnetic'],
    text:
      'Wave speed v = f λ. Sound in air travels about 343 m/s at 20 °C; light in vacuum travels 299 792 458 m/s (≈ 3×10⁸ m/s). Visible light has wavelengths of about 400–700 nm. ' +
      'The Doppler effect shifts the frequency when the source and observer move relative to each other.',
  },
  {
    id: 'gas-law',
    title: 'Pressure and the ideal gas law',
    keywords: ['ideal gas', 'gas law', 'pressure', 'boyle', 'charles', 'pv=nrt', 'pascal', 'atmosphere', 'bar'],
    text:
      'Ideal gas law: P V = n R T (R = 8.314 J/mol·K). Boyle: at constant T, P V is constant. Charles: at constant P, V ∝ T (in kelvin). Pressure = force / area (1 Pa = 1 N/m²; 1 atm ≈ 101 325 Pa ≈ 1.013 bar). ' +
      'This is why squeezing the gas in a cylinder raises both pressure and temperature.',
  },
  {
    id: 'fluids',
    title: 'Fluids: density, buoyancy and Bernoulli',
    keywords: ['density', 'buoyancy', 'archimedes', 'bernoulli', 'fluid', 'fluids', 'viscosity', 'float', 'sink', 'hydraulic'],
    text:
      'Density ρ = m / V (water ≈ 1000 kg/m³). Archimedes: the buoyant force equals the weight of the fluid displaced. Bernoulli: along a streamline, P + ½ ρ v² + ρ g h is constant, so faster flow means lower pressure. ' +
      'Hydraulic systems transmit pressure equally: F₂ / A₂ = F₁ / A₁.',
  },
  {
    id: 'torque-rotation',
    title: 'Torque and rotation',
    keywords: ['torque', 'angular', 'rotation', 'rotational', 'moment of inertia', 'flywheel', 'gear', 'gears', 'lever', 'rad/s'],
    text:
      'Torque τ = r F sinθ (N·m). Rotational Newton: τ = I α. Angular speed ω = 2π × rpm / 60 (rad/s). Mechanical power P = τ ω. ' +
      'A flywheel has a large moment of inertia, which smooths the pulses of power strokes. Gears trade speed for torque: a 3:1 reduction gives about 3× the torque at 1/3 of the speed.',
  },
  {
    id: 'oscillations',
    title: 'Oscillations: springs and pendulums',
    keywords: ['pendulum', 'spring', 'hooke', 'harmonic', 'oscillation', 'oscillations', 'resonance', 'vibration', 'vibrations'],
    text:
      "Hooke's law: F = −k x. A mass on a spring has period T = 2π √(m / k); a pendulum has T = 2π √(L / g). Resonance happens when a driving frequency matches the natural frequency, " +
      'which is why engines are balanced and use valve springs and dampers to avoid destructive vibration.',
  },
  {
    id: 'chemistry',
    title: 'Atoms, elements and chemical reactions',
    keywords: ['atom', 'atoms', 'element', 'elements', 'periodic table', 'molecule', 'molecules', 'chemical', 'reaction', 'mole', 'acid', 'proton', 'electron', 'neutron', 'chemistry'],
    text:
      'Atoms have a nucleus of protons and neutrons with electrons around it; the number of protons defines the element. Molecules are atoms bonded together (H₂O, CO₂). ' +
      'A mole is 6.022×10²³ particles. In a chemical reaction atoms are rearranged, not created or destroyed, so equations must balance. pH below 7 is acidic, above 7 is basic.',
  },
  {
    id: 'combustion',
    title: 'Combustion, fuel and knock',
    keywords: ['combustion', 'octane', 'gasoline', 'petrol', 'fuel', 'stoichiometric', 'air-fuel', 'knock', 'detonation', 'co2', 'emissions', 'ignition'],
    text:
      'Gasoline burns with oxygen to make CO₂ and water (roughly C₈H₁₈ + 12.5 O₂ → 8 CO₂ + 9 H₂O), releasing about 44 MJ/kg. The ideal air-fuel ratio for gasoline is about 14.7 : 1 by mass. ' +
      'Knock is uncontrolled auto-ignition of the end gas; a higher octane rating resists it, which allows a higher compression ratio and so a higher efficiency.',
  },
  {
    id: 'engine-types',
    title: 'Diesel, turbo, hybrid and electric',
    keywords: ['diesel', 'diesel cycle', 'compression ignition', 'turbo', 'turbocharger', 'supercharger', 'hybrid', 'electric motor', 'electric car', 'ev', 'two stroke'],
    text:
      'Diesel engines ignite fuel by compression alone with a compression ratio of about 14–22, giving 35–45 % efficiency. A turbocharger uses exhaust energy to push more air in, so more fuel can burn. ' +
      'Electric motors convert 85–95 % of electrical energy to motion, much more than a combustion engine, but the energy storage (battery) is heavier than liquid fuel.',
  },
  {
    id: 'materials',
    title: 'Materials: stress, strain and strength',
    keywords: ['stress', 'strain', 'young', 'modulus', 'fatigue', 'yield', 'steel', 'alloy', 'strength', 'brittle', 'ductile', 'materials'],
    text:
      'Stress σ = F / A (pascals). Strain ε = ΔL / L₀. In the elastic range σ = E ε (E = Young\'s modulus, steel ≈ 200 GPa, aluminum ≈ 70 GPa). Beyond the yield strength the deformation is permanent. ' +
      'Fatigue is failure after many repeated loads below the yield strength, an important reason why connecting rods and crankshafts are carefully designed.',
  },
  {
    id: 'math-basics',
    title: 'Math essentials',
    keywords: ['pythagorean', 'pythagoras', 'quadratic', 'derivative', 'integral', 'algebra', 'geometry', 'area', 'circle', 'trigonometry', 'sine', 'cosine', 'math', 'maths', 'equation', 'fraction', 'percentage'],
    text:
      'Pythagoras: a² + b² = c². Circle: area π r², circumference 2π r. Quadratic ax² + bx + c = 0 has x = (−b ± √(b² − 4ac)) / 2a. sinθ = opposite / hypotenuse, cosθ = adjacent / hypotenuse. ' +
      'A derivative is a rate of change (d/dx of x² is 2x); an integral is the accumulated area under a curve. You can also type a calculation, such as "15% of 80" or "sqrt(144) + 3^2".',
  },
  {
    id: 'space-earth',
    title: 'Earth and space',
    keywords: ['solar system', 'planet', 'planets', 'earth', 'moon', 'sun', 'star', 'stars', 'galaxy', 'universe', 'space', 'mars'],
    text:
      'The solar system has eight planets orbiting the Sun. Earth is about 150 million km from the Sun, light takes about 8 minutes to reach us, and the Moon is about 384 000 km away. ' +
      'The Sun is a star that releases energy by fusing hydrogen into helium. The Milky Way contains hundreds of billions of stars.',
  },
  {
    id: 'biology',
    title: 'Biology basics',
    keywords: ['cell', 'cells', 'dna', 'photosynthesis', 'evolution', 'biology', 'gene', 'genes', 'protein', 'bacteria'],
    text:
      'Cells are the basic units of life. DNA stores genetic information in genes, which code for proteins. Photosynthesis: 6 CO₂ + 6 H₂O + light → C₆H₁₂O₆ + 6 O₂. ' +
      'Evolution by natural selection: individuals with helpful inherited traits survive and reproduce more, so those traits become common over generations.',
  },
  {
    id: 'programming',
    title: 'Programming basics',
    keywords: ['python', 'javascript', 'code', 'coding', 'programming', 'variable', 'loop', 'program', 'typescript', 'algorithm', 'function'],
    text:
      'A program is a list of instructions. Variables store values, functions package reusable steps, loops repeat steps (for / while), and conditions (if / else) choose between paths. ' +
      'Example in Python: total = 0; for n in range(1, 6): total += n gives 15. For writing or debugging real code, download the AI model: it can answer coding questions.',
  },
  {
    id: 'study-tips',
    title: 'Study tips',
    keywords: ['study', 'studying', 'exam', 'exams', 'homework', 'memorize', 'learn', 'learning', 'test', 'revision', 'revise'],
    text:
      'Space your study over several days instead of one long session, test yourself instead of rereading, explain a topic in your own words, and work through practice problems. ' +
      'For physics, always write the known values with units, choose the formula, and check that the units of the answer make sense.',
  },
  {
    id: 'units',
    title: 'Units and conversions',
    keywords: ['unit', 'units', 'si unit', 'metric', 'convert', 'conversion', 'kilogram', 'meter', 'metre', 'litre', 'liter'],
    text:
      'SI base units: metre (m), kilogram (kg), second (s), ampere (A), kelvin (K), mole (mol), candela (cd). 1 km/h = 0.2778 m/s; 1 L = 0.001 m³; 1 hp ≈ 0.746 kW; K = °C + 273.15; °F = °C × 9/5 + 32. ' +
      'I can convert for you: try "100 C to K" or "150 kW to hp".',
  },
];

/* ------------------------------------------------------------------ retrieval */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%\s-]/g, ' ');

/** Ranks the topics for a question by keyword overlap. */
export function retrieveKnowledge(question: string, max = 3): KnowledgeTopic[] {
  const q = ` ${norm(question)} `;
  const scored = KNOWLEDGE_TOPICS.map((t) => {
    let score = 0;
    for (const k of t.keywords) {
      if (q.includes(` ${k} `) || q.includes(` ${k}s `) || (k.length > 4 && q.includes(k))) score += k.includes(' ') ? 3 : 2;
    }
    if (q.includes(norm(t.title).trim())) score += 4;
    return { t, score };
  })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => x.t);
}

/* ------------------------------------------------------------------ prompt for the language model */

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SIM_WORDS =
  /\b(engine|v8|simulat\w*|my |current|now|rpm|efficien\w*|otto|heat input|q_?in|cylinder|piston|crank\w*|displacement|material|power|torque|telemetry|reading|readings|temperature|pressure|dashboard|slider)\b/;

/** True when the question is about the engine / simulation, so the live numbers are worth sending. */
export function isSimulationQuestion(question: string, history: ChatTurn[] = []): boolean {
  const q = norm(question);
  if (SIM_WORDS.test(` ${q} `) || retrieveKnowledge(question, 1).some((k) => /otto|first-law|second-law|efficiency|net-work|conduction|expansion|v8|heat-input|rpm/.test(k.id))) return true;
  // short follow-ups ("why?", "and at 6000 rpm?") continue the previous topic
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  return q.trim().split(/\s+/).length <= 4 && !!lastUser && SIM_WORDS.test(` ${norm(lastUser.content)} `);
}

/** What the worker needs for one question: chat turns plus optional context (the worker owns the system prompt). */
export function buildTutorRequest(question: string, t: SimTelemetry, history: ChatTurn[]) {
  const facts = retrieveKnowledge(question, 2)
    .map((k) => `- ${k.title}: ${k.text}`)
    .join('\n');
  const messages = [...history.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 600) })), { role: 'user' as const, content: question }];
  const context: { telemetry?: string; facts?: string } = {};
  if (isSimulationQuestion(question, history)) context.telemetry = telemetryToPrompt(t);
  if (facts) context.facts = facts;
  return { messages, context };
}

/* ------------------------------------------------------------------ offline rule-based answers */

function efficiencyAnswer(t: SimTelemetry): string {
  const b = t.baseline;
  const d = (t.etaIndicated - b.etaIndicated) * 100;
  const head =
    `Your indicated efficiency is ${pct(t.etaIndicated)} (default engine: ${pct(b.etaIndicated)}), ` +
    (Math.abs(d) < 0.05
      ? 'so it is essentially unchanged.'
      : `${d < 0 ? 'down' : 'up'} ${Math.abs(d).toFixed(1)} percentage points${d < 0 ? '.' : ', so it has not dropped. Here is what moved it.'}`);
  const why: string[] = [];
  why.push(
    `The compression ratio is fixed at ${t.compressionRatio}, so the ideal Otto efficiency η = 1 − r^(1−γ) stays at ${pct(t.etaOtto)}. ` +
      `Only the heat-loss fraction changes it: η_indicated = η_Otto × (1 − loss) = ${pct(t.etaOtto)} × (1 − ${pct(t.lossFraction)}). ` +
      `The default engine loses ${pct(b.lossFraction)}.`
  );
  const dT = t.peakTempK - b.peakTempK;
  if (Math.abs(dT) > 1)
    why.push(
      `Heat input is ${t.heatInputPct.toFixed(0)} % (default ${b.heatInputPct} %), so the peak gas temperature is ${(t.peakTempK - 273.15).toFixed(0)} °C ` +
        `(default ${(b.peakTempK - 273.15).toFixed(0)} °C). ${dT > 0 ? 'Hotter gas pushes the loss term up.' : 'Cooler gas pushes the loss term down.'}`
    );
  if (t.materialLabel !== b.materialLabel)
    why.push(
      `The cylinder material is ${t.materialLabel} (k = ${t.conductivityWmK} W/m·K; default ${b.materialLabel}, k = ${b.conductivityWmK}). ` +
        `From Fourier's law q = k A ΔT / d, ${t.conductivityWmK < b.conductivityWmK ? 'a lower k carries less heat through the wall, which lowers the loss term but makes the wall hotter' : 'a higher k carries more heat through the wall, which raises the loss term but keeps the wall cooler'}: ` +
        `wall ${t.wallTempC.toFixed(0)} °C (default ${b.wallTempC.toFixed(0)} °C).`
    );
  if (t.wallStatus !== 'ok')
    why.push(`The wall is ${t.wallStatus === 'hot' ? 'near' : 'over'} its ${t.maxServiceTempC.toFixed(0)} °C limit, so even if η looks fine the material is at risk.`);
  if (why.length === 1) why.push('Nothing differs from the default settings. Try changing the heat input or the material and watch η.');
  return `${head}\n\n${why.join('\n\n')}`;
}

function ottoAtRpmAnswer(t: SimTelemetry): string {
  const cycleMs = (120 / t.rpm) * 1000;
  const strokeMs = cycleMs / 4;
  const fireMs = cycleMs / 8;
  return (
    `At ${t.rpm.toFixed(0)} rpm the crank turns ${(t.rpm * 6).toFixed(0)}° per second, so one four-stroke cycle (720°) takes ${cycleMs.toFixed(1)} ms ` +
    `and each 180° stroke takes ${strokeMs.toFixed(1)} ms. With 8 cylinders a power stroke starts every ${fireMs.toFixed(1)} ms (firing order ${FIRING_ORDER}).\n\n` +
    `Per cylinder: 1) Intake draws in fresh charge. 2) Compression squeezes it by r = ${t.compressionRatio}. ` +
    `3) Combustion adds Q_in = ${t.qInJ.toFixed(0)} J at nearly constant volume: gas reaches about ${(t.peakTempK - 273.15).toFixed(0)} °C and ${t.peakPressureBar.toFixed(0)} bar, then expands and does the work. ` +
    `4) Exhaust pushes out Q_out = ${t.qOutJ.toFixed(0)} J worth of heat.\n\n` +
    `Net work per cycle W_net = Q_in − Q_out = ${t.netWorkJ.toFixed(0)} J per cylinder. Over 8 cylinders at this speed that is about ${t.powerKw.toFixed(0)} kW. ` +
    `Ideal efficiency η = 1 − r^(1−γ) = ${pct(t.etaOtto)}; with heat loss the engine reaches ${pct(t.etaIndicated)}.`
  );
}

function wallAnswer(t: SimTelemetry): string {
  const dT = t.wallTempC + 273.15 - WALL_MODEL.ambientRefK;
  return (
    `Cylinder material: ${t.materialLabel}, k = ${t.conductivityWmK} W/m·K, α = ${(t.expansionPerK * 1e6).toFixed(1)}×10⁻⁶ per K.\n` +
    `The wall is at ${t.wallTempC.toFixed(0)} °C (limit ${t.maxServiceTempC.toFixed(0)} °C): ${t.wallStatus === 'ok' ? 'within the limit' : t.wallStatus === 'hot' ? 'close to the limit' : 'over the limit'}.\n\n` +
    `Conduction: q = k A ΔT / d, so a larger k moves heat to the coolant faster and keeps the wall cooler.\n` +
    `Expansion: ΔL = α L₀ ΔT = ${(t.expansionPerK * 1e6).toFixed(1)}×10⁻⁶ × ${t.boreMm.toFixed(1)} mm × ${dT.toFixed(0)} K ≈ ${t.boreGrowthMm.toFixed(3)} mm of bore growth.`
  );
}

function powerAnswer(t: SimTelemetry): string {
  return (
    `Net work per cylinder per cycle: W_net = Q_in − Q_out = ${t.qInJ.toFixed(0)} J − ${t.qOutJ.toFixed(0)} J = ${t.netWorkJ.toFixed(0)} J.\n` +
    `Power: P = W_net × 8 × RPM / 120 = ${t.netWorkJ.toFixed(0)} × 8 × ${t.rpm.toFixed(0)} / 120 ≈ ${t.powerKw.toFixed(0)} kW ` +
    `(default engine at this speed: ${t.baseline.powerKw.toFixed(0)} kW). Torque ≈ ${t.torqueNm.toFixed(0)} N·m.`
  );
}

/* ---- conversation ---- */

const JOKES = [
  'Why can you never trust an atom? Because they make up everything.',
  'I would tell you a joke about entropy, but it would only get more disorganized.',
  'A piston walks into a bar and says: "I need a ring, I keep losing compression."',
  'Why did the physics teacher break up with the thermometer? There were too many degrees of separation.',
];
let jokeIndex = 0;

const CAPABILITIES =
  'Without the AI model I can: explain thermodynamics, the Otto cycle and your live engine readings; do math ("15% of 80", "sqrt(144) + 3^2"); convert units ("100 C to K", "150 kW to hp"); ' +
  'explain this app (who built it, hand gestures, gearbox keys, themes, Quick Presets); and explain basic physics, chemistry, electricity, materials, math and study topics. With the AI model downloaded (button above, one time), I can chat about almost anything, including coding and general knowledge.';

function conversationAnswer(question: string, t: SimTelemetry): string | null {
  const q = norm(question).replace(/\s+/g, ' ').trim();
  if (!q) return null;
  const starts = (re: RegExp) => re.test(q);
  if (starts(/^(hi|hello|hey|yo|hola|howdy|sup|greetings|good (morning|afternoon|evening))\b/) && q.split(' ').length <= 4)
    return `Hello! I'm your Physics Engine Lab tutor. Your engine is running at ${t.rpm.toFixed(0)} rpm with ${(t.etaIndicated * 100).toFixed(1)} % efficiency. Ask me about it, try a quick question below, or ask me anything else.`;
  if (starts(/^(how are you|how are you doing|how s it going|how do you do|whats up|what s up)\b/))
    return "I'm doing great, thanks for asking! Ready to talk physics, math or anything else. What would you like to know?";
  if (/\b(who|which (group|team|school)) (made|built|created|developed|designed)\b|\bwho (are the )?(makers|creators|developers)\b|\bgroup 6\b|\bwhat is this (app|project|simulation)\b|\babout (this|the) (app|project)\b|\bperformance task\b/.test(q))
    return APP_IDENTITY;
  if (starts(/(who|what) are you|your name|who made you|who built you|are you (an? )?(ai|bot|robot|human)/))
    return "I'm the Physics Engine Lab tutor, a small AI assistant that lives inside this app. I can read your live V8 simulation numbers and explain them. I work fully offline: a built-in knowledge base answers instantly, and an optional downloaded language model lets me chat about almost anything.";
  if (starts(/^(help|help me|what can you do|what do you do|commands|how do i use you|how does this work)\b/) || /what can (you|i) (do|ask)/.test(q)) return CAPABILITIES;
  if (starts(/^(thanks|thank you|thx|ty|cheers|great|awesome|nice|cool)\b/)) return "You're welcome! Ask me another question whenever you like.";
  if (starts(/^(bye|goodbye|see you|good night|cya)\b/)) return 'Goodbye! Come back any time.';
  if (/\b(joke|funny)\b/.test(q)) return JOKES[jokeIndex++ % JOKES.length];
  if (/\bwhat (time|day|date)\b|\btoday s date\b|\bcurrent (time|date)\b/.test(q)) {
    const d = new Date();
    return `It is ${d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} (from your device clock).`;
  }
  if (/\b(are you|do you work) (offline|online)\b|\bwork offline\b|\binternet\b/.test(q))
    return 'Yes, I work offline. The knowledge base is part of the app, and the optional AI model, once downloaded, is stored on your device. Internet is only needed for that one download.';
  return null;
}

/** Answers that never need a language model: calculator, unit conversion. */
export function answerDeterministic(question: string): string | null {
  return tryConversion(question) ?? tryMath(question);
}

/** Rule-based answer that works with no model and no network. */
export function answerOffline(question: string, t: SimTelemetry): string {
  const det = answerDeterministic(question);
  if (det) return det;
  const chat = conversationAnswer(question, t);
  if (chat) return chat;

  const q = norm(question);
  const has = (...w: string[]) => w.some((x) => q.includes(x));

  if (has('efficien') && has('drop', 'lower', 'less', 'decreas', 'fell', 'why', 'went down', 'worse', 'low')) return efficiencyAnswer(t);
  if (has('otto') && has('rpm', 'current', 'my', 'now', 'speed')) return ottoAtRpmAnswer(t);
  if (has('power', 'torque', 'net work') && has('my', 'current', 'now', 'how much', 'what is')) return powerAnswer(t);
  if (has('wall', 'material', 'conduct', 'expansion', 'overheat', 'bore growth') && has('my', 'current', 'now', 'why', 'is')) return wallAnswer(t);

  // Questions about this app itself: exact, complete answers that never depend on retrieval ranking
  if (/\b(gestures?|hand (tracking|control|controls)|webcam|pinch|fist|thumbs? up|peace sign)\b/.test(q) || /^(the )?(app )?controls?$|\b(what are|show|list|explain) (me )?(the )?(app )?controls\b|\bhow do (i|the) (use|control|controls)\b/.test(q.trim()))
    return APP_GESTURES;
  if (has('preset', 'cold idle', 'peak efficiency', 'thermal overheat', 'high conduction')) return APP_PRESETS;
  if (has('moss green', 'red room', 'deep space', 'ultra theme', 'christmas', ' theme')) return APP_THEMES;
  if (/\b(shortcuts?|keyboard|gearbox|presentation mode|auto-?orbit|slow motion|view modes?|features?|bgm|text to speech)\b/.test(q)) return APP_FEATURES;

  const hits = retrieveKnowledge(question, 2);
  if (hits.length === 0) {
    return (
      "That one is outside my built-in notes, and I'd rather not guess. " +
      'Tap "Get AI model" above (a one-time download) and I can chat about almost anything, even offline afterwards. ' +
      `Meanwhile I can help with: thermodynamics and the Otto cycle, your live engine readings, forces and energy, electricity, waves, gases, materials, chemistry basics, math and unit conversions. Try "help" to see examples.`
    );
  }
  const body = hits.map((k) => `${k.title}\n${k.text}`).join('\n\n');
  const extra = hits[0].id === 'efficiency' ? `\n\nYour engine right now: η_Otto = ${pct(t.etaOtto)}, indicated efficiency = ${pct(t.etaIndicated)}.` : '';
  return body + extra;
}

/** Quick-ask chips shown in the assistant drawer. */
export const QUICK_ASKS: { label: string; question: string }[] = [
  { label: 'Why did my efficiency drop?', question: 'Why did my efficiency drop?' },
  { label: 'Otto cycle at my RPM', question: 'Explain the Otto cycle at my current RPM.' },
  { label: '1st & 2nd Law', question: 'Explain the First and Second Laws of Thermodynamics for this engine.' },
  { label: 'Net work & power', question: 'What is my current net work and power, and how are they calculated?' },
  { label: 'Cylinder wall & material', question: 'How does my cylinder material affect heat conduction and thermal expansion?' },
  { label: 'V8 firing order', question: 'Explain the V8 kinematics and firing order.' },
  { label: 'How do hand gestures work?', question: 'How do hand gestures work?' },
  { label: 'About this app', question: 'What is this app and who made it?' },
  { label: 'What can you do?', question: 'What can you do?' },
];
