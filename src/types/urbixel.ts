export type RiskLevel = 'Critical' | 'High' | 'Moderate' | 'Low';

export type NodeType =
  | 'intake_grate'
  | 'box_culvert'
  | 'junction_chamber'
  | 'storm_channel'
  | 'pump_station'
  | 'outfall';

export type ReportStatus = 'Open' | 'Under Review' | 'Dispatched' | 'Resolved';

export type ReportCategory =
  | 'Blocked Drain'
  | 'Waste Accumulation'
  | 'Structural Crack'
  | 'Standing Water'
  | 'Damaged Grate'
  | 'Silt Buildup';

export type InterventionType =
  | 'clean_drain'
  | 'inspect_location'
  | 'repair_section'
  | 'upgrade_capacity';

export interface DrainageNode {
  id: string;
  code: string;
  name: string;
  zone: string;
  type: NodeType;
  lat: number;
  lng: number;
  elevationMeters: number;
  /** 0 (clear, intact) to 100 (severely blocked/damaged) */
  conditionDefectIndex: number;
  /** 0 (well-drained elevated slope) to 100 (flat low-lying impervious basin) */
  geographicVulnerability: number;
  /** Count of recorded waterlogging events in the simulated historical log */
  historicalIncidents: number;
  /** Hydraulic design capacity in cubic meters per second (simulated) */
  capacityM3s: number;
  lastInspectedAt: string;
  notes: string;
  isSimulated: true;
}

export interface DrainageEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  lengthMeters: number;
  pipeDiameterMm: number;
  slopePercent: number;
  isSimulated: true;
}

export interface RiskFactorBreakdown {
  condition: number;
  rainfall: number;
  geography: number;
  history: number;
  network: number;
}

export interface NodeRiskAssessment {
  nodeId: string;
  totalScore: number;
  level: RiskLevel;
  factors: RiskFactorBreakdown;
  weights: RiskFactorBreakdown;
  upstreamPressurePoints: number;
  downstreamAffectedCount: number;
  contributingFactors: string[];
  recommendedAction: string;
  urgency: 'Immediate' | 'Within 24h' | 'Within 72h' | 'Routine';
  explanation: string;
}

export interface RainfallScenario {
  id: string;
  label: string;
  intensityMmHr: number;
  durationHours: number;
  description: string;
  isSimulated: true;
}

export interface InspectionFinding {
  title: string;
  category: 'blockage' | 'waste' | 'structural_defect' | 'sediment' | 'vegetation' | 'standing_water' | 'clear';
  severity: 'Critical' | 'High' | 'Moderate' | 'Low';
  visualEvidence: string;
  recommendedAction: string;
}

export interface InspectionRecord {
  id: string;
  nodeId: string | null;
  nodeName: string;
  imageUrl: string;
  imageMimeType: string;
  summary: string;
  overallCondition: 'Severe' | 'Degraded' | 'Fair' | 'Good';
  suggestedDefectIndex: number;
  findings: InspectionFinding[];
  limitationsNote: string;
  modelName: string;
  confidenceSupported: boolean;
  createdAt: string;
  appliedToNode: boolean;
}

export interface IssueReport {
  id: string;
  title: string;
  description: string;
  category: ReportCategory;
  status: ReportStatus;
  severity: RiskLevel;
  nodeId: string | null;
  lat: number;
  lng: number;
  addressLabel: string;
  photoUrl: string | null;
  reportedBy: string;
  createdAt: string;
  updatedAt: string;
  isSimulated: boolean;
}

export interface MaintenanceActivity {
  id: string;
  timestamp: string;
  nodeId: string | null;
  nodeName: string;
  actionType: 'alert' | 'inspection' | 'dispatch' | 'repair' | 'cleaning' | 'report' | 'simulation';
  title: string;
  detail: string;
  actor: string;
}

export interface InterventionSelection {
  nodeId: string;
  type: InterventionType;
}

export interface NodeSimulationDelta {
  nodeId: string;
  code: string;
  name: string;
  zone: string;
  interventionApplied: InterventionType | null;
  baselineScore: number;
  simulatedScore: number;
  scoreDelta: number;
  baselineLevel: RiskLevel;
  simulatedLevel: RiskLevel;
  baselineRank: number;
  simulatedRank: number;
  rankDelta: number;
  indirectCascadeReduction: number;
}

export interface SimulationResult {
  interventions: InterventionSelection[];
  rainfallMmHr: number;
  baselineAverageScore: number;
  simulatedAverageScore: number;
  averageDelta: number;
  baselineCriticalOrHigh: number;
  simulatedCriticalOrHigh: number;
  directlyModifiedCount: number;
  indirectlyImprovedCount: number;
  totalAffectedCount: number;
  estimatedFieldEffortHours: number;
  nodes: NodeSimulationDelta[];
  assumptions: string[];
  formulas: string[];
}

export interface MaintenancePriorityItem {
  rank: number;
  node: DrainageNode;
  risk: NodeRiskAssessment;
  openReportCount: number;
  downstreamImpactIds: string[];
  priorityScore: number;
  reasonForPrioritization: string;
}

export interface UrbixelState {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  reports: IssueReport[];
  inspections: InspectionRecord[];
  activities: MaintenanceActivity[];
  rainfallScenario: RainfallScenario;
  dataNotice: string;
}

export type AppView =
  | 'twin'
  | 'command'
  | 'inspection'
  | 'risk'
  | 'map'
  | 'dependencies'
  | 'simulator'
  | 'maintenance'
  | 'reports'
  | 'analytics';
