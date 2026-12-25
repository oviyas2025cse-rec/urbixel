import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DrainageEdge, DrainageNode, NodeRiskAssessment } from '../types/urbixel';
import { buildDependencyGraph, traceNodeDependencies } from '../engine/dependencyEngine';
import {
  CANAL_START_X,
  TERRAIN_EXTENT,
  computeCityBounds,
  generateCityBlocks,
  generateCityTrees,
  getBeaconHeight,
  getConduitRadius,
  getRiskHexColor,
  groundHeightAt,
  projectNodeToWorld,
  type WorldPoint,
} from '../three/cityLayout';
import {
  createFacadeTexture,
  createRadialGlowTexture,
  createTerrainGridTexture,
} from '../three/proceduralTextures';

export type TwinCameraPreset = 'overview' | 'corridor' | 'underpass' | 'outfall';

export interface TwinLayersState {
  buildings: boolean;
  conduits: boolean;
  flowPulses: boolean;
  terrain: boolean;
}

export interface CityDigitalTwin3DProps {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  rainfallIntensityMmHr: number;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  highlightedModifiedIds?: string[];
  highlightedRelievedIds?: string[];
  cameraPreset?: TwinCameraPreset;
  layers?: TwinLayersState;
  autoOrbit?: boolean;
  compact?: boolean;
  className?: string;
}

const DEFAULT_LAYERS: TwinLayersState = {
  buildings: true,
  conduits: true,
  flowPulses: true,
  terrain: true,
};

const CAMERA_PRESETS: Record<
  TwinCameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [-38, 30, 44], target: [0, 1.8, -1] },
  corridor: { pos: [-26, 15, 22], target: [-6, 1.6, -3] },
  underpass: { pos: [14, 13, 18], target: [-1, 1.8, 1] },
  outfall: { pos: [39, 17, 25], target: [18, 0.8, 8] },
};

// Module-scoped scratch helpers to keep the render loop allocation-free
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      supported: true,
      isSoftwareGl: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
    };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

/**
 * Interactive 2D SVG Digital Twin fallback rendered automatically if WebGL
 * is unavailable or context is lost, ensuring full functionality on all devices.
 */
