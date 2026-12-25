import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  GitBranch,
  Layers,
  MapPin,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DrainageEdge,
  DrainageNode,
  IssueReport,
  NodeRiskAssessment,
  RainfallScenario,
} from '../types/urbixel';
import { RAINFALL_SCENARIOS } from '../data/seedData';
import { buildDependencyGraph, traceNodeDependencies } from '../engine/dependencyEngine';
import { formatNodeType } from '../lib/formatters';
import {
  CityDigitalTwin3D,
  type TwinCameraPreset,
  type TwinLayersState,
} from './CityDigitalTwin3D';
import { RiskText, StatusText } from './RiskText';

export function DigitalTwinView({
  locations,
  edges,
  risks,
  reports,
  rainfallScenario,
  onSelectScenarioPreset,
  onOpenMap,
  onOpenDependencies,
  onOpenSimulator,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  reports: IssueReport[];
  rainfallScenario: RainfallScenario;
  onSelectScenarioPreset: (scenarioId: string) => void;
  onOpenMap: (nodeId: string) => void;
  onOpenDependencies: (nodeId: string) => void;
  onOpenSimulator: (nodeId: string) => void;
}) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<TwinCameraPreset>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [layers, setLayers] = useState<TwinLayersState>({
    buildings: true,
    conduits: true,
    flowPulses: true,
    terrain: true,
  });

  // Keyboard shortcut 'H' to hide/show the bottom spatial control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSelectedNodeId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const graph = useMemo(() => buildDependencyGraph(locations, edges), [locations, edges]);
  const traversal = useMemo(
    () => (selectedNodeId ? traceNodeDependencies(selectedNodeId, graph) : null),
    [selectedNodeId, graph],
  );
  const selectedNode = selectedNodeId
    ? locations.find((l) => l.id === selectedNodeId) ?? null
    : null;
  const selectedRisk = selectedNode ? risks[selectedNode.id] : null;
  const linkedReports = selectedNode
    ? reports.filter((r) => r.nodeId === selectedNode.id)
    : [];

  const elevatedCount = Object.values(risks).filter(
    (r) => r.level === 'Critical' || r.level === 'High',
  ).length;
  const avgRisk = locations.length
    ? Math.round(
        Object.values(risks).reduce((sum, r) => sum + r.totalScore, 0) /
          Math.max(1, Object.keys(risks).length),
      )
    : 0;

  const toggleLayer = (key: keyof TwinLayersState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="relative w-full h-[calc(100vh-4rem)] min-h-[540px] overflow-hidden bg-[#04130E]">
      {/* Unobstructed Full-Bleed 3D City Viewport */}
      <CityDigitalTwin3D
        locations={locations}
        edges={edges}
        risks={risks}
        rainfallIntensityMmHr={rainfallScenario.intensityMmHr}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
        cameraPreset={cameraPreset}
        layers={layers}
        autoOrbit={!selectedNodeId}
      />

      {/* Quiet Top-Left Context Readout (Zero Backdrop-Filter over WebGL) */}
      <div className="pointer-events-none absolute top-5 left-5 sm:left-8 z-20 max-w-sm">
        <div className="webgl-hud-surface rounded-xl px-4 py-3 space-y-1">
          <h1 className="font-display text-sm sm:text-base font-semibold text-[#EAF7EF]">
            Emerald Basin Digital Twin
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-[#8EB2A0] tabular-nums">
            <span>{locations.length} nodes</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#FBBF24]">{elevatedCount} elevated</span>
            <span aria-hidden="true">·</span>
            <span>Avg {avgRisk}/100</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#B7FF4A]">{rainfallScenario.intensityMmHr} mm/hr</span>
          </div>
          <p className="text-[11px] text-[#6F9682]">
            Click any glowing beacon to inspect dependencies · Simulated baseline
          </p>
        </div>
      </div>

      {/* Selected Node Inspection Drawer (Only visible on click — never blocks center view at rest) */}
      <AnimatePresence>
        {selectedNode && selectedRisk ? (
          <motion.aside
            key={selectedNode.id}
            initial={{ opacity: 0, y: 18, x: 16 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: 12, x: 12 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="webgl-hud-surface absolute top-5 right-5 sm:right-8 z-30 w-[calc(100vw-2.5rem)] max-w-[340px] rounded-2xl p-5 space-y-4 max-h-[calc(100vh-13rem)] overflow-y-auto"
            aria-label={`Details for ${selectedNode.name}`}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b urbixel-hairline">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-[#75E6B1]">
                  {selectedNode.code} · {formatNodeType(selectedNode.type)}
                </div>
                <h2 className="font-display text-lg font-semibold text-[#EAF7EF] leading-snug mt-0.5">
                  {selectedNode.name}
                </h2>
                <div className="text-xs text-[#8EB2A0]">{selectedNode.zone}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Close node inspector"
                className="p-1.5 rounded-lg text-[#8EB2A0] hover:text-[#EAF7EF] hover:bg-[#113227] transition-colors shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-bold text-[#EAF7EF] tabular-nums">
                  {selectedRisk.totalScore}
                </span>
                <RiskText level={selectedRisk.level} />
              </div>
              <span className="text-[11px] font-mono text-[#8EB2A0] tabular-nums">
                {selectedRisk.urgency}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t urbixel-hairline">
              <div>
                <div className="text-[#8EB2A0]">Condition Defect</div>
                <div className="font-mono text-sm text-[#EAF7EF] tabular-nums mt-0.5">
                  {selectedNode.conditionDefectIndex}/100
                </div>
              </div>
              <div>
                <div className="text-[#8EB2A0]">Elevation</div>
                <div className="font-mono text-sm text-[#EAF7EF] tabular-nums mt-0.5">
                  {selectedNode.elevationMeters.toFixed(1)} m
                </div>
              </div>
              <div>
                <div className="text-[#8EB2A0]">Upstream Feeders</div>
                <div className="font-mono text-sm text-[#FBBF24] tabular-nums mt-0.5">
                  {traversal?.upstreamIds.length ?? 0} nodes
                </div>
              </div>
              <div>
                <div className="text-[#8EB2A0]">Downstream Reach</div>
                <div className="font-mono text-sm text-[#75E6B1] tabular-nums mt-0.5">
                  {traversal?.downstreamIds.length ?? 0} nodes
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t urbixel-hairline">
              <div className="text-[11px] text-[#8EB2A0]">Recommended action</div>
              <p className="text-xs text-[#DDF2E6] leading-relaxed">
                {selectedRisk.recommendedAction}
              </p>
            </div>

            {linkedReports.length > 0 ? (
              <div className="space-y-1.5 pt-2 border-t urbixel-hairline">
                <div className="text-[11px] text-[#8EB2A0]">
                  Linked Field Reports ({linkedReports.length})
                </div>
                <ul className="space-y-1.5">
                  {linkedReports.slice(0, 2).map((rep) => (
                    <li key={rep.id} className="text-xs text-[#C6E4D4]">
                      {rep.title} · <StatusText status={rep.status} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={() => onOpenMap(selectedNode.id)}
                className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg bg-[#0D2A20] hover:bg-[#143D2F] text-[11px] font-medium text-[#EAF7EF] border border-[#75E6B1]/15 transition-colors whitespace-nowrap"
              >
                <MapPin className="h-3.5 w-3.5 text-[#75E6B1]" />
                2D Map
              </button>
              <button
                type="button"
                onClick={() => onOpenDependencies(selectedNode.id)}
                className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg bg-[#0D2A20] hover:bg-[#143D2F] text-[11px] font-medium text-[#EAF7EF] border border-[#75E6B1]/15 transition-colors whitespace-nowrap"
              >
                <GitBranch className="h-3.5 w-3.5 text-[#00C781]" />
                Graph
              </button>
              <button
                type="button"
                onClick={() => onOpenSimulator(selectedNode.id)}
                className="flex flex-col items-center gap-1 py-2 px-1 rounded-lg bg-gradient-to-br from-[#00C781] to-[#B7FF4A] text-[#04130E] text-[11px] font-semibold transition-opacity hover:opacity-95 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Simulate
              </button>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>

      {/* Unified Collapsible Bottom Spatial Control Dock */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 max-w-[min(960px,94vw)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full webgl-hud-surface text-[11px] font-medium text-[#B8D8C6] hover:text-[#EAF7EF] transition-colors whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-[#75E6B1]" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-[#75E6B1]" />
              Hide Controls
            </>
          )}
        </button>

        <AnimatePresence initial={false}>
          {!dockCollapsed ? (
            <motion.div
              key="twin-bottom-dock"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto webgl-hud-surface rounded-2xl px-3 py-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
            >
              {/* Camera Viewpoints */}
              <div className="flex items-center gap-1" role="group" aria-label="Camera views">
                <Compass className="h-3.5 w-3.5 text-[#75E6B1] mr-1 shrink-0" />
                {(
                  [
                    ['overview', 'Overview'],
                    ['corridor', 'Corridor'],
                    ['underpass', 'Underpass'],
                    ['outfall', 'Outfall'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSelectedNodeId(null);
                      setCameraPreset(id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      cameraPreset === id && !selectedNodeId
                        ? 'bg-[#00C781]/24 text-[#B7FF4A] border border-[#00C781]/45'
                        : 'text-[#9DC2AF] hover:text-[#EAF7EF] border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span aria-hidden="true" className="hidden md:block h-5 w-px bg-[#75E6B1]/18" />

              {/* Layers */}
              <div className="flex items-center gap-1" role="group" aria-label="3D layers">
                <Layers className="h-3.5 w-3.5 text-[#75E6B1] mr-1 shrink-0" />
                {(
                  [
                    ['buildings', 'City'],
                    ['conduits', 'Drains'],
                    ['flowPulses', 'Flow'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={layers[key]}
                    onClick={() => toggleLayer(key)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      layers[key]
                        ? 'bg-[#103528] text-[#EAF7EF] border border-[#75E6B1]/28'
                        : 'text-[#6F9682] hover:text-[#B8D8C6] border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span aria-hidden="true" className="hidden md:block h-5 w-px bg-[#75E6B1]/18" />

              {/* Rainfall Scenario Selector */}
              <select
                aria-label="Simulated rainfall scenario in Digital Twin"
                value={
                  RAINFALL_SCENARIOS.some((s) => s.id === rainfallScenario.id)
                    ? rainfallScenario.id
                    : 'custom'
                }
                onChange={(e) => {
                  if (e.target.value !== 'custom') onSelectScenarioPreset(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#051811] border border-[#00C781]/28 text-[11px] font-medium text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781] max-w-[180px]"
              >
                {RAINFALL_SCENARIOS.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.label} ({sc.intensityMmHr} mm/hr)
                  </option>
                ))}
                {!RAINFALL_SCENARIOS.some((s) => s.id === rainfallScenario.id) ? (
                  <option value="custom">Custom ({rainfallScenario.intensityMmHr} mm/hr)</option>
                ) : null}
              </select>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
