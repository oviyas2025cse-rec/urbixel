// server.ts
import express2 from "express";
import path3 from "node:path";

// server/app.ts
import "dotenv/config";
import express from "express";
import fs2 from "node:fs/promises";
import path2 from "node:path";
import crypto2 from "node:crypto";
import { z } from "zod";

// src/data/seedData.ts
var RAINFALL_SCENARIOS = [
  {
    id: "dry-baseline",
    label: "Dry Baseline",
    intensityMmHr: 0,
    durationHours: 0,
    description: "Zero rainfall baseline isolating structural condition, geography, and network layout.",
    isSimulated: true
  },
  {
    id: "moderate-shower",
    label: "Moderate Rain",
    intensityMmHr: 28,
    durationHours: 2,
    description: "Typical seasonal shower scenario (simulated 28 mm/hr over 2 hours).",
    isSimulated: true
  },
  {
    id: "heavy-monsoon",
    label: "Heavy Storm",
    intensityMmHr: 56,
    durationHours: 3,
    description: "High-intensity storm scenario (simulated 56 mm/hr) stressing low-lying junctions.",
    isSimulated: true
  },
  {
    id: "extreme-cloudburst",
    label: "Extreme Cloudburst",
    intensityMmHr: 82,
    durationHours: 1.5,
    description: "Stress-test cloudburst scenario (simulated 82 mm/hr) highlighting cascading bottlenecks.",
    isSimulated: true
  }
];
var SEED_NODES = [
  {
    id: "node-n1",
    code: "DRN-101",
    name: "North Market Intake",
    zone: "Zone A \xB7 Upper Basin",
    type: "intake_grate",
    lat: 13.0635,
    lng: 80.2332,
    elevationMeters: 11.4,
    conditionDefectIndex: 78,
    geographicVulnerability: 44,
    historicalIncidents: 4,
    capacityM3s: 1.4,
    lastInspectedAt: "2026-12-10T09:15:00Z",
    notes: "High street-market plastic litter load entering roadside grate.",
    isSimulated: true
  },
  {
    id: "node-n2",
    code: "DRN-102",
    name: "Bus Terminus Grate",
    zone: "Zone A \xB7 Upper Basin",
    type: "intake_grate",
    lat: 13.0612,
    lng: 80.2391,
    elevationMeters: 10.6,
    conditionDefectIndex: 66,
    geographicVulnerability: 52,
    historicalIncidents: 3,
    capacityM3s: 1.6,
    lastInspectedAt: "2026-12-11T14:00:00Z",
    notes: "Fine silt and oil sheen accumulation observed near curb throat.",
    isSimulated: true
  },
  {
    id: "node-n3",
    code: "DRN-103",
    name: "School Road Culvert",
    zone: "Zone A \xB7 Upper Basin",
    type: "box_culvert",
    lat: 13.0584,
    lng: 80.2358,
    elevationMeters: 8.9,
    conditionDefectIndex: 74,
    geographicVulnerability: 68,
    historicalIncidents: 6,
    capacityM3s: 3.1,
    lastInspectedAt: "2026-12-08T08:30:00Z",
    notes: "Primary convergence box culvert receiving DRN-101 and DRN-102 inflows.",
    isSimulated: true
  },
  {
    id: "node-n4",
    code: "DRN-104",
    name: "Heritage Park Inlet",
    zone: "Zone B \xB7 West Residential",
    type: "intake_grate",
    lat: 13.0576,
    lng: 80.2268,
    elevationMeters: 12.1,
    conditionDefectIndex: 28,
    geographicVulnerability: 32,
    historicalIncidents: 1,
    capacityM3s: 1.2,
    lastInspectedAt: "2026-12-18T11:20:00Z",
    notes: "Recently swept; minor leaf litter expected after wind events.",
    isSimulated: true
  },
  {
    id: "node-n5",
    code: "DRN-105",
    name: "West Cross Chamber",
    zone: "Zone B \xB7 West Residential",
    type: "junction_chamber",
    lat: 13.0539,
    lng: 80.2321,
    elevationMeters: 8.2,
    conditionDefectIndex: 52,
    geographicVulnerability: 59,
    historicalIncidents: 3,
    capacityM3s: 2.8,
    lastInspectedAt: "2026-12-12T10:05:00Z",
    notes: "Tree root intrusion reported along south masonry joint.",
    isSimulated: true
  },
  {
    id: "node-n6",
    code: "DRN-106",
    name: "Central Subway Junction",
    zone: "Zone C \xB7 Commercial Core",
    type: "junction_chamber",
    lat: 13.0528,
    lng: 80.2406,
    elevationMeters: 5.4,
    conditionDefectIndex: 82,
    geographicVulnerability: 91,
    historicalIncidents: 8,
    capacityM3s: 4.5,
    lastInspectedAt: "2026-12-05T16:40:00Z",
    notes: "Lowest road underpass node; historical bottleneck during intense bursts.",
    isSimulated: true
  },
  {
    id: "node-n7",
    code: "DRN-107",
    name: "Library Avenue Drain",
    zone: "Zone C \xB7 Commercial Core",
    type: "intake_grate",
    lat: 13.0568,
    lng: 80.2458,
    elevationMeters: 9.2,
    conditionDefectIndex: 41,
    geographicVulnerability: 48,
    historicalIncidents: 2,
    capacityM3s: 1.5,
    lastInspectedAt: "2026-12-16T09:00:00Z",
    notes: "Steady discharge; partial grate deflection flagged for review.",
    isSimulated: true
  },
  {
    id: "node-n8",
    code: "DRN-108",
    name: "Ring Road Spine Channel",
    zone: "Zone C \xB7 Commercial Core",
    type: "storm_channel",
    lat: 13.0496,
    lng: 80.2449,
    elevationMeters: 4.9,
    conditionDefectIndex: 63,
    geographicVulnerability: 82,
    historicalIncidents: 5,
    capacityM3s: 6.2,
    lastInspectedAt: "2026-12-09T13:15:00Z",
    notes: "Open lined channel carrying combined commercial core runoff eastward.",
    isSimulated: true
  },
  {
    id: "node-n9",
    code: "DRN-109",
    name: "Civic Hospital Feeder",
    zone: "Zone B \xB7 West Residential",
    type: "box_culvert",
    lat: 13.0478,
    lng: 80.2335,
    elevationMeters: 6.3,
    conditionDefectIndex: 69,
    geographicVulnerability: 77,
    historicalIncidents: 5,
    capacityM3s: 2.6,
    lastInspectedAt: "2026-12-07T07:50:00Z",
    notes: "Critical emergency-access corridor requiring zero standing water priority.",
    isSimulated: true
  },
  {
    id: "node-n10",
    code: "DRN-110",
    name: "South Bazaar Basin",
    zone: "Zone D \xB7 Lower Outfall",
    type: "junction_chamber",
    lat: 13.0442,
    lng: 80.2398,
    elevationMeters: 4.1,
    conditionDefectIndex: 59,
    geographicVulnerability: 84,
    historicalIncidents: 6,
    capacityM3s: 4.9,
    lastInspectedAt: "2026-12-13T12:10:00Z",
    notes: "Receives west and hospital corridor inflows prior to main pump header.",
    isSimulated: true
  },
  {
    id: "node-n11",
    code: "DRN-111",
    name: "Rail Yard Underpass",
    zone: "Zone D \xB7 Lower Outfall",
    type: "box_culvert",
    lat: 13.0454,
    lng: 80.2496,
    elevationMeters: 3.6,
    conditionDefectIndex: 72,
    geographicVulnerability: 88,
    historicalIncidents: 7,
    capacityM3s: 5.4,
    lastInspectedAt: "2026-12-06T15:25:00Z",
    notes: "Diagonal concrete wall hairline cracking noted along west abutment.",
    isSimulated: true
  },
  {
    id: "node-n12",
    code: "DRN-112",
    name: "Tech Park Retention Link",
    zone: "Zone C \xB7 Commercial Core",
    type: "storm_channel",
    lat: 13.0522,
    lng: 80.2528,
    elevationMeters: 6.1,
    conditionDefectIndex: 22,
    geographicVulnerability: 38,
    historicalIncidents: 0,
    capacityM3s: 4,
    lastInspectedAt: "2026-12-20T10:30:00Z",
    notes: "New concrete lining with sediment trap functioning properly.",
    isSimulated: true
  },
  {
    id: "node-n13",
    code: "DRN-113",
    name: "Harbor Gate Pump Station",
    zone: "Zone D \xB7 Lower Outfall",
    type: "pump_station",
    lat: 13.0419,
    lng: 80.2542,
    elevationMeters: 2.8,
    conditionDefectIndex: 38,
    geographicVulnerability: 86,
    historicalIncidents: 4,
    capacityM3s: 9.5,
    lastInspectedAt: "2026-12-19T08:00:00Z",
    notes: "Dual centrifugal pump lift station discharging basin flow to coastal outfall.",
    isSimulated: true
  },
  {
    id: "node-n14",
    code: "DRN-114",
    name: "East Canal Outfall",
    zone: "Zone D \xB7 Lower Outfall",
    type: "outfall",
    lat: 13.0401,
    lng: 80.2624,
    elevationMeters: 1.5,
    conditionDefectIndex: 31,
    geographicVulnerability: 74,
    historicalIncidents: 2,
    capacityM3s: 12,
    lastInspectedAt: "2026-12-17T14:45:00Z",
    notes: "Terminal tidal flap-gate outfall structure discharging to coastal canal.",
    isSimulated: true
  }
];
var SEED_EDGES = [
  { id: "e-1", fromNodeId: "node-n1", toNodeId: "node-n3", lengthMeters: 420, pipeDiameterMm: 900, slopePercent: 0.6, isSimulated: true },
  { id: "e-2", fromNodeId: "node-n2", toNodeId: "node-n3", lengthMeters: 360, pipeDiameterMm: 900, slopePercent: 0.5, isSimulated: true },
  { id: "e-3", fromNodeId: "node-n3", toNodeId: "node-n6", lengthMeters: 640, pipeDiameterMm: 1400, slopePercent: 0.45, isSimulated: true },
  { id: "e-4", fromNodeId: "node-n4", toNodeId: "node-n5", lengthMeters: 510, pipeDiameterMm: 800, slopePercent: 0.72, isSimulated: true },
  { id: "e-5", fromNodeId: "node-n5", toNodeId: "node-n6", lengthMeters: 680, pipeDiameterMm: 1200, slopePercent: 0.4, isSimulated: true },
  { id: "e-6", fromNodeId: "node-n5", toNodeId: "node-n9", lengthMeters: 560, pipeDiameterMm: 1e3, slopePercent: 0.35, isSimulated: true },
  { id: "e-7", fromNodeId: "node-n7", toNodeId: "node-n8", lengthMeters: 610, pipeDiameterMm: 1e3, slopePercent: 0.58, isSimulated: true },
  { id: "e-8", fromNodeId: "node-n6", toNodeId: "node-n8", lengthMeters: 520, pipeDiameterMm: 1800, slopePercent: 0.28, isSimulated: true },
  { id: "e-9", fromNodeId: "node-n9", toNodeId: "node-n10", lengthMeters: 630, pipeDiameterMm: 1200, slopePercent: 0.32, isSimulated: true },
  { id: "e-10", fromNodeId: "node-n8", toNodeId: "node-n11", lengthMeters: 590, pipeDiameterMm: 2e3, slopePercent: 0.24, isSimulated: true },
  { id: "e-11", fromNodeId: "node-n10", toNodeId: "node-n11", lengthMeters: 740, pipeDiameterMm: 1600, slopePercent: 0.22, isSimulated: true },
  { id: "e-12", fromNodeId: "node-n12", toNodeId: "node-n13", lengthMeters: 810, pipeDiameterMm: 1400, slopePercent: 0.38, isSimulated: true },
  { id: "e-13", fromNodeId: "node-n11", toNodeId: "node-n13", lengthMeters: 620, pipeDiameterMm: 2200, slopePercent: 0.19, isSimulated: true },
  { id: "e-14", fromNodeId: "node-n13", toNodeId: "node-n14", lengthMeters: 720, pipeDiameterMm: 2600, slopePercent: 0.16, isSimulated: true }
];
var SEED_REPORTS = [
  {
    id: "rep-1001",
    title: "Plastic bottles obstructing market curb intake",
    description: "Roadside grate nearly 60% covered by compacted bottles and wet packaging after morning market washdown.",
    category: "Blocked Drain",
    status: "Dispatched",
    severity: "Critical",
    nodeId: "node-n1",
    lat: 13.0635,
    lng: 80.2332,
    addressLabel: "North Market Rd, Gate 2 (Simulated)",
    photoUrl: "/src/assets/images/drain_blocked_sample_1798201960285.jpg",
    reportedBy: "Ward Field Supervisor",
    createdAt: "2026-12-23T06:40:00Z",
    updatedAt: "2026-12-24T08:15:00Z",
    isSimulated: true
  },
  {
    id: "rep-1002",
    title: "Diagonal concrete cracking on underpass retaining wall",
    description: "Visible diagonal fissure running along west wall with moss seepage and minor sediment bank at waterline.",
    category: "Structural Crack",
    status: "Under Review",
    severity: "High",
    nodeId: "node-n11",
    lat: 13.0454,
    lng: 80.2496,
    addressLabel: "Rail Yard Underpass South Span (Simulated)",
    photoUrl: "/src/assets/images/culvert_crack_sample_1798201960519.jpg",
    reportedBy: "Civil Inspection Team B",
    createdAt: "2026-12-22T11:20:00Z",
    updatedAt: "2026-12-23T14:50:00Z",
    isSimulated: true
  },
  {
    id: "rep-1003",
    title: "Localized pooling beside Central Subway east ramp",
    description: "Slow runoff clearance leaving ~8 cm standing water near pedestrian crosswalk after light evening rain.",
    category: "Standing Water",
    status: "Open",
    severity: "Critical",
    nodeId: "node-n6",
    lat: 13.0528,
    lng: 80.2406,
    addressLabel: "Central Subway Junction East Ramp (Simulated)",
    photoUrl: null,
    reportedBy: "Transit Operations Desk",
    createdAt: "2026-12-24T17:10:00Z",
    updatedAt: "2026-12-24T17:10:00Z",
    isSimulated: true
  },
  {
    id: "rep-1004",
    title: "Silt ridge forming inside Hospital Feeder box culvert",
    description: "Routine visual check indicates compacted sand deposit reducing clear inlet depth by roughly 25%.",
    category: "Silt Buildup",
    status: "Open",
    severity: "High",
    nodeId: "node-n9",
    lat: 13.0478,
    lng: 80.2335,
    addressLabel: "Civic Hospital West Entry (Simulated)",
    photoUrl: null,
    reportedBy: "Hospital Facilities Liaison",
    createdAt: "2026-12-24T09:05:00Z",
    updatedAt: "2026-12-24T09:05:00Z",
    isSimulated: true
  },
  {
    id: "rep-1005",
    title: "Clear flow confirmed after scheduled sweep",
    description: "Post-sweep photographic verification confirms steel grate openings are fully unobstructed.",
    category: "Waste Accumulation",
    status: "Resolved",
    severity: "Low",
    nodeId: "node-n4",
    lat: 13.0576,
    lng: 80.2268,
    addressLabel: "Heritage Park North Curb (Simulated)",
    photoUrl: "/src/assets/images/drain_clear_sample_1798201959258.jpg",
    reportedBy: "Zone B Maintenance Crew",
    createdAt: "2026-12-18T11:30:00Z",
    updatedAt: "2026-12-18T13:00:00Z",
    isSimulated: true
  }
];
var SEED_INSPECTIONS = [];
var SEED_ACTIVITIES = [
  {
    id: "act-1",
    timestamp: "2026-12-24T17:10:00Z",
    nodeId: "node-n6",
    nodeName: "Central Subway Junction",
    actionType: "alert",
    title: "High-risk standing water report logged",
    detail: "Transit Operations Desk flagged slow clearance on the east ramp underpass.",
    actor: "Simulated Log"
  },
  {
    id: "act-2",
    timestamp: "2026-12-24T08:15:00Z",
    nodeId: "node-n1",
    nodeName: "North Market Intake",
    actionType: "dispatch",
    title: "Desilting crew assigned",
    detail: "Report REP-1001 moved to Dispatched for plastic and silt clearing prior to heavy storm scenario.",
    actor: "Zone A Coordinator"
  },
  {
    id: "act-3",
    timestamp: "2026-12-23T14:50:00Z",
    nodeId: "node-n11",
    nodeName: "Rail Yard Underpass",
    actionType: "inspection",
    title: "Structural crack escalated for review",
    detail: "Diagonal concrete wall fissure documented for civil engineering assessment.",
    actor: "Civil Inspection Team B"
  },
  {
    id: "act-4",
    timestamp: "2026-12-18T13:00:00Z",
    nodeId: "node-n4",
    nodeName: "Heritage Park Inlet",
    actionType: "cleaning",
    title: "Preventive grate sweep completed",
    detail: "Surface litter cleared and flow path confirmed unobstructed.",
    actor: "Zone B Maintenance Crew"
  }
];
function createInitialSeedState() {
  return {
    locations: structuredClone(SEED_NODES),
    edges: structuredClone(SEED_EDGES),
    reports: structuredClone(SEED_REPORTS),
    inspections: structuredClone(SEED_INSPECTIONS),
    activities: structuredClone(SEED_ACTIVITIES),
    rainfallScenario: structuredClone(RAINFALL_SCENARIOS[2]),
    // Heavy Storm (56 mm/hr) simulated scenario
    dataNotice: "All baseline infrastructure assets, rainfall presets, historical incidents, and preloaded reports are simulated scenario data for engineering demonstration."
  };
}

