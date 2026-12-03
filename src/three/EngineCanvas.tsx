import { forwardRef, useEffect, useImperativeHandle, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createEngineMaterials, EngineMaterialPalette, applyCylinderMaterial, applyHeatMap, applyRedRoomMaterials } from './materials';
import { V8Assembly } from './V8Assembly';
import { FlowVisualizer } from './FlowVisualizer';
import { CylinderTelemetry, ViewMode } from '../engine/types';
import { ENGINE_COMPONENTS } from '../engine/componentSpecs';
import { EngineParams, CylinderMaterialId } from '../engine/engineParams';
import { getWallThermalState, WALL_MODEL } from '../engine/thermodynamics';
import { Camera } from 'lucide-react';
import { Theme } from '../theme';
import { getRenderProfile } from './deviceProfile';

/** Scene colours per UI theme (the 3D scene follows the dark/light switch). */
const SCENE_THEME: Record<Theme, { bg: number; grid: number; gridFaint: number; floorOpacity: number; exposure: number }> = {
  dark: { bg: 0x06080d, grid: 0x334155, gridFaint: 0x0f172a, floorOpacity: 0.35, exposure: 1.2 },
  light: { bg: 0xe9eef5, grid: 0x94a3b8, gridFaint: 0xcbd5e1, floorOpacity: 0.18, exposure: 1.05 },
  red: { bg: 0x090204, grid: 0x7a1428, gridFaint: 0x2a0710, floorOpacity: 0.55, exposure: 1.15 },
};

/** Studio lighting per theme: [colour, intensity]. The Red Room swaps the cool studio for crimson / magenta drama. */
interface LightLook {
  ambient: [number, number];
  key: [number, number];
  fill: [number, number];
  rim: [number, number];
  under: number; // warm red underglow intensity
  env: number; // image-based lighting strength
}
const STUDIO: LightLook = {
  ambient: [0xffffff, 0.5],
  key: [0xfffaed, 2.0],
  fill: [0x93c5fd, 1.3],
  rim: [0x0ea5e9, 1.5],
  under: 0,
  env: 1,
};
const LIGHT_LOOK: Record<Theme, LightLook> = {
  dark: STUDIO,
  light: STUDIO,
  red: {
    ambient: [0x4a0c1a, 0.9],
    key: [0xff8a7a, 1.5],
    fill: [0xff2d78, 1.5],
    rim: [0xff1e42, 3.2],
    under: 160,
    env: 0.35,
  },
};

/** Smooth camera angles (position + look-at target) for the preset bar. Crankshaft axis = Z, banks tilt towards +/-X. */
export type CameraPresetId = 'iso' | 'piston' | 'crank' | 'valve';
const CAMERA_PRESETS: { id: CameraPresetId; label: string; short: string; pos: [number, number, number]; target: [number, number, number] }[] = [
  { id: 'iso', label: 'Isometric', short: 'Iso', pos: [23, 21, 29], target: [0, 3, 0] },
  { id: 'piston', label: 'Piston & Spark', short: 'Piston', pos: [16, 12, 13], target: [6.6, 6.8, 2.9] },
  { id: 'crank', label: 'Crankshaft', short: 'Crank', pos: [-13, 3, 21], target: [0, 0, 0] },
  { id: 'valve', label: 'Valve Train', short: 'Valve', pos: [0, 27, 13], target: [0, 9, 0] },
];
const PRESET_MS = 900;

interface CamTween {
  fromP: THREE.Vector3;
  fromT: THREE.Vector3;
  toP: THREE.Vector3;
  toT: THREE.Vector3;
  start: number;
}

