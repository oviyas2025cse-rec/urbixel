import type { DrainageNode, RiskLevel } from '../types/urbixel';

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export interface CityBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
  minElev: number;
  maxElev: number;
}

export interface CityBuildingSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  tier: 'low' | 'mid' | 'tower' | 'civic' | 'industrial';
  hasSkyGarden: boolean;
  rotationY: number;
}

export interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  tintMix: number;
}

export const WORLD_SPAN_X = 68;
export const WORLD_SPAN_Z = 52;
export const TERRAIN_EXTENT = 240;
export const CANAL_START_X = 28.5;

export function computeCityBounds(nodes: DrainageNode[]): CityBounds {
  if (nodes.length === 0) {
    return {
      minLat: 13.04,
      maxLat: 13.064,
      minLng: 80.226,
      maxLng: 80.263,
      centerLat: 13.052,
      centerLng: 80.2445,
      minElev: 1.5,
      maxElev: 12.1,
    };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minElev = Infinity;
  let maxElev = -Infinity;

  for (const n of nodes) {
    if (n.lat < minLat) minLat = n.lat;
    if (n.lat > maxLat) maxLat = n.lat;
    if (n.lng < minLng) minLng = n.lng;
    if (n.lng > maxLng) maxLng = n.lng;
    if (n.elevationMeters < minElev) minElev = n.elevationMeters;
    if (n.elevationMeters > maxElev) maxElev = n.elevationMeters;
  }

  return {
    minLat,
    maxLat,
    minLng,
    maxLng,
    centerLat: (minLat + maxLat) / 2,
    centerLng: (minLng + maxLng) / 2,
    minElev,
    maxElev: Math.max(minElev + 0.5, maxElev),
  };
}

/**
 * Projects a real WGS84 lat/lng/elevation coordinate from the basin dataset
 * into right-handed 3D world space (East = +X, South = +Z, Up = +Y).
 */
export function projectNodeToWorld(
  node: Pick<DrainageNode, 'lat' | 'lng' | 'elevationMeters'>,
  bounds: CityBounds,
): WorldPoint {
  const lngSpan = Math.max(0.001, bounds.maxLng - bounds.minLng);
  const latSpan = Math.max(0.001, bounds.maxLat - bounds.minLat);

  const nx = (node.lng - bounds.centerLng) / (lngSpan / 2);
  const nz = (bounds.centerLat - node.lat) / (latSpan / 2);

  const x = nx * (WORLD_SPAN_X * 0.44);
  const z = nz * (WORLD_SPAN_Z * 0.44);
  const y = groundHeightAt(x, z);

  return { x, y, z };
}

/**
 * Smooth continuous coastal-basin terrain elevation field sloping from
 * northwest highlands (+3.6m visual relief) down to the eastern canal (-0.9m).
 */
export function groundHeightAt(x: number, z: number): number {
  const westToEast = Math.max(0, Math.min(1, (x + 36) / 72));
  const northToSouth = Math.max(0, Math.min(1, (z + 30) / 60));

  // Primary gentle basin slope toward coastal canal
  const slope = (1 - westToEast) * 3.1 + (1 - northToSouth) * 1.15;

  // Natural gentle contour ridges around the outer perimeter
  const ridge =
    Math.sin(x * 0.085) * Math.cos(z * 0.095) * 0.42 +
    Math.sin((x + z) * 0.045) * 0.25;

  // Subtle depressed channel running along east canal
  if (x > CANAL_START_X - 4) {
    const t = Math.min(1, (x - (CANAL_START_X - 4)) / 6.5);
    const canalBed = -1.15;
    const smoothT = t * t * (3 - 2 * t);
    return (slope + ridge) * (1 - smoothT) + canalBed * smoothT;
  }

  // Slight natural low bowl near Central Subway core
  const dxSub = x - 0.5;
  const dzSub = z - 0.8;
  const subwayBowl = -0.58 * Math.exp(-(dxSub * dxSub + dzSub * dzSub) / 95);

  return Math.max(0.05, slope + ridge + subwayBowl);
}

export function getRiskHexColor(level: RiskLevel): string {
  switch (level) {
    case 'Critical':
      return '#FB7185';
    case 'High':
      return '#FBBF24';
    case 'Moderate':
      return '#B7FF4A';
    case 'Low':
    default:
      return '#00C781';
  }
}

export function getBeaconHeight(score: number): number {
  const clamped = Math.max(0, Math.min(100, score));
  return 1.8 + (clamped / 100) * 6.8;
}

export function getConduitRadius(pipeDiameterMm: number): number {
  const clamped = Math.max(600, Math.min(3000, pipeDiameterMm));
  return 0.14 + ((clamped - 600) / 2400) * 0.28;
}

/** Deterministic PRNG for reproducible city architecture & trees */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates stylized eco-city blocks arranged on urban avenues while keeping
 * clear sightlines around every drainage node beacon.
 */
export function generateCityBlocks(
  nodePositions: WorldPoint[],
  seed = 202612,
): CityBuildingSpec[] {
  const rng = mulberry32(seed);
  const blocks: CityBuildingSpec[] = [];

  const gridX = [-26, -19.5, -13, -6.5, 0, 6.5, 13, 19.5];
  const gridZ = [-20, -13.5, -7, -0.5, 6, 12.5, 19];

  let idx = 0;
  for (const gx of gridX) {
    for (const gz of gridZ) {
      // Skip east canal edge
      if (gx > 23) continue;

      const countInLot = rng() > 0.45 ? 2 : 1;
      for (let k = 0; k < countInLot; k++) {
        const ox = countInLot === 2 ? (k === 0 ? -1.45 : 1.45) : (rng() - 0.5) * 1.1;
        const oz = (rng() - 0.5) * 2.2;
        const x = gx + ox;
        const z = gz + oz;

        // Leave generous clearance around drainage nodes so beacons pop cleanly
        let tooClose = false;
        for (const np of nodePositions) {
          const dx = x - np.x;
          const dz = z - np.z;
          if (dx * dx + dz * dz < 14.5) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        // Leave Heritage Park west corner greener and open
        if (x < -16 && z < -1) continue;

        // Architectural zoning based on real sub-basin geography
        const isCommercialCore = x > -6 && x < 12 && z > -9 && z < 8;
        const isTechPark = x >= 11 && z > -8 && z < 6;
        const isRailIndustrial = x > 4 && z > 8;

        let tier: CityBuildingSpec['tier'] = 'low';
        let height = 1.6 + rng() * 2.6;
        let width = 1.9 + rng() * 1.4;
        let depth = 1.8 + rng() * 1.4;

        if (isCommercialCore) {
          tier = rng() > 0.45 ? 'tower' : 'mid';
          height = tier === 'tower' ? 5.6 + rng() * 7.8 : 3.4 + rng() * 3.4;
          width = 2.1 + rng() * 1.3;
          depth = 2.1 + rng() * 1.3;
        } else if (isTechPark) {
          tier = 'civic';
          height = 3.2 + rng() * 4.4;
          width = 2.5 + rng() * 1.5;
          depth = 2.0 + rng() * 1.2;
        } else if (isRailIndustrial) {
          tier = 'industrial';
          height = 1.8 + rng() * 2.4;
          width = 2.6 + rng() * 1.6;
          depth = 1.9 + rng() * 1.2;
        } else if (rng() > 0.6) {
          tier = 'mid';
          height = 2.8 + rng() * 2.9;
        }

        blocks.push({
          id: `b-${idx++}`,
          x,
          z,
          width,
          depth,
          height,
          tier,
          hasSkyGarden: tier === 'tower' || tier === 'civic' || rng() > 0.48,
          rotationY: rng() > 0.72 ? Math.PI / 2 : 0,
        });
      }
    }
  }

  return blocks;
}

/**
 * Generates biophilic tree positions across Heritage Park, boulevards, and
 * natural perimeter groves so the city blends seamlessly into the horizon fog.
 */
export function generateCityTrees(
  nodePositions: WorldPoint[],
  seed = 90421,
): TreeSpec[] {
  const rng = mulberry32(seed);
  const trees: TreeSpec[] = [];

  // Heritage Park dense eco-grove (west ridge)
  for (let i = 0; i < 48; i++) {
    const x = -34 + rng() * 17;
    const z = -18 + rng() * 34;
    if (nodePositions.some((np) => (x - np.x) ** 2 + (z - np.z) ** 2 < 7)) continue;
    trees.push({ x, z, scale: 0.75 + rng() * 0.65, tintMix: rng() });
  }

  // Canal-side green buffer
  for (let i = 0; i < 28; i++) {
    const x = 22.8 + rng() * 2.4;
    const z = -26 + rng() * 52;
    if (nodePositions.some((np) => (x - np.x) ** 2 + (z - np.z) ** 2 < 6)) continue;
    trees.push({ x, z, scale: 0.7 + rng() * 0.55, tintMix: rng() });
  }

  // Outer perimeter forest ring fading naturally into horizon fog
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const radiusX = 36 + rng() * 24;
    const radiusZ = 30 + rng() * 22;
    const x = Math.cos(angle) * radiusX;
    const z = Math.sin(angle) * radiusZ;
    if (x > CANAL_START_X - 2) continue;
    trees.push({ x, z, scale: 0.9 + rng() * 0.75, tintMix: rng() });
  }

  return trees;
}