// src/engine/dependencyEngine.ts
function buildDependencyGraph(nodes, edges) {
  const adjacency = /* @__PURE__ */ new Map();
  const reverseAdjacency = /* @__PURE__ */ new Map();
  const nodesById = /* @__PURE__ */ new Map();
  const edgesByPair = /* @__PURE__ */ new Map();
  for (const node of nodes) {
    nodesById.set(node.id, node);
    adjacency.set(node.id, []);
    reverseAdjacency.set(node.id, []);
  }
  for (const edge of edges) {
    if (!nodesById.has(edge.fromNodeId) || !nodesById.has(edge.toNodeId)) {
      continue;
    }
    const out = adjacency.get(edge.fromNodeId);
    if (!out.includes(edge.toNodeId)) {
      out.push(edge.toNodeId);
    }
    const inc = reverseAdjacency.get(edge.toNodeId);
    if (!inc.includes(edge.fromNodeId)) {
      inc.push(edge.fromNodeId);
    }
    edgesByPair.set(`${edge.fromNodeId}->${edge.toNodeId}`, edge);
  }
  return { adjacency, reverseAdjacency, nodesById, edgesByPair };
}
function bfsLevels(startId, neighborsMap) {
  const levels = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set([startId]);
  const queue = [{ id: startId, depth: 0 }];
  const ids = [];
  let cycleDetected = false;
  while (queue.length > 0) {
    const current = queue.shift();
    const neighbors = neighborsMap.get(current.id) ?? [];
    for (const nextId of neighbors) {
      if (nextId === startId) {
        cycleDetected = true;
        continue;
      }
      if (!visited.has(nextId)) {
        visited.add(nextId);
        const nextDepth = current.depth + 1;
        levels.set(nextId, nextDepth);
        ids.push(nextId);
        queue.push({ id: nextId, depth: nextDepth });
      }
    }
  }
  return { ids, levels, cycleDetected };
}
function traceNodeDependencies(nodeId, graph) {
  const downstream = bfsLevels(nodeId, graph.adjacency);
  const upstream = bfsLevels(nodeId, graph.reverseAdjacency);
  return {
    rootNodeId: nodeId,
    downstreamIds: downstream.ids,
    downstreamLevels: downstream.levels,
    upstreamIds: upstream.ids,
    upstreamLevels: upstream.levels,
    directOutflowIds: graph.adjacency.get(nodeId) ?? [],
    directInflowIds: graph.reverseAdjacency.get(nodeId) ?? [],
    hasCycleDetected: downstream.cycleDetected || upstream.cycleDetected
  };
}
function topologicalOrder(nodes, edges) {
  const inDegree = /* @__PURE__ */ new Map();
  const adj = /* @__PURE__ */ new Map();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (!inDegree.has(e.fromNodeId) || !inDegree.has(e.toNodeId)) continue;
    adj.get(e.fromNodeId).push(e.toNodeId);
    inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
  }
  const queue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const ordered = [];
  while (queue.length > 0) {
    const id = queue.shift();
    ordered.push(id);
    for (const next of adj.get(id) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }
  for (const n of nodes) {
    if (!ordered.includes(n.id)) {
      ordered.push(n.id);
    }
  }
  return ordered;
}

