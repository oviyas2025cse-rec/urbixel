import type {
  DrainageEdge,
  DrainageNode,
  InterventionSelection,
  InterventionType,
  NodeSimulationDelta,
  SimulationResult,
} from '../types/urbixel';
import { assessNetworkRisk, clamp } from './riskEngine';

export interface InterventionMeta {
  type: InterventionType;
  label: string;
  shortLabel: string;
  description: string;
  defectReductionPoints: number;
  defectReductionRatio: number;
  vulnerabilityReductionPoints: number;
  capacityMultiplier: number;
  estimatedHours: number;
}

export const INTERVENTION_CATALOG: Record<InterventionType, InterventionMeta> = {
  clean_drain: {
    type: 'clean_drain',
    label: 'Clean & Desilt Drain',
    shortLabel: 'Clean drain',
    description: 'Removes accumulated silt, plastics, and organic blockage from grates and channel bed.',
    defectReductionPoints: 28,
    defectReductionRatio: 0.48,
    vulnerabilityReductionPoints: 0,
    capacityMultiplier: 1.0,
    estimatedHours: 3.5,
  },
  inspect_location: {
    type: 'inspect_location',
    label: 'Targeted Field Inspection',
    shortLabel: 'Inspect',
    description: 'Clears minor surface obstruction during inspection and verifies flow clearance baseline.',
    defectReductionPoints: 10,
    defectReductionRatio: 0.14,
    vulnerabilityReductionPoints: 0,
    capacityMultiplier: 1.0,
    estimatedHours: 1.5,
  },
  repair_section: {
    type: 'repair_section',
    label: 'Repair Damaged Section',
    shortLabel: 'Repair section',
    description: 'Patches structural cracks, realigns broken grates/baffles, and restores hydraulic lining.',
    defectReductionPoints: 40,
    defectReductionRatio: 0.62,
    vulnerabilityReductionPoints: 6,
    capacityMultiplier: 1.12,
    estimatedHours: 8.0,
  },
  upgrade_capacity: {
    type: 'upgrade_capacity',
    label: 'Upgrade Culvert Capacity',
    shortLabel: 'Upgrade capacity',
    description: 'Replaces bottleneck section with higher-capacity conduit and improves local runoff relief.',
    defectReductionPoints: 50,
    defectReductionRatio: 0.72,
    vulnerabilityReductionPoints: 18,
    capacityMultiplier: 1.35,
    estimatedHours: 18.0,
  },
};

export function applyInterventionToNode(
  node: DrainageNode,
  type: InterventionType,
): DrainageNode {
  const spec = INTERVENTION_CATALOG[type];
  const nextDefectByRatio = node.conditionDefectIndex * (1 - spec.defectReductionRatio);
  const nextDefectByFlat = node.conditionDefectIndex - spec.defectReductionPoints;
  const reducedDefect = Math.min(nextDefectByRatio, nextDefectByFlat);

  return {
    ...node,
    conditionDefectIndex: clamp(Math.round(Math.max(5, reducedDefect)), 0, 100),
    geographicVulnerability: clamp(
      Math.round(node.geographicVulnerability - spec.vulnerabilityReductionPoints),
      5,
      100,
    ),
    capacityM3s: Number((node.capacityM3s * spec.capacityMultiplier).toFixed(2)),
  };
}

function rankNodeScores(
  nodes: DrainageNode[],
  risks: Record<string, { totalScore: number }>,
): Map<string, number> {
  const sorted = [...nodes].sort(
    (a, b) =>
      (risks[b.id]?.totalScore ?? 0) - (risks[a.id]?.totalScore ?? 0) ||
      a.code.localeCompare(b.code),
  );
  const ranks = new Map<string, number>();
  sorted.forEach((node, idx) => {
    ranks.set(node.id, idx + 1);
  });
  return ranks;
}

/**
 * Runs a deterministic what-if simulation comparing baseline network risk
 * against the post-intervention network state, including propagated downstream relief.
 */