function DigitalTwinSvgFallback({
  locations,
  edges,
  risks,
  selectedNodeId,
  onSelectNode,
  highlightedModifiedIds = [],
  highlightedRelievedIds = [],
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  highlightedModifiedIds?: string[];
  highlightedRelievedIds?: string[];
}) {
  const bounds = useMemo(() => computeCityBounds(locations), [locations]);
  const projected = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const loc of locations) {
      const p = projectNodeToWorld(loc, bounds);
      map.set(loc.id, { x: 400 + p.x * 11, y: 260 + p.z * 9 });
    }
    return map;
  }, [locations, bounds]);

  const modifiedSet = new Set(highlightedModifiedIds);
  const relievedSet = new Set(highlightedRelievedIds);

  return (
    <div
      className="relative h-full w-full flex flex-col items-center justify-center bg-[#04130E] p-4"
      data-testid="digital-twin-fallback"
    >
      <svg viewBox="0 0 800 520" className="w-full h-full max-h-[560px]" role="img" aria-label="URBIXEL topological city twin">
        <defs>
          <pattern id="twin-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(0,199,129,0.12)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="800" height="520" fill="url(#twin-grid)" />
        <rect x="690" y="0" width="110" height="520" fill="rgba(0, 140, 110, 0.14)" />
        {edges.map((e) => {
          const a = projected.get(e.fromNodeId);
          const b = projected.get(e.toNodeId);
          if (!a || !b) return null;
          const active =
            modifiedSet.has(e.fromNodeId) ||
            relievedSet.has(e.toNodeId) ||
            e.fromNodeId === selectedNodeId ||
            e.toNodeId === selectedNodeId;
          return (
            <line
              key={e.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={active ? '#B7FF4A' : 'rgba(0,199,129,0.42)'}
              strokeWidth={active ? 3 : 1.8}
              className={active ? 'urbixel-flow-line' : undefined}
            />
          );
        })}
        {locations.map((loc) => {
          const pt = projected.get(loc.id);
          if (!pt) return null;
          const r = risks[loc.id];
          const color = modifiedSet.has(loc.id)
            ? '#B7FF4A'
            : relievedSet.has(loc.id)
              ? '#00C781'
              : r
                ? getRiskHexColor(r.level)
                : '#00C781';
          const isSel = loc.id === selectedNodeId;
          return (
            <g
              key={loc.id}
              transform={`translate(${pt.x}, ${pt.y})`}
              onClick={() => onSelectNode?.(loc.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Select node ${loc.code} ${loc.name}`}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  onSelectNode?.(loc.id);
                }
              }}
            >
              <circle r={isSel ? 18 : 11} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={isSel ? 2.4 : 1.2} />
              <circle r={5} fill={color} />
              <text y={-16} textAnchor="middle" fill="#EAF7EF" fontSize="11" fontFamily="IBM Plex Mono, monospace">
                {loc.code}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function CityDigitalTwin3D({
  locations,
  edges,
  risks,
  rainfallIntensityMmHr,
  selectedNodeId = null,
  onSelectNode,
  highlightedModifiedIds = [],
  highlightedRelievedIds = [],
  cameraPreset = 'overview',
  layers = DEFAULT_LAYERS,
  autoOrbit = false,
  compact = false,
  className = '',
}: CityDigitalTwin3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Store latest dynamic props in refs so the Three.js scene mounts once and never tears down
  const propsRef = useRef({
    locations,
    edges,
    risks,
    rainfallIntensityMmHr,
    selectedNodeId,
    onSelectNode,
    highlightedModifiedIds,
    highlightedRelievedIds,
    cameraPreset,
    layers,
    autoOrbit,
  });

  propsRef.current = {
    locations,
    edges,
    risks,
    rainfallIntensityMmHr,
    selectedNodeId,
    onSelectNode,
    highlightedModifiedIds,
    highlightedRelievedIds,
    cameraPreset,
    layers,
    autoOrbit,
  };

  // Exposed imperative updater hooks created by mount effect
  const sceneSyncRef = useRef<{
    syncVisuals: () => void;
    flyToPreset: (preset: TwinCameraPreset) => void;
    flyToNode: (nodeId: string) => void;
  } | null>(null);

  // Trigger visual updates whenever data/risks/selection/layers change
  useEffect(() => {
    sceneSyncRef.current?.syncVisuals();
  }, [
    locations,
    edges,
    risks,
    rainfallIntensityMmHr,
    selectedNodeId,
    highlightedModifiedIds,
    highlightedRelievedIds,
    layers,
  ]);

  useEffect(() => {
    sceneSyncRef.current?.flyToPreset(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const { supported, isSoftwareGl } = detectSoftwareGl();
    if (!supported) {
      setWebglFailed(true);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'digital-twin-canvas');
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D Emerald Future City Digital Twin');
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04130E');
    scene.fog = new THREE.FogExp2('#04130E', compact ? 0.0125 : 0.0102);

    // Studio environment map for crisp metallic and glass reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 320);
    const initPreset = CAMERA_PRESETS[propsRef.current.cameraPreset] ?? CAMERA_PRESETS.overview;
    camera.position.set(...initPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 12;
    controls.maxDistance = 88;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minPolarAngle = 0.2;
    controls.autoRotate = !isSoftwareGl && !prefersReduced && propsRef.current.autoOrbit;
    controls.autoRotateSpeed = 0.35;
    controls.update();

    // Balanced warm/cool lighting rig (1 shadow-casting key light)
    const hemiLight = new THREE.HemisphereLight('#75E6B1', '#061B14', 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ECFFDF', 1.9);
    keyLight.position.set(-34, 48, 32);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 10;
      keyLight.shadow.camera.far = 140;
      keyLight.shadow.camera.left = -46;
      keyLight.shadow.camera.right = 46;
      keyLight.shadow.camera.top = 40;
      keyLight.shadow.camera.bottom = -40;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#00C781', 1.15);
    rimLight.position.set(42, 24, -36);
    scene.add(rimLight);

    const limeFill = new THREE.PointLight('#B7FF4A', 18, 70, 1.8);
    limeFill.position.set(-14, 12, 10);
    scene.add(limeFill);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const disposables: Array<{ dispose: () => void }> = [envTex];

    // Procedural Textures
    const terrainTex = createTerrainGridTexture(maxAniso);
    const facadeEmerald = createFacadeTexture(maxAniso, 'emerald');
    const facadeMint = createFacadeTexture(maxAniso, 'mint');
    const facadeLime = createFacadeTexture(maxAniso, 'lime');
    const contactShadowTex = createRadialGlowTexture('rgba(0,0,0,0.68)', 'rgba(0,0,0,0)');
    const beaconGlowTex = createRadialGlowTexture('rgba(0,199,129,0.9)', 'rgba(0,199,129,0)');
    disposables.push(
      terrainTex,
      facadeEmerald,
      facadeMint,
      facadeLime,
      contactShadowTex,
      beaconGlowTex,
    );

    // ------------------------------------------------------------------
    // 1. Continuous Coastal Basin Terrain & Canal
    // ------------------------------------------------------------------
    const terrainGroup = new THREE.Group();
    const terrainGeo = new THREE.PlaneGeometry(TERRAIN_EXTENT, TERRAIN_EXTENT, 64, 64);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, groundHeightAt(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: terrainTex,
      roughness: 0.88,
      metalness: 0.14,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = !isSoftwareGl;
    terrainGroup.add(terrainMesh);
    disposables.push(terrainGeo, terrainMat);

    // East coastal canal water surface
    const canalGeo = new THREE.PlaneGeometry(80, TERRAIN_EXTENT);
    canalGeo.rotateX(-Math.PI / 2);
    const canalMat = new THREE.MeshPhysicalMaterial({
      color: '#063B30',
      emissive: '#00C781',
      emissiveIntensity: 0.16,
      roughness: 0.16,
      metalness: 0.65,
      transparent: true,
      opacity: 0.86,
      clearcoat: 0.8,
    });
    const canalMesh = new THREE.Mesh(canalGeo, canalMat);
    canalMesh.position.set(CANAL_START_X + 38, -0.35, 0);
    terrainGroup.add(canalMesh);
    disposables.push(canalGeo, canalMat);

    // Glowing canal seawall bank line
    const seawallGeo = new THREE.BoxGeometry(0.45, 1.35, TERRAIN_EXTENT * 0.72);
    const seawallMat = new THREE.MeshStandardMaterial({
      color: '#11382B',
      emissive: '#00C781',
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.5,
    });
    const seawall = new THREE.Mesh(seawallGeo, seawallMat);
    seawall.position.set(CANAL_START_X - 1.2, 0.2, 0);
    terrainGroup.add(seawall);
    disposables.push(seawallGeo, seawallMat);

    // Major urban road avenues following terrain elevation slightly offset
    const roadMat = new THREE.MeshStandardMaterial({
      color: '#0A2119',
      roughness: 0.78,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      color: '#00C781',
      emissive: '#00C781',
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.3,
    });
    disposables.push(roadMat, curbMat);

    const buildRoadStrip = (x1: number, z1: number, x2: number, z2: number, w = 1.45) => {
      const segs = 12;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const rx = THREE.MathUtils.lerp(x1, x2, t);
        const rz = THREE.MathUtils.lerp(z1, z2, t);
        pts.push(new THREE.Vector3(rx, groundHeightAt(rx, rz) + 0.08, rz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const rGeo = new THREE.TubeGeometry(curve, 18, w * 0.42, 4, false);
      rGeo.scale(1, 0.12, 1);
      // Offset Y back after scaling
      const rPos = rGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const px = rPos.getX(i);
        const pz = rPos.getZ(i);
        rPos.setY(i, groundHeightAt(px, pz) + 0.09);
      }
      rGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(rGeo, roadMat);
      mesh.receiveShadow = !isSoftwareGl;
      terrainGroup.add(mesh);
      disposables.push(rGeo);
    };

    [-16.2, -3.7, 9.2].forEach((rz) => buildRoadStrip(-34, rz, CANAL_START_X - 1.5, rz, 1.4));
    [-22.8, -9.8, 3.2, 16.2].forEach((rx) => buildRoadStrip(rx, -26, rx, 24, 1.35));

    // Glowing east-west spine corridor line
    const spinePts: THREE.Vector3[] = [];
    for (let x = -30; x <= CANAL_START_X - 1; x += 4) {
      spinePts.push(new THREE.Vector3(x, groundHeightAt(x, 0.8) + 0.14, 0.8));
    }
    const spineGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePts), 32, 0.07, 6, false);
    terrainGroup.add(new THREE.Mesh(spineGeo, curbMat));
    disposables.push(spineGeo);

    scene.add(terrainGroup);

    // ------------------------------------------------------------------
    // 2. Eco-City Architecture & Biophilic Groves
    // ------------------------------------------------------------------
    const bounds = computeCityBounds(propsRef.current.locations);
    const initialNodePoints = new Map<string, WorldPoint>();
    for (const loc of propsRef.current.locations) {
      initialNodePoints.set(loc.id, projectNodeToWorld(loc, bounds));
    }
    const nodePosArray = Array.from(initialNodePoints.values());

    const buildingsGroup = new THREE.Group();
    const blockSpecs = generateCityBlocks(nodePosArray);

    const facadeMats = [
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: facadeEmerald,
        roughness: 0.28,
        metalness: 0.65,
      }),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: facadeMint,
        roughness: 0.24,
        metalness: 0.72,
      }),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: facadeLime,
        roughness: 0.3,
        metalness: 0.6,
      }),
    ];
    const podiumMat = new THREE.MeshStandardMaterial({
      color: '#0E2920',
      roughness: 0.68,
      metalness: 0.25,
    });
    const skyGardenMat = new THREE.MeshStandardMaterial({
      color: '#00A96E',
      emissive: '#00C781',
      emissiveIntensity: 0.26,
      roughness: 0.78,
      metalness: 0.05,
    });
    const roofRimMat = new THREE.MeshStandardMaterial({
      color: '#75E6B1',
      emissive: '#B7FF4A',
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.7,
    });
    disposables.push(...facadeMats, podiumMat, skyGardenMat, roofRimMat);

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    disposables.push(unitBox);

    blockSpecs.forEach((b, i) => {
      const gY = groundHeightAt(b.x, b.z);
      const bGroup = new THREE.Group();
      bGroup.position.set(b.x, gY, b.z);
      bGroup.rotation.y = b.rotationY;

      // Grounded podium base
      const podH = Math.min(0.95, b.height * 0.24);
      const podium = new THREE.Mesh(unitBox, podiumMat);
      podium.scale.set(b.width * 1.12, podH + 0.5, b.depth * 1.12);
      podium.position.y = (podH - 0.5) / 2;
      podium.castShadow = !isSoftwareGl;
      podium.receiveShadow = !isSoftwareGl;
      bGroup.add(podium);

      // Main glazed tower shaft
      const shaftMat = facadeMats[b.tier === 'tower' ? 2 : i % 2];
      const shaft = new THREE.Mesh(unitBox, shaftMat);
      shaft.scale.set(b.width, b.height, b.depth);
      shaft.position.y = podH + b.height / 2;
      shaft.castShadow = !isSoftwareGl;
      shaft.receiveShadow = !isSoftwareGl;
      bGroup.add(shaft);

      // Stepped upper crown for high-rises & civic buildings
      if (b.tier === 'tower' || b.tier === 'civic') {
        const crownH = b.height * 0.26;
        const crown = new THREE.Mesh(unitBox, facadeMats[1]);
        crown.scale.set(b.width * 0.72, crownH, b.depth * 0.72);
        crown.position.y = podH + b.height + crownH / 2;
        bGroup.add(crown);

        const capTrim = new THREE.Mesh(unitBox, roofRimMat);
        capTrim.scale.set(b.width * 0.76, 0.14, b.depth * 0.76);
        capTrim.position.y = podH + b.height + crownH + 0.07;
        bGroup.add(capTrim);
      }

      // Biophilic rooftop sky garden terrace
      if (b.hasSkyGarden) {
        const garden = new THREE.Mesh(unitBox, skyGardenMat);
        const topY = b.tier === 'tower' || b.tier === 'civic' ? podH + b.height + 0.08 : podH + b.height + 0.1;
        garden.scale.set(b.width * 0.92, 0.18, b.depth * 0.92);
        garden.position.y = topY;
        bGroup.add(garden);
      }

      buildingsGroup.add(bGroup);
    });

    // Instanced Biophilic Trees (trunks + canopy cones with tint variation)
    const treeSpecs = generateCityTrees(nodePosArray);
    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.17, 0.9, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#1A3429', roughness: 0.9, metalness: 0.05 });
    const canopyGeo = new THREE.ConeGeometry(0.75, 1.9, 7);
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0.08 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpecs.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeSpecs.length);
    disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);

    const cLow = new THREE.Color('#0B5F44');
    const cHigh = new THREE.Color('#34D399');
    treeSpecs.forEach((t, idx) => {
      const gy = groundHeightAt(t.x, t.z);
      _scale.set(t.scale, t.scale, t.scale);
      _quat.identity();
      _vec3.set(t.x, gy + 0.42 * t.scale, t.z);
      _mat4.compose(_vec3, _quat, _scale);
      trunkInst.setMatrixAt(idx, _mat4);

      _vec3.set(t.x, gy + 1.55 * t.scale, t.z);
      _mat4.compose(_vec3, _quat, _scale);
      canopyInst.setMatrixAt(idx, _mat4);
      _color.copy(cLow).lerp(cHigh, t.tintMix * 0.72);
      canopyInst.setColorAt(idx, _color);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    buildingsGroup.add(trunkInst, canopyInst);

    scene.add(buildingsGroup);

    // ------------------------------------------------------------------
    // 3. Data-Driven Drainage Nodes (Multi-part Beacons) & Conduits
    // ------------------------------------------------------------------
    const networkGroup = new THREE.Group();
    const pulsesGroup = new THREE.Group();
    scene.add(networkGroup, pulsesGroup);

    interface NodeVisual {
      id: string;
      group: THREE.Group;
      worldPos: WorldPoint;
      spire: THREE.Mesh;
      core: THREE.Mesh;
      ring: THREE.Mesh;
      aura: THREE.Mesh;
      hitbox: THREE.Mesh;
      spireMat: THREE.MeshPhysicalMaterial;
      ringMat: THREE.MeshBasicMaterial;
      auraMat: THREE.MeshBasicMaterial;
      targetHeight: number;
      currentHeight: number;
    }

    interface ConduitVisual {
      edge: DrainageEdge;
      curve: THREE.CatmullRomCurve3;
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      pulses: Array<{ mesh: THREE.Mesh; offset: number; mat: THREE.MeshBasicMaterial }>;
    }

    const nodeVisuals = new Map<string, NodeVisual>();
    const conduitVisuals: ConduitVisual[] = [];
    const hitboxes: THREE.Object3D[] = [];

    const collarGeo = new THREE.CylinderGeometry(1.15, 1.42, 0.45, 8);
    const housingGeo = new THREE.CylinderGeometry(0.68, 0.92, 0.65, 8);
    const coreGeo = new THREE.CylinderGeometry(0.32, 0.46, 1, 12);
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.4, 1, 12);
    const ringGeo = new THREE.TorusGeometry(1.38, 0.08, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    const auraGeo = new THREE.PlaneGeometry(4.4, 4.4);
    auraGeo.rotateX(-Math.PI / 2);
    const contactGeo = new THREE.CircleGeometry(1.85, 24);
    contactGeo.rotateX(-Math.PI / 2);
    const hitboxGeo = new THREE.CylinderGeometry(1.8, 1.8, 9, 8);
    const pulseSphereGeo = new THREE.SphereGeometry(0.32, 10, 10);

    const collarMat = new THREE.MeshStandardMaterial({
      color: '#173A2E',
      roughness: 0.72,
      metalness: 0.25,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: '#0D271E',
      roughness: 0.36,
      metalness: 0.72,
    });
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });

    disposables.push(
      collarGeo,
      housingGeo,
      coreGeo,
      spireGeo,
      ringGeo,
      auraGeo,
      contactGeo,
      hitboxGeo,
      pulseSphereGeo,
      collarMat,
      housingMat,
      contactMat,
      hitboxMat,
    );

    const rebuildNetworkGeometry = () => {
      // Clear previous node/conduit visuals cleanly
      for (const nv of nodeVisuals.values()) {
        networkGroup.remove(nv.group);
        nv.spireMat.dispose();
        nv.ringMat.dispose();
        nv.auraMat.dispose();
      }
      nodeVisuals.clear();
      hitboxes.length = 0;

      for (const cv of conduitVisuals) {
        networkGroup.remove(cv.mesh);
        cv.mesh.geometry.dispose();
        cv.mat.dispose();
        for (const p of cv.pulses) {
          pulsesGroup.remove(p.mesh);
          p.mat.dispose();
        }
      }
      conduitVisuals.length = 0;

      const curLocs = propsRef.current.locations;
      const curEdges = propsRef.current.edges;
      const curBounds = computeCityBounds(curLocs);

      const posMap = new Map<string, WorldPoint>();
      for (const loc of curLocs) {
        const wp = projectNodeToWorld(loc, curBounds);
        posMap.set(loc.id, wp);

        const group = new THREE.Group();
        group.position.set(wp.x, wp.y, wp.z);

        const shadow = new THREE.Mesh(contactGeo, contactMat);
        shadow.position.y = 0.06;
        group.add(shadow);

        const collar = new THREE.Mesh(collarGeo, collarMat);
        collar.position.y = 0.22;
        collar.castShadow = !isSoftwareGl;
        group.add(collar);

        const housing = new THREE.Mesh(housingGeo, housingMat);
        housing.position.y = 0.62;
        group.add(housing);

        const spireMat = new THREE.MeshPhysicalMaterial({
          color: '#00C781',
          emissive: '#00C781',
          emissiveIntensity: 0.72,
          roughness: 0.16,
          metalness: 0.2,
          transparent: true,
          opacity: 0.88,
          clearcoat: 1.0,
        });
        const core = new THREE.Mesh(coreGeo, spireMat);
        core.position.y = 1.6;
        group.add(core);

        const spire = new THREE.Mesh(spireGeo, spireMat);
        spire.position.y = 2.8;
        group.add(spire);

        const ringMat = new THREE.MeshBasicMaterial({
          color: '#75E6B1',
          transparent: true,
          opacity: 0.75,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.95;
        group.add(ring);

        const auraMat = new THREE.MeshBasicMaterial({
          map: beaconGlowTex,
          color: '#00C781',
          transparent: true,
          depthWrite: false,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
        });
        const aura = new THREE.Mesh(auraGeo, auraMat);
        aura.position.y = 0.16;
        group.add(aura);

        const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
        hitbox.position.y = 3.5;
        hitbox.userData = { nodeId: loc.id };
        group.add(hitbox);
        hitboxes.push(hitbox);

        networkGroup.add(group);
        nodeVisuals.set(loc.id, {
          id: loc.id,
          group,
          worldPos: wp,
          spire,
          core,
          ring,
          aura,
          hitbox,
          spireMat,
          ringMat,
          auraMat,
          targetHeight: 3.5,
          currentHeight: 3.5,
        });
      }

      for (const edge of curEdges) {
        const a = posMap.get(edge.fromNodeId);
        const b = posMap.get(edge.toNodeId);
        if (!a || !b) continue;

        const midX = (a.x + b.x) / 2;
        const midZ = (a.z + b.z) / 2;
        const midY = Math.max(a.y, b.y, groundHeightAt(midX, midZ)) + 0.55;

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(a.x, a.y + 0.42, a.z),
          new THREE.Vector3(midX, midY, midZ),
          new THREE.Vector3(b.x, b.y + 0.42, b.z),
        ]);

        const radius = getConduitRadius(edge.pipeDiameterMm);
        const tubeGeo = new THREE.TubeGeometry(curve, 20, radius, 8, false);
        const mat = new THREE.MeshStandardMaterial({
          color: '#0A4B38',
          emissive: '#00C781',
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.6,
          transparent: true,
          opacity: 0.85,
        });
        const mesh = new THREE.Mesh(tubeGeo, mat);
        networkGroup.add(mesh);

        const pulses: ConduitVisual['pulses'] = [];
        for (let p = 0; p < 2; p++) {
          const pMat = new THREE.MeshBasicMaterial({
            color: '#B7FF4A',
            transparent: true,
            opacity: 0.92,
          });
          const pMesh = new THREE.Mesh(pulseSphereGeo, pMat);
          pMesh.scale.setScalar(0.75 + radius * 1.4);
          pulsesGroup.add(pMesh);
          pulses.push({ mesh: pMesh, offset: p * 0.5, mat: pMat });
        }

        conduitVisuals.push({ edge, curve, mesh, mat, pulses });
      }
    };

    // ------------------------------------------------------------------
    // 4. Atmospheric Biophilic Particles & Conditional Storm Rain
    // ------------------------------------------------------------------
    const particleCount = 120;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 90;
      pPositions[i * 3 + 1] = 2 + Math.random() * 24;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 76;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#75E6B1',
      size: 0.36,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);
    disposables.push(pGeo, pMat);

    // Subtle rain streak system (scales opacity with rainfall scenario intensity)
    const rainCount = 160;
    const rainPos = new Float32Array(rainCount * 6);
    const rainBase: Array<{ x: number; y: number; z: number; speed: number }> = [];
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 86;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 68;
      rainBase.push({ x: rx, y: ry, z: rz, speed: 18 + Math.random() * 14 });
      rainPos[i * 6] = rx;
      rainPos[i * 6 + 1] = ry;
      rainPos[i * 6 + 2] = rz;
      rainPos[i * 6 + 3] = rx;
      rainPos[i * 6 + 4] = ry - 2.1;
      rainPos[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: '#75E6B1',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    scene.add(rainLines);
    disposables.push(rainGeo, rainMat);

    // ------------------------------------------------------------------
    // 5. Synchronization & Smooth Camera Transitions
    // ------------------------------------------------------------------
    let camTransition: {
      pos: THREE.Vector3;
      target: THREE.Vector3;
    } | null = null;

    controls.addEventListener('start', () => {
      camTransition = null;
      controls.autoRotate = false;
    });

    const syncVisuals = () => {
      const {
        locations: curLocs,
        edges: curEdges,
        risks: curRisks,
        rainfallIntensityMmHr: rain,
        selectedNodeId: selId,
        highlightedModifiedIds: modIds = [],
        highlightedRelievedIds: relIds = [],
        layers: curLayers = DEFAULT_LAYERS,
      } = propsRef.current;

      if (nodeVisuals.size !== curLocs.length || conduitVisuals.length !== curEdges.length) {
        rebuildNetworkGeometry();
      }

      buildingsGroup.visible = curLayers.buildings;
      terrainGroup.visible = curLayers.terrain;
      pulsesGroup.visible = curLayers.conduits && curLayers.flowPulses;

      const graph = buildDependencyGraph(curLocs, curEdges);
      const traversal = selId ? traceNodeDependencies(selId, graph) : null;
      const downSet = new Set(traversal?.downstreamIds ?? []);
      const upSet = new Set(traversal?.upstreamIds ?? []);
      const modSet = new Set(modIds);
      const relSet = new Set(relIds);

      for (const loc of curLocs) {
        const nv = nodeVisuals.get(loc.id);
        if (!nv) continue;
        const r = curRisks[loc.id];
        const score = r?.totalScore ?? 25;
        const isSel = loc.id === selId;
        const isMod = modSet.has(loc.id);
        const isRel = relSet.has(loc.id);

        const hex = isMod
          ? '#B7FF4A'
          : isRel
            ? '#00C781'
            : r
              ? getRiskHexColor(r.level)
              : '#00C781';

        nv.spireMat.color.set(hex);
        nv.spireMat.emissive.set(hex);
        nv.spireMat.emissiveIntensity = isSel || isMod ? 1.35 : isRel ? 1.0 : 0.72;
        nv.ringMat.color.set(isSel || isMod ? '#B7FF4A' : hex);
        nv.ringMat.opacity = isSel || isMod || isRel ? 0.96 : r?.level === 'Critical' ? 0.9 : 0.55;
        nv.auraMat.color.set(hex);
        nv.auraMat.opacity = isSel || isMod ? 0.9 : r?.level === 'Critical' || r?.level === 'High' ? 0.65 : 0.35;

        nv.targetHeight = getBeaconHeight(score) + (isSel ? 1.4 : isMod ? 0.9 : 0);
        if (isSoftwareGl || prefersReduced) {
          nv.currentHeight = nv.targetHeight;
          nv.core.scale.y = nv.currentHeight * 0.55;
          nv.core.position.y = 0.85 + nv.core.scale.y * 0.5;
          nv.spire.scale.y = nv.currentHeight;
          nv.spire.position.y = 0.85 + nv.currentHeight * 0.5;
          nv.ring.scale.setScalar(isSel || isMod ? 1.32 : 1.0);
          nv.ring.position.y = 0.9 + nv.currentHeight * 0.32;
        }
      }

      for (const cv of conduitVisuals) {
        cv.mesh.visible = curLayers.conduits;
        const fromId = cv.edge.fromNodeId;
        const toId = cv.edge.toNodeId;

        const isDownPath =
          Boolean(selId) &&
          (fromId === selId || downSet.has(fromId)) &&
          downSet.has(toId);
        const isUpPath =
          Boolean(selId) &&
          (toId === selId || upSet.has(toId)) &&
          upSet.has(fromId);
        const isSimPath =
          modSet.has(fromId) || relSet.has(toId) || modSet.has(toId);

        if (isSimPath) {
          cv.mat.color.set('#0E7C52');
          cv.mat.emissive.set('#B7FF4A');
          cv.mat.emissiveIntensity = 1.25;
          cv.mat.opacity = 1;
        } else if (isDownPath) {
          cv.mat.color.set('#0C6E4B');
          cv.mat.emissive.set('#00C781');
          cv.mat.emissiveIntensity = 1.3;
          cv.mat.opacity = 1;
        } else if (isUpPath) {
          cv.mat.color.set('#784C0C');
          cv.mat.emissive.set('#FBBF24');
          cv.mat.emissiveIntensity = 1.1;
          cv.mat.opacity = 0.98;
        } else {
          cv.mat.color.set('#0A4B38');
          cv.mat.emissive.set('#00C781');
          cv.mat.emissiveIntensity = selId ? 0.25 : 0.62;
          cv.mat.opacity = selId ? 0.42 : 0.85;
        }

        for (const p of cv.pulses) {
          p.mat.color.set(isUpPath ? '#FBBF24' : isSimPath || isDownPath ? '#B7FF4A' : '#75E6B1');
          p.mat.opacity = selId && !isDownPath && !isUpPath && !isSimPath ? 0.25 : 0.95;
        }
      }

      // Scale rain visibility cleanly with scenario intensity
      rainMat.opacity = rain > 5 ? Math.min(0.32, (rain / 85) * 0.34) : 0;
      rainLines.visible = rain > 5 && !prefersReduced;
      requestFrame();
    };

    const flyToPreset = (preset: TwinCameraPreset) => {
      const target = CAMERA_PRESETS[preset] ?? CAMERA_PRESETS.overview;
      if (isSoftwareGl || prefersReduced) {
        camera.position.set(...target.pos);
        controls.target.set(...target.target);
        controls.update();
        requestFrame();
        return;
      }
      camTransition = {
        pos: new THREE.Vector3(...target.pos),
        target: new THREE.Vector3(...target.target),
      };
    };

    const flyToNode = (nodeId: string) => {
      const nv = nodeVisuals.get(nodeId);
      if (!nv) return;
      const desiredTarget = new THREE.Vector3(nv.worldPos.x, nv.worldPos.y + 1.8, nv.worldPos.z);
      const desiredPos = new THREE.Vector3(nv.worldPos.x - 15, nv.worldPos.y + 12, nv.worldPos.z + 18);
      if (isSoftwareGl || prefersReduced) {
        controls.target.copy(desiredTarget);
        camera.position.copy(desiredPos);
        controls.update();
        requestFrame();
        return;
      }
      camTransition = { pos: desiredPos, target: desiredTarget };
    };

    sceneSyncRef.current = { syncVisuals, flyToPreset, flyToNode };

    // ------------------------------------------------------------------
    // 6. Raycasting Click & Hover Selection
    // ------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownAt = { x: 0, y: 0 };

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownAt = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownAt.x;
      const dy = e.clientY - pointerDownAt.y;
      if (dx * dx + dy * dy > 36) return; // ignore drag orbit
      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitboxes, false);
      if (hits.length > 0) {
        const nodeId = hits[0].object.userData.nodeId as string | undefined;
        if (nodeId) {
          propsRef.current.onSelectNode?.(nodeId);
          flyToNode(nodeId);
        }
      }
    };

    let lastHoverCheck = 0;
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 75) return;
      lastHoverCheck = now;
      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitboxes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // ------------------------------------------------------------------
    // 7. WebGL Context Loss Handling & Resize Observer
    // ------------------------------------------------------------------
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => setWebglFailed(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const handleResize = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestFrame();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    // Initial build & warm-up
    rebuildNetworkGeometry();
    syncVisuals();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ------------------------------------------------------------------
    // 8. Frame Pacing Loop (GPU: smooth 60fps | Software GL: afterDraw)
    // ------------------------------------------------------------------
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const updateDynamicScene = (dt: number) => {
      elapsed += dt;
      const rainSpeedFactor = 0.25 + (propsRef.current.rainfallIntensityMmHr / 82) * 0.9;

      // Damped camera transitions
      if (camTransition) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camTransition.pos.x, 4.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camTransition.pos.y, 4.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camTransition.pos.z, 4.2, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camTransition.target.x, 4.2, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camTransition.target.y, 4.2, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camTransition.target.z, 4.2, dt);
        if (camera.position.distanceTo(camTransition.pos) < 0.25) {
          camTransition = null;
        }
      }

      // Beacon heights & gentle crown rotation
      for (const nv of nodeVisuals.values()) {
        nv.currentHeight = THREE.MathUtils.damp(nv.currentHeight, nv.targetHeight, 5.0, dt);
        nv.core.scale.y = nv.currentHeight * 0.55;
        nv.core.position.y = 0.85 + nv.core.scale.y * 0.5;
        nv.spire.scale.y = nv.currentHeight;
        nv.spire.position.y = 0.85 + nv.currentHeight * 0.5;
        const bob = prefersReduced ? 0 : Math.sin(elapsed * 2.2 + nv.worldPos.x * 0.3) * 0.16;
        nv.ring.position.y = 0.9 + nv.currentHeight * 0.32 + bob;
        const isSel = nv.id === propsRef.current.selectedNodeId;
        const targetRingScale = isSel ? 1.35 + (prefersReduced ? 0 : Math.sin(elapsed * 4) * 0.08) : 1.0;
        nv.ring.scale.setScalar(targetRingScale);
      }

      // Flow pulses gliding along drainage conduit splines
      if (propsRef.current.layers?.conduits !== false && propsRef.current.layers?.flowPulses !== false) {
        for (const cv of conduitVisuals) {
          for (const p of cv.pulses) {
            const t = (elapsed * 0.28 * rainSpeedFactor + p.offset) % 1;
            cv.curve.getPointAt(t, _vec3);
            cv.curve.getTangentAt(t, _vec3B);
            p.mesh.position.copy(_vec3);
            p.mesh.quaternion.setFromUnitVectors(_up, _vec3B);
          }
        }
      }

      // Subtle rising emerald atmospheric particles
      if (!prefersReduced) {
        const pa = pGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < particleCount; i++) {
          let py = pa.getY(i) + dt * 0.45;
          if (py > 26) py = 2;
          pa.setY(i, py);
        }
        pa.needsUpdate = true;

        // Rain streaks if storm scenario active
        if (rainLines.visible) {
          const ra = rainGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < rainCount; i++) {
            const base = rainBase[i];
            base.y -= base.speed * dt;
            if (base.y < 0) base.y = 32 + Math.random() * 6;
            ra.setXYZ(i * 2, base.x, base.y, base.z);
            ra.setXYZ(i * 2 + 1, base.x + 0.3, base.y - 2.2, base.z + 0.15);
          }
          ra.needsUpdate = true;
        }
      }
    };

    function requestFrame() {
      if (disposed || !isSoftwareGl) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        updateDynamicScene(0.016);
        controls.update();
        renderer.render(scene, camera);
        afterDraw(() => {
          renderBusy = false;
          if (renderDirty) requestFrame();
        });
      });
    }

    if (isSoftwareGl) {
      // On-demand crisp initial render + orbit change hook for software WebGL
      controls.addEventListener('change', requestFrame);
      requestFrame();
    } else {
      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        updateDynamicScene(dt);
        controls.update();
        renderer.render(scene, camera);
        frameId = requestAnimationFrame(tick);
      };
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      sceneSyncRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      for (const nv of nodeVisuals.values()) {
        nv.spireMat.dispose();
        nv.ringMat.dispose();
        nv.auraMat.dispose();
      }
      for (const cv of conduitVisuals) {
        cv.mesh.geometry.dispose();
        cv.mat.dispose();
        for (const p of cv.pulses) p.mat.dispose();
      }
      for (const d of disposables) d.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (webglFailed) {
    return (
      <div className={`relative w-full h-full overflow-hidden ${className}`}>
        <DigitalTwinSvgFallback
          locations={locations}
          edges={edges}
          risks={risks}
          selectedNodeId={selectedNodeId}
          onSelectNode={onSelectNode}
          highlightedModifiedIds={highlightedModifiedIds}
          highlightedRelievedIds={highlightedRelievedIds}
        />
      </div>
    );
  }

  return <div ref={mountRef} className={`relative w-full h-full overflow-hidden ${className}`} />;
}