// src/engine/riskEngine.ts
var RISK_WEIGHTS = {
  condition: 0.32,
  rainfall: 0.24,
  geography: 0.18,
  history: 0.14,
  network: 0.12
};
var RISK_THRESHOLDS = {
  critical: 75,
  high: 55,
  moderate: 35
};
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function classifyRisk(score) {
  if (score >= RISK_THRESHOLDS.critical) return "Critical";
  if (score >= RISK_THRESHOLDS.high) return "High";
  if (score >= RISK_THRESHOLDS.moderate) return "Moderate";
  return "Low";
}
function urgencyForLevel(level) {
  switch (level) {
    case "Critical":
      return "Immediate";
    case "High":
      return "Within 24h";
    case "Moderate":
      return "Within 72h";
    default:
      return "Routine";
  }
}
function normalizeRainfallIntensity(intensityMmHr) {
  if (intensityMmHr <= 0) return 0;
  return clamp(Math.round(intensityMmHr / 80 * 100), 0, 100);
}
function normalizeHistoricalIncidents(incidents) {
  if (incidents <= 0) return 0;
  return clamp(Math.round(incidents / 8 * 100), 0, 100);
}
function recommendedActionFor(node, level, upstreamPressure) {
  if (level === "Critical") {
    if (node.conditionDefectIndex >= 70) {
      return "Dispatch immediate desilting and blockage clearing crew; verify structural integrity before peak runoff.";
    }
    if (upstreamPressure >= 20) {
      return "Clear upstream feeder blockages concurrently and station mobile dewatering pump at this junction.";
    }
    return "Deploy preventive clearing team and issue basin monitoring alert for incoming rainfall.";
  }
  if (level === "High") {
    if (node.conditionDefectIndex >= 50) {
      return "Schedule high-pressure jetting and debris removal within 24 hours; log photo verification.";
    }
    return "Conduct targeted field inspection of grate inlets and adjacent curb channels within 24 hours.";
  }
  if (level === "Moderate") {
    return "Include in 72-hour preventive maintenance sweep and clear light surface litter.";
  }
  return "Maintain routine seasonal inspection schedule.";
}
function assessNetworkRisk(nodes, edges, rainfallMmHr) {
  const graph = buildDependencyGraph(nodes, edges);
  const order = topologicalOrder(nodes, edges);
  const rainfallFactor = normalizeRainfallIntensity(rainfallMmHr);
  const results = {};
  const propagatedDefectStress = /* @__PURE__ */ new Map();
  for (const nodeId of order) {
    const node = graph.nodesById.get(nodeId);
    if (!node) continue;
    const traversal = traceNodeDependencies(nodeId, graph);
    const inflows = traversal.directInflowIds;
    let upstreamPressureRaw = 0;
    if (inflows.length > 0) {
      let sum = 0;
      for (const upId of inflows) {
        const upStress = propagatedDefectStress.get(upId) ?? 0;
        sum += upStress;
      }
      const avgUpstream = sum / inflows.length;
      const fanInBoost = Math.min(18, (inflows.length - 1) * 9);
      upstreamPressureRaw = avgUpstream * 0.68 + fanInBoost;
    }
    const upstreamPressurePoints = clamp(Math.round(upstreamPressureRaw), 0, 100);
    const downstreamReachFactor = clamp(traversal.downstreamIds.length * 10, 0, 40);
    const networkFactor = clamp(
      Math.round(upstreamPressurePoints * 0.72 + downstreamReachFactor * 0.28),
      0,
      100
    );
    const ownStress = node.conditionDefectIndex * 0.78 + upstreamPressurePoints * 0.28;
    propagatedDefectStress.set(nodeId, clamp(ownStress, 0, 100));
    const conditionFactor = clamp(Math.round(node.conditionDefectIndex), 0, 100);
    const geographyFactor = clamp(Math.round(node.geographicVulnerability), 0, 100);
    const historyFactor = normalizeHistoricalIncidents(node.historicalIncidents);
    const factors = {
      condition: conditionFactor,
      rainfall: rainfallFactor,
      geography: geographyFactor,
      history: historyFactor,
      network: networkFactor
    };
    const weightedSum = conditionFactor * RISK_WEIGHTS.condition + rainfallFactor * RISK_WEIGHTS.rainfall + geographyFactor * RISK_WEIGHTS.geography + historyFactor * RISK_WEIGHTS.history + networkFactor * RISK_WEIGHTS.network;
    const totalScore = clamp(Math.round(weightedSum), 0, 100);
    const level = classifyRisk(totalScore);
    const contributions = [
      { label: "Infrastructure condition", contribution: conditionFactor * RISK_WEIGHTS.condition, detail: `defect index ${conditionFactor}/100` },
      { label: "Rainfall scenario stress", contribution: rainfallFactor * RISK_WEIGHTS.rainfall, detail: `${rainfallMmHr} mm/hr scenario` },
      { label: "Geographic vulnerability", contribution: geographyFactor * RISK_WEIGHTS.geography, detail: `low-lying factor ${geographyFactor}/100` },
      { label: "Historical incidents", contribution: historyFactor * RISK_WEIGHTS.history, detail: `${node.historicalIncidents} logged events` },
      { label: "Network dependency pressure", contribution: networkFactor * RISK_WEIGHTS.network, detail: `${inflows.length} inflow(s), ${traversal.downstreamIds.length} downstream` }
    ].sort((a, b) => b.contribution - a.contribution);
    const topFactors = contributions.slice(0, 3).map((item) => `${item.label} (${item.detail})`);
    const explanation = `Composite heuristic score ${totalScore}/100 (${level}). Primary drivers are ${contributions[0].label.toLowerCase()} (+${contributions[0].contribution.toFixed(1)} pts) and ${contributions[1].label.toLowerCase()} (+${contributions[1].contribution.toFixed(1)} pts)` + (upstreamPressurePoints >= 25 ? `, amplified by ${upstreamPressurePoints} pts of upstream blockage/flow stress.` : ".");
    results[nodeId] = {
      nodeId,
      totalScore,
      level,
      factors,
      weights: RISK_WEIGHTS,
      upstreamPressurePoints,
      downstreamAffectedCount: traversal.downstreamIds.length,
      contributingFactors: topFactors,
      recommendedAction: recommendedActionFor(node, level, upstreamPressurePoints),
      urgency: urgencyForLevel(level),
      explanation
    };
  }
  return results;
}

