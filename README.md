# Physics Engine Lab

Interactive 3D simulation of a four-stroke V8 engine (Physics 2 Performance Task, Group 6).
It runs fully offline in the browser. Based on the open-source project "3D Engine Lab" by shuen-05 (MIT License).

## Run

```bash
npm install
npm run dev        # development server
npm run build      # production build
npm run preview    # serve the production build at http://localhost:4173
```

## What you can change

| Control | Where | Effect |
| --- | --- | --- |
| Control 1: Heat Input (Q in), 20 to 150 % | left panel | fuel energy per cycle, peak temperature and pressure, efficiency, flame colour |
| Control 2: Displacement, 3.5 to 6.5 L | left panel | bore and stroke, piston travel, cylinder volume, air and fuel per cycle, power |
| Control 3: Cylinder Material | left panel | thermal conductivity k, wall temperature, heat loss, thermal expansion, wall heat map |
| Engine speed, Play / Pause, 3D view | left panel | power and fuel use at that rpm, animation, Normal / Cutaway / Exploded |

All results appear in the right panel and all use full-load (wide-open throttle) operation.

## Code map

```
src/
  App.tsx                    layout, animation loop, shared state
  components/
    ControlPanel.tsx         every control, labelled
    ResultsPanel.tsx         every result (per cylinder, whole engine, cylinder wall)
    PVDiagram.tsx            live pressure-volume diagram of cylinder 1
  engine/                    physics, no graphics
    engineParams.ts          shared settings (bore, stroke, heat input, material) and derived volumes
    cylinderMaterials.ts     k, expansion coefficient, density, service temperature, look of 4 materials
    thermodynamics.ts        Otto-cycle model, heat input, wall heat transfer, power and fuel cost
    kinematics.ts            slider-crank piston motion, valve lift
    firingOrder.ts           8-cylinder state for every crank angle
  three/                     3D scene (Three.js)
    V8Assembly.ts            procedural V8 (block, pistons, rods, crankshaft, cams, valves)
    FlowVisualizer.ts        spark, flame, chamber light, exhaust puffs
    materials.ts             metal finishes and the blue-to-red wall heat map
    EngineCanvas.tsx         renderer, camera, orbit controls, views, hover labels
```

## Main equations (see the technical binder, Section 2)

* First law over one cycle: W_net = Q_in - Q_out  (delta U = 0)
* Efficiency: eta = 1 - Q_out / Q_in, ideal Otto eta = 1 - r^(1 - gamma)
* Wall conduction: q = (T_gas - T_coolant) / (1/h_g + t/k + 1/h_c), which contains Q/t = k A dT / d
* Thermal expansion: delta L = alpha L0 delta T
* Power = W_net x 8 cylinders x rpm / 120