export function runInterventionSimulation(
  nodes: DrainageNode[],
  edges: DrainageEdge[],
  rainfallMmHr: number,
  interventions: InterventionSelection[],
): SimulationResult {
  const interventionMap = new Map<string, InterventionType>();
  for (const item of interventions) {
    interventionMap.set(item.nodeId, item.type);
  }

  const baselineRisks = assessNetworkRisk(nodes, edges, rainfallMmHr);
  const baselineRanks = rankNodeScores(nodes, baselineRisks);

  const simulatedNodes = nodes.map((node) => {
    const selectedType = interventionMap.get(node.id);
    if (!selectedType) return node;
    return applyInterventionToNode(node, selectedType);
  });

  const simulatedRisks = assessNetworkRisk(simulatedNodes, edges, rainfallMmHr);
  const simulatedRanks = rankNodeScores(simulatedNodes, simulatedRisks);

  let baselineSum = 0;
  let simulatedSum = 0;
  let baselineCritHigh = 0;
  let simulatedCritHigh = 0;
  let directlyModifiedCount = 0;
  let indirectlyImprovedCount = 0;
  let estimatedFieldEffortHours = 0;

  for (const item of interventions) {
    if (nodes.some((n) => n.id === item.nodeId)) {
      estimatedFieldEffortHours += INTERVENTION_CATALOG[item.type].estimatedHours;
    }
  }

  const deltas: NodeSimulationDelta[] = nodes.map((node) => {
    const base = baselineRisks[node.id];
    const sim = simulatedRisks[node.id];
    const applied = interventionMap.get(node.id) ?? null;
    const scoreDelta = sim.totalScore - base.totalScore;
    const baseRank = baselineRanks.get(node.id) ?? 0;
    const simRank = simulatedRanks.get(node.id) ?? 0;

    baselineSum += base.totalScore;
    simulatedSum += sim.totalScore;

    if (base.level === 'Critical' || base.level === 'High') baselineCritHigh += 1;
    if (sim.level === 'Critical' || sim.level === 'High') simulatedCritHigh += 1;

    if (applied) {
      directlyModifiedCount += 1;
    } else if (scoreDelta < 0) {
      indirectlyImprovedCount += 1;
    }

    const upstreamRelief = Math.max(0, base.upstreamPressurePoints - sim.upstreamPressurePoints);

    return {
      nodeId: node.id,
      code: node.code,
      name: node.name,
      zone: node.zone,
      interventionApplied: applied,
      baselineScore: base.totalScore,
      simulatedScore: sim.totalScore,
      scoreDelta,
      baselineLevel: base.level,
      simulatedLevel: sim.level,
      baselineRank: baseRank,
      simulatedRank: simRank,
      // Positive rankDelta means priority rank dropped (improved, e.g. #1 -> #6 = +5)
      rankDelta: simRank - baseRank,
      indirectCascadeReduction: upstreamRelief,
    };
  });

  deltas.sort((a, b) => a.scoreDelta - b.scoreDelta || b.baselineScore - a.baselineScore);

  const count = Math.max(1, nodes.length);
  const baselineAverageScore = Number((baselineSum / count).toFixed(1));
  const simulatedAverageScore = Number((simulatedSum / count).toFixed(1));

  return {
    interventions,
    rainfallMmHr,
    baselineAverageScore,
    simulatedAverageScore,
    averageDelta: Number((simulatedAverageScore - baselineAverageScore).toFixed(1)),
    baselineCriticalOrHigh: baselineCritHigh,
    simulatedCriticalOrHigh: simulatedCritHigh,
    directlyModifiedCount,
    indirectlyImprovedCount,
    totalAffectedCount: directlyModifiedCount + indirectlyImprovedCount,
    estimatedFieldEffortHours: Number(estimatedFieldEffortHours.toFixed(1)),
    nodes: deltas,
    assumptions: [
      'Condition defect reductions use fixed engineering assumptions per intervention type (Clean: max of 48% or 28 pts; Repair: max of 62% or 40 pts; Inspect: max of 14% or 10 pts; Upgrade: max of 72% or 50 pts).',
      'Minimum post-intervention defect floor is capped at 5/100 to reflect residual urban wear and street debris.',
      'Downstream stress propagation uses an unweighted directed-graph average attenuated by 0.68 per hop plus fan-in congestion boost.',
      'Field effort hours are illustrative municipal planning estimates and should be calibrated to crew size, traffic control, and equipment availability.',
    ],
    formulas: [
      'Score = 0.32·Condition + 0.24·Rainfall + 0.18·Geography + 0.14·History + 0.12·Network',
      'RainfallFactor = clamp(round(intensityMmHr / 80 × 100), 0, 100)',
      'PropagatedStress(u) = clamp(0.78·Defect(u) + 0.28·UpstreamPressure(u), 0, 100)',
      'NetworkFactor(v) = clamp(round(0.72·UpstreamPressure(v) + 0.28·min(40, downstreamCount×10)), 0, 100)',
    ],
  };
}