// server/gemini.ts
import { GoogleGenAI } from "@google/genai";
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "GEMINI_API_KEY is not configured in server environment secrets."
    );
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
var INSPECTION_MODEL = "gemini-helium";
var INSPECTION_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "Concise engineering summary describing only what is visibly observable in the photograph."
    },
    overallCondition: {
      type: "string",
      enum: ["Severe", "Degraded", "Fair", "Good"],
      description: "Qualitative visible condition class of the drainage or urban infrastructure shown."
    },
    suggestedDefectIndex: {
      type: "integer",
      description: "Estimated visual blockage/defect index from 0 (clear intact) to 100 (severely blocked or damaged). Must be grounded in visible evidence only."
    },
    findings: {
      type: "array",
      description: "Specific observable drainage blockage, waste, sediment, vegetation, waterlogging, or structural defect findings.",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          category: {
            type: "string",
            enum: [
              "blockage",
              "waste",
              "structural_defect",
              "sediment",
              "vegetation",
              "standing_water",
              "clear"
            ]
          },
          severity: {
            type: "string",
            enum: ["Critical", "High", "Moderate", "Low"]
          },
          visualEvidence: {
            type: "string",
            description: "Exact visible cues (location in frame, material, approximate coverage, cracking pattern) supporting this finding."
          },
          recommendedAction: { type: "string" }
        },
        required: ["title", "category", "severity", "visualEvidence", "recommendedAction"]
      }
    },
    limitationsNote: {
      type: "string",
      description: "Clear note on what cannot be confirmed from a single photograph (e.g., subsurface pipe blockages, structural depth, hydraulic capacity)."
    }
  },
  required: [
    "summary",
    "overallCondition",
    "suggestedDefectIndex",
    "findings",
    "limitationsNote"
  ]
};
function clampInt(val, fallback) {
  const num = typeof val === "number" && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(0, Math.min(100, num));
}
async function inspectInfrastructureImage(base64Data, mimeType, contextNote) {
  const ai = getGeminiClient();
  const prompt = [
    "Analyze this urban drainage or civil infrastructure photograph strictly from visible visual evidence.",
    "Identify any visible drainage blockage, waste/plastic accumulation, sediment/silt buildup, vegetation intrusion, standing water, or structural defects (cracks, spalling, grate damage).",
    "If the image does not show drainage or urban infrastructure, clearly state that in the summary and limitationsNote, keep overallCondition conservative, and report what is visible without inventing defects.",
    'If the drain appears clear and unobstructed, include a "clear" finding explaining the unobstructed flow evidence and assign a low suggestedDefectIndex (0-20).',
    "Do not claim calibrated probability or confidence percentages. Do not speculate on unseen underground conditions.",
    contextNote ? `Field operator context note: ${contextNote}` : ""
  ].filter(Boolean).join(" ");
  const interaction = await ai.interactions.create({
    model: INSPECTION_MODEL,
    system_instruction: "You are a careful municipal civil and stormwater inspection assistant. Base every finding solely on visible pixels, state visual evidence precisely, and acknowledge single-image limitations honestly.",
    input: [
      {
        type: "image",
        mime_type: mimeType,
        data: base64Data
      },
      {
        type: "text",
        text: prompt
      }
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: INSPECTION_RESPONSE_SCHEMA
    },
    store: false
  });
  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error("The vision model returned an empty response.");
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("The vision model returned an unreadable structured response.");
  }
  const validConditions = /* @__PURE__ */ new Set(["Severe", "Degraded", "Fair", "Good"]);
  const overallCondition = parsed.overallCondition && validConditions.has(parsed.overallCondition) ? parsed.overallCondition : "Fair";
  const findings = Array.isArray(parsed.findings) ? parsed.findings.slice(0, 8).map((f) => ({
    title: String(f?.title ?? "Observed condition").slice(0, 140),
    category: [
      "blockage",
      "waste",
      "structural_defect",
      "sediment",
      "vegetation",
      "standing_water",
      "clear"
    ].includes(String(f?.category)) ? f.category : "clear",
    severity: ["Critical", "High", "Moderate", "Low"].includes(String(f?.severity)) ? f.severity : "Moderate",
    visualEvidence: String(f?.visualEvidence ?? "No additional visual cue reported.").slice(0, 400),
    recommendedAction: String(f?.recommendedAction ?? "Perform routine visual verification.").slice(0, 300)
  })) : [];
  return {
    summary: String(parsed.summary ?? "Visual inspection completed.").slice(0, 600),
    overallCondition,
    suggestedDefectIndex: clampInt(parsed.suggestedDefectIndex, 35),
    findings,
    limitationsNote: String(
      parsed.limitationsNote ?? "Single-image assessment reflects surface visibility only and cannot confirm subsurface flow capacity or hidden structural deterioration."
    ).slice(0, 400),
    modelName: INSPECTION_MODEL,
    confidenceSupported: false
  };
}
async function generateExecutiveBriefing(input) {
  const ai = getGeminiClient();
  const sorted = [...input.locations].sort(
    (a, b) => (input.risks[b.id]?.totalScore ?? 0) - (input.risks[a.id]?.totalScore ?? 0)
  ).slice(0, 6).map((n) => {
    const r = input.risks[n.id];
    return `- ${n.code} ${n.name} (${n.zone}): score ${r?.totalScore ?? 0}/100 (${r?.level ?? "Low"}), defect ${n.conditionDefectIndex}/100, downstream affected ${r?.downstreamAffectedCount ?? 0}`;
  }).join("\n");
  const prompt = [
    `Write a concise, practical municipal executive briefing (max 220 words, structured in 3 short paragraphs with plain headings: Situation Summary, Priority Actions, Model Caveats) for the URBIXEL drainage network under the simulated rainfall scenario "${input.scenarioLabel}" (${input.rainfallMmHr} mm/hr).`,
    `Total monitored nodes: ${input.locations.length}. Open/active reports: ${input.openReports.length}.`,
    `Top priority nodes:
${sorted}`,
    "Explicitly state that all metrics are heuristic risk indices on simulated scenario data and are not validated flood forecasts. Do not invent sensor readings or weather forecasts."
  ].join("\n\n");
  const interaction = await ai.interactions.create({
    model: INSPECTION_MODEL,
    system_instruction: "You are an urban drainage engineering strategist writing crisp briefings for municipal decision-makers. Use plain, direct language with zero hype.",
    input: prompt,
    store: false
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Executive briefing generation returned empty text.");
  }
  return { text, modelName: INSPECTION_MODEL };
}

// server/repository.ts
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

// server/supabase.ts
import { createClient } from "@supabase/supabase-js";
var cachedAdminClient = null;
var cachedAuthClient = null;
function getStorageBucketName() {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || "urbixel-images";
}
function isSupabaseDbConfigured() {
  return Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim()
  );
}
function isSupabaseAuthConfigured() {
  return Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_PUBLISHABLE_KEY?.trim()
  );
}
function getSupabaseAdminClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) {
    throw new Error("Supabase server credentials are not configured.");
  }
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("SUPABASE_URL must be a valid http/https project URL.");
  }
  if (secretKey.startsWith("sb_publishable_")) {
    throw new Error(
      "SUPABASE_SECRET_KEY is set to a publishable key. Use the server-only secret key (sb_secret_...) for database writes and seeding."
    );
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return cachedAdminClient;
}
function getSupabaseAuthClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) {
    throw new Error("Supabase authentication credentials are not configured.");
  }
  if (!cachedAuthClient) {
    cachedAuthClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return cachedAuthClient;
}
async function uploadImageToSupabaseStorage(buffer, mimeType, folder, filename) {
  const supabase = getSupabaseAdminClient();
  const bucket = getStorageBucketName();
  const storagePath = `${folder}/${filename}`;
  const { error } = await supabase.storage.from(bucket).upload(storagePath, buffer, {
    contentType: mimeType,
    upsert: false
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  if (!data?.publicUrl) {
    throw new Error("Storage upload succeeded but public URL could not be resolved.");
  }
  return { publicUrl: data.publicUrl, storagePath };
}

// server/repository.ts
var DATA_DIR = process.env.VERCEL ? path.join(os.tmpdir(), "urbixel-data") : path.resolve(process.cwd(), "data");
var DB_FILE = path.join(DATA_DIR, "urbixel-db.json");
var UPLOAD_DIR = path.join(DATA_DIR, "uploads");
function extForMime(mimeType) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}
var SCHEMA_RETRY_COOLDOWN_MS = 6e4;
var supabaseSchemaMissingUntil = 0;
var schemaWarningLogged = false;
function isSupabaseSchemaPending() {
  return isSupabaseDbConfigured() && Date.now() < supabaseSchemaMissingUntil;
}
function shouldUseSupabase() {
  return isSupabaseDbConfigured() && Date.now() >= supabaseSchemaMissingUntil;
}
function isMissingSchemaError(err) {
  if (!err || typeof err !== "object") return false;
  const e = err;
  const code = String(e.code ?? "");
  const msg = `${e.message ?? ""} ${e.details ?? ""}`;
  return code === "PGRST205" || code === "42P01" || /could not find the table|relation .* does not exist|in the schema cache/i.test(msg);
}
function markSupabaseSchemaMissing(detail) {
  supabaseSchemaMissingUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS;
  if (!schemaWarningLogged) {
    schemaWarningLogged = true;
    console.warn(
      `[URBIXEL] Supabase tables are not initialized yet (${detail ?? "missing schema"}). Run supabase/schema.sql in your Supabase SQL Editor. Using local fallback store until ready.`
    );
  }
}
function clearSupabaseSchemaMissing() {
  if (schemaWarningLogged || supabaseSchemaMissingUntil !== 0) {
    supabaseSchemaMissingUntil = 0;
    schemaWarningLogged = false;
  }
}
async function persistUploadedImage(buffer, mimeType, folder) {
  const ext = extForMime(mimeType);
  const filename = `${folder}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  if (shouldUseSupabase()) {
    try {
      const uploaded = await uploadImageToSupabaseStorage(
        buffer,
        mimeType,
        folder,
        filename
      );
      return { url: uploaded.publicUrl, storagePath: uploaded.storagePath };
    } catch (err) {
      if (/bucket not found|not found/i.test(err instanceof Error ? err.message : String(err))) {
        markSupabaseSchemaMissing("storage bucket not found");
        if (process.env.VERCEL === "1") {
          const bucketErr = new Error(
            "Supabase Storage bucket is missing. Verify SUPABASE_STORAGE_BUCKET exists or run supabase/schema.sql."
          );
          bucketErr.statusCode = 503;
          throw bucketErr;
        }
      } else {
        throw err;
      }
    }
  }
  if (process.env.VERCEL === "1" && isSupabaseDbConfigured()) {
    const bucketErr = new Error(
      "Supabase Storage is currently unavailable. Verify SUPABASE_STORAGE_BUCKET and server credentials in Vercel."
    );
    bucketErr.statusCode = 503;
    throw bucketErr;
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const target = path.resolve(UPLOAD_DIR, filename);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error("Invalid upload destination path.");
  }
  await fs.writeFile(target, buffer);
  return { url: `/api/uploads/${filename}`, storagePath: null };
}
function resolveSafeUploadPath(filename) {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}
var writeQueue = Promise.resolve();
async function ensureLocalDb() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    const code = err?.code;
    if (code === "ENOENT") {
      const seed = createInitialSeedState();
      await writeLocalDbAtomic(seed);
      return seed;
    }
    throw err;
  }
}
async function writeLocalDbAtomic(state) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), "utf-8");
  await fs.rename(tmpFile, DB_FILE);
}
function mutateLocalDb(fn) {
  const next = writeQueue.then(async () => {
    const state = await ensureLocalDb();
    const result = await fn(state);
    await writeLocalDbAtomic(state);
    return result;
  });
  writeQueue = next.then(
    () => void 0,
    () => void 0
  );
  return next;
}
function mapLocationFromRow(row) {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    zone: String(row.zone),
    type: row.type,
    lat: Number(row.lat),
    lng: Number(row.lng),
    elevationMeters: Number(row.elevation_meters),
    conditionDefectIndex: Number(row.condition_defect_index),
    geographicVulnerability: Number(row.geographic_vulnerability),
    historicalIncidents: Number(row.historical_incidents),
    capacityM3s: Number(row.capacity_m3s),
    lastInspectedAt: String(row.last_inspected_at),
    notes: String(row.notes ?? ""),
    isSimulated: true
  };
}
function mapLocationToRow(node) {
  return {
    id: node.id,
    code: node.code,
    name: node.name,
    zone: node.zone,
    type: node.type,
    lat: node.lat,
    lng: node.lng,
    elevation_meters: node.elevationMeters,
    condition_defect_index: node.conditionDefectIndex,
    geographic_vulnerability: node.geographicVulnerability,
    historical_incidents: node.historicalIncidents,
    capacity_m3s: node.capacityM3s,
    last_inspected_at: node.lastInspectedAt,
    notes: node.notes,
    is_simulated: node.isSimulated,
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapEdgeFromRow(row) {
  return {
    id: String(row.id),
    fromNodeId: String(row.from_node_id),
    toNodeId: String(row.to_node_id),
    lengthMeters: Number(row.length_meters),
    pipeDiameterMm: Number(row.pipe_diameter_mm),
    slopePercent: Number(row.slope_percent),
    isSimulated: true
  };
}
function mapReportFromRow(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    category: row.category,
    status: row.status,
    severity: row.severity,
    nodeId: row.node_id ? String(row.node_id) : null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    addressLabel: String(row.address_label),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    reportedBy: String(row.reported_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    isSimulated: Boolean(row.is_simulated)
  };
}
function mapInspectionFromRow(row) {
  return {
    id: String(row.id),
    nodeId: row.node_id ? String(row.node_id) : null,
    nodeName: String(row.node_name),
    imageUrl: String(row.image_url),
    imageMimeType: String(row.image_mime_type),
    summary: String(row.summary),
    overallCondition: row.overall_condition,
    suggestedDefectIndex: Number(row.suggested_defect_index),
    findings: Array.isArray(row.findings) ? row.findings : [],
    limitationsNote: String(row.limitations_note ?? ""),
    modelName: String(row.model_name),
    confidenceSupported: Boolean(row.confidence_supported),
    createdAt: String(row.created_at),
    appliedToNode: Boolean(row.applied_to_node)
  };
}
function mapActivityFromRow(row) {
  return {
    id: String(row.id),
    timestamp: String(row.created_at),
    nodeId: row.node_id ? String(row.node_id) : null,
    nodeName: String(row.node_name),
    actionType: row.action_type,
    title: String(row.title),
    detail: String(row.detail),
    actor: String(row.actor)
  };
}
function isPermissionOrRlsError(err) {
  if (!err || typeof err !== "object") return false;
  const e = err;
  const code = String(e.code ?? "");
  const msg = `${e.message ?? ""} ${e.details ?? ""}`;
  return code === "42501" || /row-level security|permission denied/i.test(msg);
}
var seedInFlight = null;
async function runSupabaseBaselineSeed(supabase) {
  const { data: existingLocs, error: checkErr } = await supabase.from("infrastructure_locations").select("id, code").limit(500);
  if (checkErr) {
    if (isMissingSchemaError(checkErr)) {
      return { status: "schema_missing", errorMessage: checkErr.message };
    }
    if (isPermissionOrRlsError(checkErr)) {
      throw new Error(
        "Database access denied by Row Level Security or table permissions. Verify SUPABASE_SECRET_KEY is the project secret key (not the publishable key) and re-run supabase/schema.sql."
      );
    }
    throw new Error(`Database check failed: ${checkErr.message}`);
  }
  const existingIds = /* @__PURE__ */ new Set();
  const existingCodes = /* @__PURE__ */ new Set();
  for (const row of existingLocs ?? []) {
    if (row && typeof row === "object") {
      const r = row;
      if (r.id != null) existingIds.add(String(r.id));
      if (r.code != null) existingCodes.add(String(r.code));
    }
  }
  if (existingIds.size > 0) {
    return { status: "already_seeded", existingLocations: existingIds.size };
  }
  const seed = createInitialSeedState();
  const missingLocations = seed.locations.filter(
    (node) => !existingIds.has(node.id) && !existingCodes.has(node.code)
  );
  if (missingLocations.length > 0) {
    const { error: locErr } = await supabase.from("infrastructure_locations").upsert(missingLocations.map(mapLocationToRow), {
      onConflict: "id",
      ignoreDuplicates: true
    });
    if (locErr) {
      if (isMissingSchemaError(locErr)) {
        return { status: "schema_missing", errorMessage: locErr.message };
      }
      if (isPermissionOrRlsError(locErr)) {
        throw new Error(
          "Failed seeding locations due to Row Level Security or permissions. Confirm SUPABASE_SECRET_KEY is configured with the secret key (not publishable key)."
        );
      }
      throw new Error(`Failed seeding locations: ${locErr.message}`);
    }
  }
  const { error: edgeErr } = await supabase.from("drainage_edges").upsert(
    seed.edges.map((e) => ({
      id: e.id,
      from_node_id: e.fromNodeId,
      to_node_id: e.toNodeId,
      length_meters: e.lengthMeters,
      pipe_diameter_mm: e.pipeDiameterMm,
      slope_percent: e.slopePercent,
      is_simulated: e.isSimulated
    })),
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (edgeErr) {
    if (isMissingSchemaError(edgeErr)) {
      return { status: "schema_missing", errorMessage: edgeErr.message };
    }
    throw new Error(`Failed seeding edges: ${edgeErr.message}`);
  }
  const { error: repErr } = await supabase.from("user_reports").upsert(
    seed.reports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      status: r.status,
      severity: r.severity,
      node_id: r.nodeId,
      lat: r.lat,
      lng: r.lng,
      address_label: r.addressLabel,
      photo_url: r.photoUrl,
      reported_by: r.reportedBy,
      is_simulated: r.isSimulated,
      created_at: r.createdAt,
      updated_at: r.updatedAt
    })),
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (repErr) {
    if (isMissingSchemaError(repErr)) {
      return { status: "schema_missing", errorMessage: repErr.message };
    }
    throw new Error(`Failed seeding reports: ${repErr.message}`);
  }
  const { error: actErr } = await supabase.from("maintenance_records").upsert(
    seed.activities.map((a) => ({
      id: a.id,
      node_id: a.nodeId,
      node_name: a.nodeName,
      action_type: a.actionType,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      created_at: a.timestamp
    })),
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (actErr) {
    if (isMissingSchemaError(actErr)) {
      return { status: "schema_missing", errorMessage: actErr.message };
    }
    throw new Error(`Failed seeding maintenance records: ${actErr.message}`);
  }
  const { error: setErr } = await supabase.from("app_settings").upsert(
    {
      key: "rainfall_scenario",
      value: seed.rainfallScenario,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    },
    { onConflict: "key", ignoreDuplicates: true }
  );
  if (setErr) {
    if (isMissingSchemaError(setErr)) {
      return { status: "schema_missing", errorMessage: setErr.message };
    }
    throw new Error(`Failed seeding scenario settings: ${setErr.message}`);
  }
  return { status: "ready", seededLocations: missingLocations.length };
}
async function seedSupabaseIfEmpty() {
  if (seedInFlight) return seedInFlight;
  seedInFlight = (async () => {
    const supabase = getSupabaseAdminClient();
    const result = await runSupabaseBaselineSeed(supabase);
    if (result.status === "schema_missing") {
      markSupabaseSchemaMissing(result.errorMessage);
      return false;
    }
    clearSupabaseSchemaMissing();
    return true;
  })().finally(() => {
    seedInFlight = null;
  });
  return seedInFlight;
}
async function persistRiskSnapshotsToSupabase(locations, edges, scenario) {
  if (!shouldUseSupabase()) return;
  const supabase = getSupabaseAdminClient();
  const risks = assessNetworkRisk(
    locations,
    edges,
    scenario.intensityMmHr
  );
  const assessedAt = (/* @__PURE__ */ new Date()).toISOString();
  const rows = Object.values(risks).map((r) => ({
    node_id: r.nodeId,
    scenario_id: scenario.id,
    rainfall_mm_hr: scenario.intensityMmHr,
    total_score: r.totalScore,
    risk_level: r.level,
    factor_breakdown: r.factors,
    upstream_pressure_points: r.upstreamPressurePoints,
    downstream_affected_count: r.downstreamAffectedCount,
    contributing_factors: r.contributingFactors,
    recommended_action: r.recommendedAction,
    urgency: r.urgency,
    explanation: r.explanation,
    assessed_at: assessedAt
  }));
  const { error } = await supabase.from("risk_assessments").insert(rows);
  if (error) {
    console.error("Risk assessment snapshot insert failed:", error.message);
  }
}
async function getAppState() {
  if (!isSupabaseDbConfigured()) {
    return ensureLocalDb();
  }
  if (!shouldUseSupabase()) {
    if (process.env.VERCEL === "1") {
      const err = new Error(
        "Supabase tables are not initialized or reachable. Verify supabase/schema.sql has been applied and Supabase credentials are valid."
      );
      err.statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }
  const ready = await seedSupabaseIfEmpty();
  if (!ready) {
    if (process.env.VERCEL === "1") {
      const err = new Error(
        "Supabase tables are missing from the schema cache. Run supabase/schema.sql in your Supabase SQL Editor."
      );
      err.statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }
  const supabase = getSupabaseAdminClient();
  const [locRes, edgeRes, repRes, inspRes, actRes, setRes] = await Promise.all([
    supabase.from("infrastructure_locations").select("*").order("code", { ascending: true }),
    supabase.from("drainage_edges").select("*").order("id", { ascending: true }),
    supabase.from("user_reports").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("inspection_reports").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("maintenance_records").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("app_settings").select("value").eq("key", "rainfall_scenario").maybeSingle()
  ]);
  const anyErr = locRes.error || edgeRes.error || repRes.error || inspRes.error || actRes.error;
  if (anyErr && isMissingSchemaError(anyErr)) {
    markSupabaseSchemaMissing(anyErr.message);
    if (process.env.VERCEL === "1") {
      const err = new Error(
        "Supabase tables are missing from the schema cache. Run supabase/schema.sql in your Supabase SQL Editor."
      );
      err.statusCode = 503;
      throw err;
    }
    return ensureLocalDb();
  }
  if (locRes.error) throw new Error(`Failed loading locations: ${locRes.error.message}`);
  if (edgeRes.error) throw new Error(`Failed loading edges: ${edgeRes.error.message}`);
  if (repRes.error) throw new Error(`Failed loading reports: ${repRes.error.message}`);
  if (inspRes.error) throw new Error(`Failed loading inspections: ${inspRes.error.message}`);
  if (actRes.error) throw new Error(`Failed loading maintenance records: ${actRes.error.message}`);
  const rainfallScenario = setRes.data?.value ?? RAINFALL_SCENARIOS[2];
  return {
    locations: (locRes.data ?? []).map(mapLocationFromRow),
    edges: (edgeRes.data ?? []).map(mapEdgeFromRow),
    reports: (repRes.data ?? []).map(mapReportFromRow),
    inspections: (inspRes.data ?? []).map(mapInspectionFromRow),
    activities: (actRes.data ?? []).map(mapActivityFromRow),
    rainfallScenario,
    dataNotice: "All baseline infrastructure assets, rainfall presets, historical incidents, and preloaded reports are simulated scenario data for engineering demonstration."
  };
}
async function updateLocationCondition(nodeId, patch, actor) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state2) => {
      const target = state2.locations.find((l) => l.id === nodeId);
      if (!target) {
        const err = new Error("Infrastructure location not found.");
        err.statusCode = 404;
        throw err;
      }
      if (typeof patch.conditionDefectIndex === "number") {
        target.conditionDefectIndex = Math.max(0, Math.min(100, Math.round(patch.conditionDefectIndex)));
      }
      if (typeof patch.notes === "string") {
        target.notes = patch.notes.slice(0, 600);
      }
      target.lastInspectedAt = now;
      state2.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString("hex")}`,
        timestamp: now,
        nodeId: target.id,
        nodeName: target.name,
        actionType: "repair",
        title: `Condition updated at ${target.code}`,
        detail: `Defect index set to ${target.conditionDefectIndex}/100.`,
        actor
      });
      state2.activities = state2.activities.slice(0, 120);
      return { ...target };
    });
  }
  const supabase = getSupabaseAdminClient();
  const updatePayload = {
    last_inspected_at: now,
    updated_at: now
  };
  if (typeof patch.conditionDefectIndex === "number") {
    updatePayload.condition_defect_index = Math.max(0, Math.min(100, Math.round(patch.conditionDefectIndex)));
  }
  if (typeof patch.notes === "string") {
    updatePayload.notes = patch.notes.slice(0, 600);
  }
  const { data, error } = await supabase.from("infrastructure_locations").update(updatePayload).eq("id", nodeId).select("*").maybeSingle();
  if (error) throw new Error(`Failed updating location: ${error.message}`);
  if (!data) {
    const err = new Error("Infrastructure location not found.");
    err.statusCode = 404;
    throw err;
  }
  const updated = mapLocationFromRow(data);
  await addActivity({
    nodeId: updated.id,
    nodeName: updated.name,
    actionType: "repair",
    title: `Condition updated at ${updated.code}`,
    detail: `Defect index set to ${updated.conditionDefectIndex}/100.`,
    actor
  });
  const state = await getAppState();
  await persistRiskSnapshotsToSupabase(state.locations, state.edges, state.rainfallScenario);
  return updated;
}
async function createReport(input) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const report = {
    id: `rep-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    title: input.title,
    description: input.description,
    category: input.category,
    status: "Open",
    severity: input.severity,
    nodeId: input.nodeId,
    lat: input.lat,
    lng: input.lng,
    addressLabel: input.addressLabel,
    photoUrl: input.photoUrl,
    reportedBy: input.reportedBy,
    createdAt: now,
    updatedAt: now,
    isSimulated: false
  };
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.reports.unshift(report);
      const node = report.nodeId ? state.locations.find((l) => l.id === report.nodeId) : void 0;
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString("hex")}`,
        timestamp: now,
        nodeId: report.nodeId,
        nodeName: node?.name ?? report.addressLabel,
        actionType: "report",
        title: `Issue reported: ${report.title}`,
        detail: `${report.category} (${report.severity}) submitted by ${report.reportedBy}.`,
        actor: report.reportedBy
      });
      state.activities = state.activities.slice(0, 120);
      return report;
    });
  }
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.from("user_reports").insert({
    id: report.id,
    title: report.title,
    description: report.description,
    category: report.category,
    status: report.status,
    severity: report.severity,
    node_id: report.nodeId,
    lat: report.lat,
    lng: report.lng,
    address_label: report.addressLabel,
    photo_url: report.photoUrl,
    storage_path: input.storagePath ?? null,
    reported_by: report.reportedBy,
    user_id: input.userId ?? null,
    is_simulated: false,
    created_at: report.createdAt,
    updated_at: report.updatedAt
  }).select("*").single();
  if (error) throw new Error(`Failed saving report: ${error.message}`);
  const saved = mapReportFromRow(data);
  await addActivity({
    nodeId: saved.nodeId,
    nodeName: saved.addressLabel,
    actionType: "report",
    title: `Issue reported: ${saved.title}`,
    detail: `${saved.category} (${saved.severity}) submitted by ${saved.reportedBy}.`,
    actor: saved.reportedBy
  });
  return saved;
}
async function updateReportStatus(reportId, status, actor) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      const target = state.reports.find((r) => r.id === reportId);
      if (!target) {
        const err = new Error("Report not found.");
        err.statusCode = 404;
        throw err;
      }
      target.status = status;
      target.updatedAt = now;
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString("hex")}`,
        timestamp: now,
        nodeId: target.nodeId,
        nodeName: target.addressLabel,
        actionType: status === "Dispatched" ? "dispatch" : status === "Resolved" ? "cleaning" : "alert",
        title: `Report marked ${status}`,
        detail: `${target.title} (${target.id.toUpperCase()}).`,
        actor
      });
      state.activities = state.activities.slice(0, 120);
      return { ...target };
    });
  }
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.from("user_reports").update({ status, updated_at: now }).eq("id", reportId).select("*").maybeSingle();
  if (error) throw new Error(`Failed updating report status: ${error.message}`);
  if (!data) {
    const err = new Error("Report not found.");
    err.statusCode = 404;
    throw err;
  }
  const updated = mapReportFromRow(data);
  await addActivity({
    nodeId: updated.nodeId,
    nodeName: updated.addressLabel,
    actionType: status === "Dispatched" ? "dispatch" : status === "Resolved" ? "cleaning" : "alert",
    title: `Report marked ${status}`,
    detail: `${updated.title} (${updated.id.toUpperCase()}).`,
    actor
  });
  return updated;
}
async function deleteReport(reportId) {
  if (!shouldUseSupabase()) {
    await mutateLocalDb((state) => {
      state.reports = state.reports.filter((r) => r.id !== reportId);
    });
    return;
  }
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from("user_reports").delete().eq("id", reportId);
  if (error) throw new Error(`Failed deleting report: ${error.message}`);
}
async function createInspection(record, storagePath, userId) {
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.inspections.unshift(record);
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString("hex")}`,
        timestamp: record.createdAt,
        nodeId: record.nodeId,
        nodeName: record.nodeName,
        actionType: "inspection",
        title: `AI inspection saved (${record.overallCondition})`,
        detail: `${record.findings.length} visual finding(s) recorded using ${record.modelName}.`,
        actor: "AI Inspection Workflow"
      });
      state.activities = state.activities.slice(0, 120);
      return record;
    });
  }
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.from("inspection_reports").insert({
    id: record.id,
    node_id: record.nodeId,
    node_name: record.nodeName,
    image_url: record.imageUrl,
    storage_path: storagePath,
    image_mime_type: record.imageMimeType,
    summary: record.summary,
    overall_condition: record.overallCondition,
    suggested_defect_index: record.suggestedDefectIndex,
    findings: record.findings,
    limitations_note: record.limitationsNote,
    model_name: record.modelName,
    confidence_supported: record.confidenceSupported,
    applied_to_node: record.appliedToNode,
    created_by: userId ?? null,
    created_at: record.createdAt
  }).select("*").single();
  if (error) throw new Error(`Failed saving inspection: ${error.message}`);
  await addActivity({
    nodeId: record.nodeId,
    nodeName: record.nodeName,
    actionType: "inspection",
    title: `AI inspection saved (${record.overallCondition})`,
    detail: `${record.findings.length} visual finding(s) recorded using ${record.modelName}.`,
    actor: "AI Inspection Workflow"
  });
  return mapInspectionFromRow(data);
}
async function markInspectionApplied(inspectionId, nodeId, actor) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      const inspection2 = state.inspections.find((i) => i.id === inspectionId);
      if (!inspection2) {
        const err = new Error("Inspection record not found.");
        err.statusCode = 404;
        throw err;
      }
      const node2 = state.locations.find((l) => l.id === nodeId);
      if (!node2) {
        const err = new Error("Target infrastructure location not found.");
        err.statusCode = 404;
        throw err;
      }
      node2.conditionDefectIndex = inspection2.suggestedDefectIndex;
      node2.lastInspectedAt = now;
      inspection2.appliedToNode = true;
      inspection2.nodeId = node2.id;
      inspection2.nodeName = node2.name;
      state.activities.unshift({
        id: `act-${crypto.randomBytes(5).toString("hex")}`,
        timestamp: now,
        nodeId: node2.id,
        nodeName: node2.name,
        actionType: "inspection",
        title: `Inspection score applied to ${node2.code}`,
        detail: `Suggested defect index (${inspection2.suggestedDefectIndex}/100) applied to risk engine.`,
        actor
      });
      state.activities = state.activities.slice(0, 120);
      return { inspection: { ...inspection2 }, node: { ...node2 } };
    });
  }
  const supabase = getSupabaseAdminClient();
  const { data: inspRow, error: inspGetErr } = await supabase.from("inspection_reports").select("*").eq("id", inspectionId).maybeSingle();
  if (inspGetErr) throw new Error(`Failed loading inspection: ${inspGetErr.message}`);
  if (!inspRow) {
    const err = new Error("Inspection record not found.");
    err.statusCode = 404;
    throw err;
  }
  const inspection = mapInspectionFromRow(inspRow);
  const node = await updateLocationCondition(
    nodeId,
    { conditionDefectIndex: inspection.suggestedDefectIndex },
    actor
  );
  const { data: updatedInspRow, error: updErr } = await supabase.from("inspection_reports").update({
    applied_to_node: true,
    node_id: node.id,
    node_name: node.name
  }).eq("id", inspectionId).select("*").single();
  if (updErr) throw new Error(`Failed marking inspection applied: ${updErr.message}`);
  return { inspection: mapInspectionFromRow(updatedInspRow), node };
}
async function addActivity(entry) {
  const activity = {
    id: `act-${crypto.randomBytes(5).toString("hex")}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    ...entry
  };
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.activities.unshift(activity);
      state.activities = state.activities.slice(0, 120);
      return activity;
    });
  }
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.from("maintenance_records").insert({
    id: activity.id,
    node_id: activity.nodeId,
    node_name: activity.nodeName,
    action_type: activity.actionType,
    title: activity.title,
    detail: activity.detail,
    actor: activity.actor,
    created_at: activity.timestamp
  }).select("*").single();
  if (error) throw new Error(`Failed logging maintenance record: ${error.message}`);
  return mapActivityFromRow(data);
}
async function updateRainfallScenario(scenario) {
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state2) => {
      state2.rainfallScenario = scenario;
      return scenario;
    });
  }
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from("app_settings").upsert(
    {
      key: "rainfall_scenario",
      value: scenario,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    },
    { onConflict: "key" }
  );
  if (error) throw new Error(`Failed updating rainfall scenario: ${error.message}`);
  const state = await getAppState();
  await persistRiskSnapshotsToSupabase(state.locations, state.edges, scenario);
  return scenario;
}
async function resetSimulatedDemoState() {
  const seed = createInitialSeedState();
  if (!shouldUseSupabase()) {
    return mutateLocalDb((state) => {
      state.locations = seed.locations;
      state.edges = seed.edges;
      state.reports = seed.reports;
      state.inspections = seed.inspections;
      state.activities = seed.activities;
      state.rainfallScenario = seed.rainfallScenario;
      return structuredClone(state);
    });
  }
  const supabase = getSupabaseAdminClient();
  const delInsp = await supabase.from("inspection_reports").delete().neq("id", "");
  if (delInsp.error) throw new Error(`Failed clearing inspections: ${delInsp.error.message}`);
  const delRep = await supabase.from("user_reports").delete().neq("id", "");
  if (delRep.error) throw new Error(`Failed clearing reports: ${delRep.error.message}`);
  const delAct = await supabase.from("maintenance_records").delete().neq("id", "");
  if (delAct.error) throw new Error(`Failed clearing maintenance records: ${delAct.error.message}`);
  const delRisk = await supabase.from("risk_assessments").delete().neq("scenario_id", "__never__");
  if (delRisk.error) throw new Error(`Failed clearing risk snapshots: ${delRisk.error.message}`);
  const upLoc = await supabase.from("infrastructure_locations").upsert(seed.locations.map(mapLocationToRow), { onConflict: "id" });
  if (upLoc.error) throw new Error(`Failed restoring locations: ${upLoc.error.message}`);
  const upEdge = await supabase.from("drainage_edges").upsert(
    seed.edges.map((e) => ({
      id: e.id,
      from_node_id: e.fromNodeId,
      to_node_id: e.toNodeId,
      length_meters: e.lengthMeters,
      pipe_diameter_mm: e.pipeDiameterMm,
      slope_percent: e.slopePercent,
      is_simulated: e.isSimulated
    })),
    { onConflict: "id" }
  );
  if (upEdge.error) throw new Error(`Failed restoring edges: ${upEdge.error.message}`);
  const upRep = await supabase.from("user_reports").upsert(
    seed.reports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      status: r.status,
      severity: r.severity,
      node_id: r.nodeId,
      lat: r.lat,
      lng: r.lng,
      address_label: r.addressLabel,
      photo_url: r.photoUrl,
      reported_by: r.reportedBy,
      is_simulated: r.isSimulated,
      created_at: r.createdAt,
      updated_at: r.updatedAt
    })),
    { onConflict: "id" }
  );
  if (upRep.error) throw new Error(`Failed restoring reports: ${upRep.error.message}`);
  const upAct = await supabase.from("maintenance_records").upsert(
    seed.activities.map((a) => ({
      id: a.id,
      node_id: a.nodeId,
      node_name: a.nodeName,
      action_type: a.actionType,
      title: a.title,
      detail: a.detail,
      actor: a.actor,
      created_at: a.timestamp
    })),
    { onConflict: "id" }
  );
  if (upAct.error) throw new Error(`Failed restoring maintenance records: ${upAct.error.message}`);
  const upSet = await supabase.from("app_settings").upsert(
    {
      key: "rainfall_scenario",
      value: seed.rainfallScenario,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    },
    { onConflict: "key" }
  );
  if (upSet.error) throw new Error(`Failed restoring rainfall scenario: ${upSet.error.message}`);
  return getAppState();
}

// server/app.ts
var app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "10mb" }));
async function resolveAuthenticatedUser(req) {
  if (!isSupabaseAuthConfigured()) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error || !data?.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  } catch {
    return null;
  }
}
var allowedImageMimeTypes = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var MAX_IMAGE_BYTES = 5 * 1024 * 1024;
function parseBase64DataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1];
  const base64 = match[2].replace(/\s+/g, "");
  if (!allowedImageMimeTypes.has(mimeType)) return null;
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  return { mimeType, base64, buffer };
}
function sanitizeErrorMessage(raw) {
  return raw.replace(/sb_secret_[A-Za-z0-9_-]+/g, "[redacted]").replace(/AIza[A-Za-z0-9_-]{20,}/g, "[redacted]").replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 320);
}
function sendError(res, err, fallback = "Unexpected server error.") {
  const maybeErr = err;
  const status = maybeErr?.statusCode ?? maybeErr?.status ?? 500;
  const safeStatus = status >= 400 && status < 600 ? status : 500;
  const safeMessage = sanitizeErrorMessage(maybeErr?.message || String(err || fallback));
  console.error("[URBIXEL API]", safeMessage);
  res.status(safeStatus).json({
    error: safeMessage || fallback
  });
}
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "urbixel-api" });
});
app.get("/api/meta", (_req, res) => {
  const supabaseConfigured = isSupabaseDbConfigured();
  const schemaPending = isSupabaseSchemaPending();
  res.json({
    storageMode: supabaseConfigured && !schemaPending ? "supabase" : "local_file",
    supabaseConfigured,
    schemaPending,
    authConfigured: isSupabaseAuthConfigured(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim())
  });
});
var authCredsSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(6).max(128)
});
app.post("/api/auth/signup", async (req, res) => {
  if (!isSupabaseAuthConfigured()) {
    res.status(503).json({
      error: "Supabase authentication is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to environment secrets."
    });
    return;
  }
  const parsed = authCredsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid email address and password (minimum 6 characters)." });
    return;
  }
  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password
    });
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.json({
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
      accessToken: data.session?.access_token ?? null,
      needsEmailConfirmation: Boolean(data.user && !data.session)
    });
  } catch (err) {
    sendError(res, err, "Unable to complete sign up.");
  }
});
app.post("/api/auth/signin", async (req, res) => {
  if (!isSupabaseAuthConfigured()) {
    res.status(503).json({
      error: "Supabase authentication is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to environment secrets."
    });
    return;
  }
  const parsed = authCredsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid email address and password." });
    return;
  }
  try {
    const supabaseAuth = getSupabaseAuthClient();
    const { data, error } = await supabaseAuth.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password
    });
    if (error || !data.session || !data.user) {
      res.status(401).json({ error: error?.message || "Invalid email or password." });
      return;
    }
    res.json({
      user: { id: data.user.id, email: data.user.email },
      accessToken: data.session.access_token
    });
  } catch (err) {
    sendError(res, err, "Unable to sign in.");
  }
});
app.get("/api/auth/session", async (req, res) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: "No active authenticated session." });
    return;
  }
  res.json({ user });
});
app.post("/api/auth/signout", (_req, res) => {
  res.json({ ok: true });
});
app.get("/api/uploads/:filename", async (req, res) => {
  const safePath = resolveSafeUploadPath(req.params.filename);
  if (!safePath) {
    res.status(400).json({ error: "Invalid filename." });
    return;
  }
  try {
    const data = await fs2.readFile(safePath);
    const ext = path2.extname(safePath).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(data);
  } catch {
    res.status(404).json({ error: "Image not found." });
  }
});
app.get("/api/state", async (_req, res) => {
  try {
    const state = await getAppState();
    res.json(state);
  } catch (err) {
    sendError(res, err, "Failed to load infrastructure state.");
  }
});
var scenarioSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  label: z.string().min(1).max(80).optional(),
  intensityMmHr: z.number().min(0).max(200),
  durationHours: z.number().min(0).max(72).optional(),
  description: z.string().max(300).optional()
});
app.patch("/api/scenario", async (req, res) => {
  const parsed = scenarioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid rainfall scenario parameters." });
    return;
  }
  try {
    const preset = parsed.data.id ? RAINFALL_SCENARIOS.find((s) => s.id === parsed.data.id) : void 0;
    const scenario = preset ? preset : {
      id: "custom-scenario",
      label: parsed.data.label || "Custom Scenario",
      intensityMmHr: Math.round(parsed.data.intensityMmHr),
      durationHours: parsed.data.durationHours ?? 2,
      description: parsed.data.description || `User-configured simulated intensity (${Math.round(parsed.data.intensityMmHr)} mm/hr).`,
      isSimulated: true
    };
    const saved = await updateRainfallScenario(scenario);
    res.json(saved);
  } catch (err) {
    sendError(res, err, "Failed updating rainfall scenario.");
  }
});
var updateLocationSchema = z.object({
  conditionDefectIndex: z.number().min(0).max(100).optional(),
  notes: z.string().max(600).optional()
});
app.patch("/api/locations/:id", async (req, res) => {
  const parsed = updateLocationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid location update fields." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const updated = await updateLocationCondition(
      req.params.id,
      parsed.data,
      user?.email || "Operations Console"
    );
    res.json(updated);
  } catch (err) {
    sendError(res, err, "Failed updating infrastructure location.");
  }
});
var createReportSchema = z.object({
  title: z.string().trim().min(4, "Title must be at least 4 characters.").max(140),
  description: z.string().trim().min(8, "Description must be at least 8 characters.").max(1200),
  category: z.enum([
    "Blocked Drain",
    "Waste Accumulation",
    "Structural Crack",
    "Standing Water",
    "Damaged Grate",
    "Silt Buildup"
  ]),
  severity: z.enum(["Critical", "High", "Moderate", "Low"]),
  nodeId: z.string().max(64).nullable().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  addressLabel: z.string().trim().min(2).max(180),
  reportedBy: z.string().trim().min(2).max(100).optional(),
  photoDataUrl: z.string().nullable().optional()
});
app.post("/api/reports", async (req, res) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid report payload." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    let photoUrl = null;
    let storagePath = null;
    if (parsed.data.photoDataUrl) {
      const parsedImg = parseBase64DataUrl(parsed.data.photoDataUrl);
      if (!parsedImg) {
        res.status(400).json({ error: "Report image must be a valid JPEG, PNG, or WebP under 5 MB." });
        return;
      }
      const uploaded = await persistUploadedImage(parsedImg.buffer, parsedImg.mimeType, "reports");
      photoUrl = uploaded.url;
      storagePath = uploaded.storagePath;
    }
    const saved = await createReport({
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      severity: parsed.data.severity,
      nodeId: parsed.data.nodeId || null,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      addressLabel: parsed.data.addressLabel,
      photoUrl,
      storagePath,
      reportedBy: parsed.data.reportedBy || user?.email || "Field Operator",
      userId: user?.id ?? null
    });
    res.status(201).json(saved);
  } catch (err) {
    sendError(res, err, "Failed to submit infrastructure report.");
  }
});
var updateStatusSchema = z.object({
  status: z.enum(["Open", "Under Review", "Dispatched", "Resolved"])
});
app.patch("/api/reports/:id", async (req, res) => {
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid report status value." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const updated = await updateReportStatus(
      req.params.id,
      parsed.data.status,
      user?.email || "Operations Console"
    );
    res.json(updated);
  } catch (err) {
    sendError(res, err, "Failed to update report status.");
  }
});
app.delete("/api/reports/:id", async (req, res) => {
  try {
    await deleteReport(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, "Failed to delete report.");
  }
});
var inspectSchema = z.object({
  imageDataUrl: z.string().min(30),
  nodeId: z.string().max(64).nullable().optional(),
  nodeName: z.string().max(140).optional(),
  contextNote: z.string().max(400).optional()
});
app.post("/api/inspect", async (req, res) => {
  const parsed = inspectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please attach a valid infrastructure image before running analysis." });
    return;
  }
  const parsedImg = parseBase64DataUrl(parsed.data.imageDataUrl);
  if (!parsedImg) {
    res.status(400).json({ error: "Image must be JPEG, PNG, or WebP format and under 5 MB." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const result = await inspectInfrastructureImage(
      parsedImg.base64,
      parsedImg.mimeType,
      parsed.data.contextNote
    );
    const uploaded = await persistUploadedImage(
      parsedImg.buffer,
      parsedImg.mimeType,
      "inspections"
    );
    const record = {
      id: `insp-${Date.now().toString(36)}-${crypto2.randomBytes(2).toString("hex")}`,
      nodeId: parsed.data.nodeId || null,
      nodeName: parsed.data.nodeName || "Unassigned Location",
      imageUrl: uploaded.url,
      imageMimeType: parsedImg.mimeType,
      summary: result.summary,
      overallCondition: result.overallCondition,
      suggestedDefectIndex: result.suggestedDefectIndex,
      findings: result.findings,
      limitationsNote: result.limitationsNote,
      modelName: result.modelName,
      confidenceSupported: result.confidenceSupported,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      appliedToNode: false
    };
    const saved = await createInspection(record, uploaded.storagePath, user?.id ?? null);
    res.status(201).json(saved);
  } catch (err) {
    sendError(res, err, "Gemini vision inspection failed. Please try again.");
  }
});
app.post("/api/inspections/:id/apply", async (req, res) => {
  const bodySchema = z.object({ nodeId: z.string().min(1).max(64) });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Select a target drainage node." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const result = await markInspectionApplied(
      req.params.id,
      parsed.data.nodeId,
      user?.email || "Operations Console"
    );
    res.json(result);
  } catch (err) {
    sendError(res, err, "Failed applying inspection findings to location.");
  }
});
var logActivitySchema = z.object({
  nodeId: z.string().max(64).nullable().optional(),
  nodeName: z.string().min(1).max(160),
  actionType: z.enum(["alert", "inspection", "dispatch", "repair", "cleaning", "report", "simulation"]),
  title: z.string().min(2).max(160),
  detail: z.string().min(2).max(500)
});
app.post("/api/activities", async (req, res) => {
  const parsed = logActivitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid maintenance activity entry." });
    return;
  }
  try {
    const user = await resolveAuthenticatedUser(req);
    const created = await addActivity({
      nodeId: parsed.data.nodeId ?? null,
      nodeName: parsed.data.nodeName,
      actionType: parsed.data.actionType,
      title: parsed.data.title,
      detail: parsed.data.detail,
      actor: user?.email || "Operations Console"
    });
    res.status(201).json(created);
  } catch (err) {
    sendError(res, err, "Failed logging activity.");
  }
});
app.post("/api/briefing", async (_req, res) => {
  try {
    const state = await getAppState();
    const risks = assessNetworkRisk(
      state.locations,
      state.edges,
      state.rainfallScenario.intensityMmHr
    );
    const openReports = state.reports.filter((r) => r.status !== "Resolved");
    const briefing = await generateExecutiveBriefing({
      scenarioLabel: state.rainfallScenario.label,
      rainfallMmHr: state.rainfallScenario.intensityMmHr,
      locations: state.locations,
      risks,
      openReports
    });
    res.json(briefing);
  } catch (err) {
    sendError(res, err, "Failed to generate executive briefing.");
  }
});
app.post("/api/reset-demo", async (_req, res) => {
  try {
    const reset = await resetSimulatedDemoState();
    res.json(reset);
  } catch (err) {
    sendError(res, err, "Failed resetting simulated demo dataset.");
  }
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});
app.use((err, _req, res, _next) => {
  sendError(res, err, "Internal server error.");
});

// server.ts
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(express2.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`URBIXEL server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start URBIXEL server:", err);
  process.exit(1);
});
