import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createEngineMaterials, EngineMaterialPalette, applyCylinderMaterial, applyHeatMap } from './materials';
import { V8Assembly } from './V8Assembly';
import { FlowVisualizer } from './FlowVisualizer';
import { CylinderTelemetry, ViewMode } from '../engine/types';
import { ENGINE_COMPONENTS } from '../engine/componentSpecs';
import { EngineParams, CylinderMaterialId } from '../engine/engineParams';
import { getWallThermalState, WALL_MODEL } from '../engine/thermodynamics';
import { Camera } from 'lucide-react';

interface EngineCanvasProps {
  telemetryList: CylinderTelemetry[];
  crankAngle: number;
  viewMode: ViewMode;
  explodedProgress: number;
  engineParams: EngineParams;
}

/** 3D view of the V8: scene, camera, lights, the engine itself, combustion effects and the heat map. */
export const EngineCanvas: React.FC<EngineCanvasProps> = ({
  telemetryList,
  crankAngle,
  viewMode,
  explodedProgress,
  engineParams,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const assemblyRef = useRef<V8Assembly | null>(null);
  const visualizerRef = useRef<FlowVisualizer | null>(null);
  const materialsRef = useRef<EngineMaterialPalette | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2());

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
    scene.background = new THREE.Color(0x06080d);
    scene.fog = new THREE.FogExp2(0x06080d, 0.016);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(13, 10, 16);
    cameraRef.current = camera;

    // Renderer with Soft Shadows and High Dynamic Range Exposure
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    const initW = Math.max(10, container.clientWidth || window.innerWidth);
    const initH = Math.max(10, container.clientHeight || window.innerHeight);
    renderer.setSize(initW, initH, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = 'w-full h-full block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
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
    controls.maxDistance = 45;
    controls.target.set(0, 3, 0);
    controls.maxPolarAngle = Math.PI * 0.95;

    // Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    // Warm Key Light (Casts soft shadows)
    const keyLight = new THREE.DirectionalLight(0xfffaed, 2.0);
    keyLight.position.set(14, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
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

    // Reflective Metallic Ground Grid & Shadow Receiver
    const floorGeo = new THREE.PlaneGeometry(60, 60);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.35 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(36, 36, 0x334155, 0x0f172a);
    grid.position.y = -4.49;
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

    // Render loop
    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();

      if (pendingResize) {
        lastW = targetW;
        lastH = targetH;
        camera.aspect = targetW / targetH;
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
        const wall = getWallThermalState(p.engineParams);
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
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('mousemove', handlePointerMove);
      renderer.dispose();
      pmremGenerator.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={containerRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing overflow-hidden" />

      {/* Hover badge: what is this part? */}
      {hoveredComponent && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-slate-900/90 border border-sky-500/50 rounded-lg p-2.5 shadow-xl max-w-xs text-xs font-sans">
          <span className="font-mono text-[9px] text-sky-400 uppercase tracking-wider block">{hoveredComponent.category}</span>
          <span className="font-bold text-white block mt-0.5">{hoveredComponent.name}</span>
          <span className="text-[10px] text-slate-400 block mt-0.5">{hoveredComponent.material}</span>
          {hoveredComponent.tempK !== undefined && (
            <span className="text-[10px] font-mono text-amber-400 font-semibold block mt-0.5">
              Gas temperature: {(hoveredComponent.tempK - 273.15).toFixed(0)} °C
            </span>
          )}
        </div>
      )}

      <button
        onClick={handleCaptureScreenshot}
        className="absolute bottom-3 right-3 z-10 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg px-2.5 py-1.5 shadow-lg flex items-center gap-1.5 text-xs font-sans"
        title="Save the current 3D view as a PNG image"
      >
        <Camera className="w-4 h-4 text-sky-400" />
        Save image
      </button>

      <div className="absolute bottom-3 left-3 z-10 pointer-events-none text-[10px] text-slate-500 font-sans">
        Drag to rotate · scroll to zoom
      </div>
    </div>
  );
};