/** Keep the engine fully in frame on narrow (portrait) canvases by widening the vertical field of view. */
const BASE_FOV = 45;
const MIN_HORIZONTAL_ASPECT = 1.15;
function fovForAspect(aspect: number): number {
  if (aspect >= MIN_HORIZONTAL_ASPECT) return BASE_FOV;
  const half = Math.tan((BASE_FOV * Math.PI) / 360);
  const fov = (2 * Math.atan((half * MIN_HORIZONTAL_ASPECT) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.min(fov, 95);
}

/** Radians of camera rotation per full-frame hand sweep (hand-gesture orbit). */
const ORBIT_YAW_GAIN = 4.5;
const ORBIT_PITCH_GAIN = 3.0;

/** Imperative API used by the hand-gesture mode. */
export interface EngineCanvasHandle {
  /** Orbit the camera by a screen-space drag (fractions of the view: +x right, +y down). Smoothed per frame. */
  orbit: (dx: number, dy: number) => void;
}

interface EngineCanvasProps {
  telemetryList: CylinderTelemetry[];
  crankAngle: number;
  viewMode: ViewMode;
  explodedProgress: number;
  engineParams: EngineParams;
  theme?: Theme;
  /** Clear (alpha) background so a live camera feed behind the canvas shows through (AR backdrop mode). */
  transparent?: boolean;
}

/** 3D view of the V8: scene, camera, lights, the engine itself, combustion effects and the heat map. */
export const EngineCanvas = forwardRef<EngineCanvasHandle, EngineCanvasProps>(function EngineCanvas(
  { telemetryList, crankAngle, viewMode, explodedProgress, engineParams, theme = 'dark', transparent = false },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const assemblyRef = useRef<V8Assembly | null>(null);
  const visualizerRef = useRef<FlowVisualizer | null>(null);
  const materialsRef = useRef<EngineMaterialPalette | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2());
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const floorMatRef = useRef<THREE.ShadowMaterial | null>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;
  const controlsRef = useRef<OrbitControls | null>(null);
  const tweenRef = useRef<CamTween | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetId | null>('iso');
  const lightsRef = useRef<{
    ambient: THREE.AmbientLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    under: THREE.PointLight;
  } | null>(null);
  const embersRef = useRef<THREE.Points | null>(null);
  const pendingOrbit = useRef({ theta: 0, phi: 0 });

  useImperativeHandle(
    ref,
    () => ({
      orbit: (dx, dy) => {
        tweenRef.current = null;
        pendingOrbit.current.theta -= dx * ORBIT_YAW_GAIN;
        pendingOrbit.current.phi -= dy * ORBIT_PITCH_GAIN;
      },
    }),
    []
  );

  // Hover tooltip: name and material of the part under the mouse
  const [hoveredComponent, setHoveredComponent] = useState<{
    name: string;
    category: string;
    material: string;
    tempK?: number;
  } | null>(null);

  // The render loop reads the latest props from this ref (no re-subscribing every frame)
  const latestProps = useRef({ telemetryList, crankAngle, viewMode, explodedProgress, engineParams });
  latestProps.current = { telemetryList, crankAngle, viewMode, explodedProgress, engineParams };
  const appliedParamsRef = useRef<EngineParams | null>(null);
  const appliedMaterialRef = useRef<CylinderMaterialId | null>(null);

  const goToPreset = useCallback((id: CameraPresetId) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!camera || !controls || !preset) return;
    pendingOrbit.current.theta = 0;
    pendingOrbit.current.phi = 0;
    tweenRef.current = {
      fromP: camera.position.clone(),
      fromT: controls.target.clone(),
      toP: new THREE.Vector3(...preset.pos),
      toT: new THREE.Vector3(...preset.target),
      start: performance.now(),
    };
    setActivePreset(id);
  }, []);

  // Save the current 3D view as a PNG (used for the figures in the technical binder)
  const handleCaptureScreenshot = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;
    rendererRef.current.render(sceneRef.current, cameraRef.current);
    const link = document.createElement('a');
    link.download = `Physics_Engine_Lab_${Date.now()}.png`;
    link.href = rendererRef.current.domElement.toDataURL('image/png');
    link.click();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const initial = SCENE_THEME[themeRef.current];
    scene.background = new THREE.Color(initial.bg);
    scene.fog = new THREE.FogExp2(initial.bg, 0.006);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.fov = fovForAspect(container.clientWidth / Math.max(1, container.clientHeight));
    camera.updateProjectionMatrix();
    // The model is ~25 x 20 x 27 units: start far enough back to show all of it (also in the exploded view)
    camera.position.set(23, 21, 29);
    cameraRef.current = camera;

    // Cheaper render budget on phones / tablets (see deviceProfile.ts)
    const profile = getRenderProfile();

    // Renderer with Soft Shadows and High Dynamic Range Exposure
    const renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias,
      alpha: true,
      powerPreference: 'high-performance',
      // Desktop keeps the buffer; on mobile it is skipped (the screenshot button renders and reads in the same tick)
      preserveDrawingBuffer: !profile.isMobile,
    });
    const initW = Math.max(10, container.clientWidth || window.innerWidth);
    const initH = Math.max(10, container.clientHeight || window.innerHeight);
    renderer.setSize(initW, initH, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxPixelRatio));
    renderer.domElement.className = 'w-full h-full block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initial.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // HDR Environment Reflections via PMREMGenerator & RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.5;
    controls.maxDistance = 80;
    controls.target.set(0, 3, 0);
    controls.maxPolarAngle = Math.PI * 0.95;
    controlsRef.current = controls;
    // Grabbing the view with the mouse / finger takes over from a running preset move
    controls.addEventListener('start', () => {
      tweenRef.current = null;
      setActivePreset(null);
    });
    const orbitOffset = new THREE.Vector3();
    const orbitSph = new THREE.Spherical();

    // Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    // Warm Key Light (Casts soft shadows)
    const keyLight = new THREE.DirectionalLight(0xfffaed, 2.0);
    keyLight.position.set(14, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 50;
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 15;
    keyLight.shadow.camera.bottom = -15;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    // Cool Fill Light
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.3);
    fillLight.position.set(-16, 14, -12);
    scene.add(fillLight);

    // Cyan Rim Back-Light
    const rimLight = new THREE.DirectionalLight(0x0ea5e9, 1.5);
    rimLight.position.set(0, -12, -18);
    scene.add(rimLight);

    // Red Room: warm red underglow (off in the other themes)
    const underGlow = new THREE.PointLight(0xff1030, 0, 45, 2);
    underGlow.position.set(0, -3.4, 0);
    scene.add(underGlow);
    lightsRef.current = { ambient: ambientLight, key: keyLight, fill: fillLight, rim: rimLight, under: underGlow };

    // Red Room: slow floating embers / dust (visible only in that theme)
    const emberCount = profile.isMobile ? 70 : 160;
    const emberPos = new Float32Array(emberCount * 3);
    const emberSpeed = new Float32Array(emberCount);
    const emberPhase = new Float32Array(emberCount);
    const spawnEmber = (i: number, anywhere: boolean) => {
      emberPos[i * 3] = (Math.random() - 0.5) * 48;
      emberPos[i * 3 + 1] = anywhere ? -5 + Math.random() * 32 : -5 + Math.random() * 2;
      emberPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
      emberSpeed[i] = 0.35 + Math.random() * 0.9;
      emberPhase[i] = Math.random() * Math.PI * 2;
    };
    for (let i = 0; i < emberCount; i++) spawnEmber(i, true);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = spriteCanvas.height = 32;
    const sctx = spriteCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 32, 32);
    }
    const emberTex = new THREE.CanvasTexture(spriteCanvas);
    const emberMat = new THREE.PointsMaterial({
      map: emberTex,
      color: 0xff4a5a,
      size: 0.38,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    embers.frustumCulled = false;
    embers.visible = false;
    scene.add(embers);
    embersRef.current = embers;
    let lastFrame = performance.now();

    // Reflective Metallic Ground Grid & Shadow Receiver
    const floorGeo = new THREE.PlaneGeometry(60, 60);
    const floorMat = new THREE.ShadowMaterial({ opacity: initial.floorOpacity });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(36, 36, initial.grid, initial.gridFaint);
    grid.position.y = -4.49;
    gridRef.current = grid;
    scene.add(grid);

    // Procedural materials, the V8 and the combustion effects
    const materials = createEngineMaterials();
    materialsRef.current = materials;

    const assembly = new V8Assembly(materials);
    assemblyRef.current = assembly;
    scene.add(assembly.root);

    const visualizer = new FlowVisualizer();
    visualizerRef.current = visualizer;
    scene.add(visualizer.root);

    // Responsive Resize Handler with ResizeObserver (Buffered into RAF to prevent canvas blanking)
    let lastW = initW;
    let lastH = initH;
    let pendingResize = false;
    let targetW = initW;
    let targetH = initH;

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      // Guard against zero/collapsed states (e.g. during layout reflows or tab switching)
      if (w < 10 || h < 10) return;
      // Avoid micro-jitter triggers (sub-pixel oscillation)
      if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 2) return;
      targetW = w;
      targetH = h;
      pendingResize = true;
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // WebGL Context Lost / Restored Protection
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      console.warn('WebGL context lost, awaiting restoration...');
    };
    const handleContextRestored = () => {
      console.info('WebGL context restored');
      if (container) {
        targetW = container.clientWidth;
        targetH = container.clientHeight;
        pendingResize = true;
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Hover tooltip (raycast against the engine meshes)
    const handlePointerMove = (e: MouseEvent) => {
      if (!container || !cameraRef.current || !assemblyRef.current) return;
      const rect = container.getBoundingClientRect();
      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
      const intersects = raycasterRef.current.intersectObjects(assemblyRef.current.root.children, true);

      if (intersects.length > 0) {
        let current: THREE.Object3D | null = intersects[0].object;
        while (current && !current.userData?.componentId && current.parent) {
          current = current.parent;
        }
        if (current && current.userData?.componentId) {
          const spec = ENGINE_COMPONENTS[current.userData.componentId as string];
          const cylId = current.userData.cylId as number | undefined;
          const cylTelem = cylId ? latestProps.current.telemetryList.find((c) => c.id === cylId) : undefined;
          if (spec) {
            setHoveredComponent({
              name: cylId ? `${spec.name} (Cyl #${cylId})` : spec.name,
              category: spec.category,
              material: spec.material,
              tempK: cylTelem ? cylTelem.tempKelvin : undefined,
            });
            return;
          }
        }
      }
      setHoveredComponent(null);
    };
    container.addEventListener('mousemove', handlePointerMove);

    // Render loop. It is stopped completely (not just throttled) while the page / app is in the
    // background and restarted when it comes back, so the GPU and CPU stay idle in the meantime.
    let animId = 0;
    let running = false;
    // Wall thermal state only changes with the params object: compute it once per change, not per frame
    let wallParams: EngineParams | null = null;
    let wall = getWallThermalState(latestProps.current.engineParams);
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const nowMs = performance.now();
      const frameDt = Math.min(0.1, (nowMs - lastFrame) / 1000);
      lastFrame = nowMs;

      // Camera preset move (ease in-out)
      const tw = tweenRef.current;
      if (tw) {
        const k = Math.min(1, (nowMs - tw.start) / PRESET_MS);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        camera.position.lerpVectors(tw.fromP, tw.toP, e);
        controls.target.lerpVectors(tw.fromT, tw.toT, e);
        if (k >= 1) tweenRef.current = null;
      }

      // Red Room embers drift upwards and sway, then respawn near the floor
      if (embers.visible) {
        const t = nowMs / 1000;
        for (let i = 0; i < emberCount; i++) {
          emberPos[i * 3 + 1] += emberSpeed[i] * frameDt;
          emberPos[i * 3] += Math.sin(t * 0.6 + emberPhase[i]) * 0.25 * frameDt;
          emberPos[i * 3 + 2] += Math.cos(t * 0.5 + emberPhase[i]) * 0.25 * frameDt;
          if (emberPos[i * 3 + 1] > 27) spawnEmber(i, false);
        }
        emberGeo.attributes.position.needsUpdate = true;
      }

      // Hand-gesture orbit: ease towards the requested rotation so ~30 Hz tracking looks smooth at 60 Hz
      const po = pendingOrbit.current;
      if (Math.abs(po.theta) > 1e-4 || Math.abs(po.phi) > 1e-4) {
        const k = 0.3;
        orbitOffset.copy(camera.position).sub(controls.target);
        orbitSph.setFromVector3(orbitOffset);
        orbitSph.theta += po.theta * k;
        orbitSph.phi = Math.min(controls.maxPolarAngle, Math.max(0.05, orbitSph.phi + po.phi * k));
        orbitSph.makeSafe();
        orbitOffset.setFromSpherical(orbitSph);
        camera.position.copy(controls.target).add(orbitOffset);
        camera.lookAt(controls.target);
        po.theta *= 1 - k;
        po.phi *= 1 - k;
      }
      controls.update();

      if (pendingResize) {
        lastW = targetW;
        lastH = targetH;
        camera.aspect = targetW / targetH;
        camera.fov = fovForAspect(camera.aspect);
        camera.updateProjectionMatrix();
        renderer.setSize(targetW, targetH, false);
        pendingResize = false;
      }

      const p = latestProps.current;
      const palette = materialsRef.current;
      const asm = assemblyRef.current;
      const viz = visualizerRef.current;
      if (asm && viz && palette) {
        // Control 3: re-skin block / pistons / sleeves when the material changes
        if (appliedMaterialRef.current !== p.engineParams.material) {
          applyCylinderMaterial(palette, p.engineParams.material);
          appliedMaterialRef.current = p.engineParams.material;
        }
        // Wall-temperature heat map: blue at coolant temperature, red at the material limit
        if (wallParams !== p.engineParams) {
          wall = getWallThermalState(p.engineParams);
          wallParams = p.engineParams;
        }
        applyHeatMap(
          palette,
          (wall.wallTempK - WALL_MODEL.coolantTempK) / (wall.maxServiceTempK - WALL_MODEL.coolantTempK)
        );

        // Control 2: push bore / stroke into the meshes only when they changed (no rebuild)
        if (appliedParamsRef.current !== p.engineParams) {
          asm.setEngineParams(p.engineParams);
          appliedParamsRef.current = p.engineParams;
        }

        asm.updateKinematics(
          p.telemetryList,
          100,
          p.explodedProgress,
          'translucent',
          p.viewMode === 'cutaway',
          null,
          null,
          p.crankAngle
        );

        // Control 1: flame colour / brightness follow heat input
        viz.setHeatInput(p.engineParams.heatInputPct);
        viz.update(p.telemetryList);
      }

      renderer.render(scene, camera);
    };
    const startLoop = () => {
      if (running) return;
      running = true;
      animId = requestAnimationFrame(animate);
    };
    const stopLoop = () => {
      running = false;
      cancelAnimationFrame(animId);
    };
    // visibilitychange also fires when the Android activity is paused / resumed (Capacitor WebView)
    const handleVisibility = () => (document.hidden ? stopLoop() : startLoop());
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('mousemove', handlePointerMove);
      controlsRef.current = null;
      lightsRef.current = null;
      embersRef.current = null;
      emberGeo.dispose();
      emberMat.dispose();
      emberTex.dispose();
      renderer.dispose();
      pmremGenerator.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Switch the scene between the dark and light theme (and the transparent AR backdrop) without rebuilding it
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;
    const t = SCENE_THEME[theme];
    if (transparent) {
      scene.background = null;
      scene.fog = null;
      renderer.setClearColor(0x000000, 0);
    } else {
      scene.background = new THREE.Color(t.bg);
      if (scene.fog) (scene.fog as THREE.FogExp2).color.setHex(t.bg);
      else scene.fog = new THREE.FogExp2(t.bg, 0.006);
    }
    if (gridRef.current) gridRef.current.visible = !transparent;

    // Studio lights, image-based lighting, embers, exhaust-header glow and flame palette follow the theme
    const look = LIGHT_LOOK[theme];
    const lights = lightsRef.current;
    if (lights) {
      lights.ambient.color.setHex(look.ambient[0]);
      lights.ambient.intensity = look.ambient[1];
      lights.key.color.setHex(look.key[0]);
      lights.key.intensity = look.key[1];
      lights.fill.color.setHex(look.fill[0]);
      lights.fill.intensity = look.fill[1];
      lights.rim.color.setHex(look.rim[0]);
      lights.rim.intensity = look.rim[1];
      lights.under.intensity = look.under;
    }
    scene.environmentIntensity = look.env;
    if (embersRef.current) embersRef.current.visible = theme === 'red';
    if (materialsRef.current) applyRedRoomMaterials(materialsRef.current, theme === 'red');
    visualizerRef.current?.setRedRoom(theme === 'red');
    renderer.toneMappingExposure = t.exposure;
    if (floorMatRef.current) floorMatRef.current.opacity = t.floorOpacity;
    const grid = gridRef.current;
    if (grid) {
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
      (mats[0] as THREE.LineBasicMaterial).color.setHex(t.grid);
      if (mats[1]) (mats[1] as THREE.LineBasicMaterial).color.setHex(t.gridFaint);
    }
  }, [theme, transparent]);

  return (
    <div className="relative z-[1] w-full h-full overflow-hidden">
      <div
        ref={containerRef}
        role="img"
        aria-label="Interactive 3D model of a four-stroke V8 engine. Drag to rotate, pinch or scroll to zoom."
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing overflow-hidden"
      />

      {/* Hover badge: what is this part? */}
      {hoveredComponent && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-panel/95 border border-accent/60 rounded-lg p-2.5 shadow-xl max-w-[min(20rem,calc(100%-5.5rem))] text-xs font-sans">
          <span className="font-mono text-[10px] text-accent uppercase tracking-wider block">{hoveredComponent.category}</span>
          <span className="font-bold text-fg block mt-0.5">{hoveredComponent.name}</span>
          <span className="text-[11px] text-fg-muted block mt-0.5">{hoveredComponent.material}</span>
          {hoveredComponent.tempK !== undefined && (
            <span className="text-[11px] font-mono text-warm font-semibold block mt-0.5">
              Gas temperature: {(hoveredComponent.tempK - 273.15).toFixed(0)} °C
            </span>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handleCaptureScreenshot}
        className="absolute bottom-3 right-3 z-10 min-h-[44px] bg-panel/90 hover:bg-raised-hover text-fg-soft hover:text-fg border border-line-strong rounded-lg px-3 py-1.5 shadow-lg backdrop-blur flex items-center gap-1.5 text-xs font-sans"
        title="Save the current 3D view as a PNG image"
        aria-label="Save image"
      >
        <Camera className="w-4 h-4 text-accent" aria-hidden="true" />
        <span className="hidden md:inline">Save image</span>
      </button>

      <div
        role="group"
        aria-label="Camera angle"
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex max-w-[calc(100%-6.5rem)] md:max-w-[calc(100%-15rem)] overflow-x-auto no-scrollbar rounded-full border border-line-strong bg-panel/80 backdrop-blur p-0.5 shadow-lg font-sans"
      >
        {CAMERA_PRESETS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => goToPreset(c.id)}
            aria-pressed={activePreset === c.id}
            title={`Camera: ${c.label}`}
            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              activePreset === c.id ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
            }`}
          >
            <span className="md:hidden">{c.short}</span>
            <span className="hidden md:inline">{c.label}</span>
          </button>
        ))}
      </div>

      <div className="hidden lg:block absolute bottom-3 left-3 z-10 pointer-events-none text-[11px] text-fg-soft font-sans max-w-[45%] bg-panel/75 rounded-md px-2 py-1">
        Drag to rotate · pinch or scroll to zoom
      </div>
    </div>
  );
});
