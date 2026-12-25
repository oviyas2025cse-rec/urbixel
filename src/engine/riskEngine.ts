import type {
  DrainageEdge,
  DrainageNode,
  NodeRiskAssessment,
  RiskFactorBreakdown,
  RiskLevel,
} from '../types/urbixel';
import {
  buildDependencyGraph,
  topologicalOrder,
  traceNodeDependencies,
} from './dependencyEngine';

export const RISK_WEIGHTS: RiskFactorBreakdown = {
  condition: 0.32,
  rainfall: 0.24,
  geography: 0.18,
  history: 0.14,
  network: 0.12,
};

export const RISK_THRESHOLDS = {
  critical: 75,
  high: 55,
  moderate: 35,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function classifyRisk(score: number): RiskLevel {
  if (score >= RISK_THRESHOLDS.critical) return 'Critical';
  if (score >= RISK_THRESHOLDS.high) return 'High';
  if (score >= RISK_THRESHOLDS.moderate) return 'Moderate';
  return 'Low';
}

export function urgencyForLevel(level: RiskLevel): NodeRiskAssessment['urgency'] {
  switch (level) {
    case 'Critical':
      return 'Immediate';
    case 'High':
      return 'Within 24h';
    case 'Moderate':
      return 'Within 72h';
    default:
      return 'Routine';
  }
}

/**
 * Normalizes rainfall intensity (mm/hr) to a 0-100 stress factor.
 * 0 mm/hr -> 0, 25 mm/hr -> 35, 50 mm/hr -> 66, 80+ mm/hr -> 95-100.
 */
export function normalizeRainfallIntensity(intensityMmHr: number): number {
  if (intensityMmHr <= 0) return 0;
  return clamp(Math.round((intensityMmHr / 80) * 100), 0, 100);
}

/**
 * Normalizes historical waterlogging incident count (0 to 10+ events) to 0-100.
 */
export function normalizeHistoricalIncidents(incidents: number): number {
  if (incidents <= 0) return 0;
  return clamp(Math.round((incidents / 8) * 100), 0, 100);
}

function recommendedActionFor(
  node: DrainageNode,
  level: RiskLevel,
  upstreamPressure: number,
): string {
  if (level === 'Critical') {
    if (node.conditionDefectIndex >= 70) {
      return 'Dispatch immediate desilting and blockage clearing crew; verify structural integrity before peak runoff.';
    }
    if (upstreamPressure >= 20) {
      return 'Clear upstream feeder blockages concurrently and station mobile dewatering pump at this junction.';
    }
    return 'Deploy preventive clearing team and issue basin monitoring alert for incoming rainfall.';
  }
  if (level === 'High') {
    if (node.conditionDefectIndex >= 50) {
      return 'Schedule high-pressure jetting and debris removal within 24 hours; log photo verification.';
    }
    return 'Conduct targeted field inspection of grate inlets and adjacent curb channels within 24 hours.';
  }
  if (level === 'Moderate') {
    return 'Include in 72-hour preventive maintenance sweep and clear light surface litter.';
  }
  return 'Maintain routine seasonal inspection schedule.';
}

/**
 * Evaluates explainable heuristic risk scores across the entire drainage network.
 * Propagates upstream defect stress downstream in topological order so blockages
 * higher in a catchment raise the estimated network stress of downstream nodes.
 *
 * Note: This is a transparent, deterministic heuristic index — NOT a validated
 * hydrodynamic flood forecast model.
 */
export function assessNetworkRisk(
  nodes: DrainageNode[],
  edges: DrainageEdge[],
  rainfallMmHr: number,
): Record<string, NodeRiskAssessment> {
  const graph = buildDependencyGraph(nodes, edges);
  const order = topologicalOrder(nodes, edges);
  const rainfallFactor = normalizeRainfallIntensity(rainfallMmHr);
  const results: Record<string, NodeRiskAssessment> = {};
  const propagatedDefectStress = new Map<string, number>();

  for (const nodeId of order) {
    const node = graph.nodesById.get(nodeId);
    if (!node) continue;

    const traversal = traceNodeDependencies(nodeId, graph);
    const inflows = traversal.directInflowIds;

    // Upstream pressure: weighted combination of direct upstream defect severity & propagated stress.
    // Decays per hop so local issues dominate over distant headwaters.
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
      100,
    );

    // Propagate blended local defect + incoming pressure downstream
    const ownStress =
      node.conditionDefectIndex * 0.78 + upstreamPressurePoints * 0.28;
    propagatedDefectStress.set(nodeId, clamp(ownStress, 0, 100));

    const conditionFactor = clamp(Math.round(node.conditionDefectIndex), 0, 100);
    const geographyFactor = clamp(Math.round(node.geographicVulnerability), 0, 100);
    const historyFactor = normalizeHistoricalIncidents(node.historicalIncidents);

    const factors: RiskFactorBreakdown = {
      condition: conditionFactor,
      rainfall: rainfallFactor,
      geography: geographyFactor,
      history: historyFactor,
      network: networkFactor,
    };

    const weightedSum =
      conditionFactor * RISK_WEIGHTS.condition +
      rainfallFactor * RISK_WEIGHTS.rainfall +
      geographyFactor * RISK_WEIGHTS.geography +
      historyFactor * RISK_WEIGHTS.history +
      networkFactor * RISK_WEIGHTS.network;

    const totalScore = clamp(Math.round(weightedSum), 0, 100);
    const level = classifyRisk(totalScore);

    const contributions = [
      { label: 'Infrastructure condition', contribution: conditionFactor * RISK_WEIGHTS.condition, detail: `defect index ${conditionFactor}/100` },
      { label: 'Rainfall scenario stress', contribution: rainfallFactor * RISK_WEIGHTS.rainfall, detail: `${rainfallMmHr} mm/hr scenario` },
      { label: 'Geographic vulnerability', contribution: geographyFactor * RISK_WEIGHTS.geography, detail: `low-lying factor ${geographyFactor}/100` },
      { label: 'Historical incidents', contribution: historyFactor * RISK_WEIGHTS.history, detail: `${node.historicalIncidents} logged events` },
      { label: 'Network dependency pressure', contribution: networkFactor * RISK_WEIGHTS.network, detail: `${inflows.length} inflow(s), ${traversal.downstreamIds.length} downstream` },
    ].sort((a, b) => b.contribution - a.contribution);

    const topFactors = contributions
      .slice(0, 3)
      .map((item) => `${item.label} (${item.detail})`);

    const explanation =
      `Composite heuristic score ${totalScore}/100 (${level}). Primary drivers are ${contributions[0].label.toLowerCase()} (+${contributions[0].contribution.toFixed(1)} pts) and ${contributions[1].label.toLowerCase()} (+${contributions[1].contribution.toFixed(1)} pts)` +
      (upstreamPressurePoints >= 25
        ? `, amplified by ${upstreamPressurePoints} pts of upstream blockage/flow stress.`
        : '.');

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
      explanation,
    };
  }

  return results;
}
