import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  DrainageEdge,
  DrainageNode,
  IssueReport,
  NodeRiskAssessment,
  RiskLevel,
} from '../types/urbixel';
import { buildDependencyGraph, traceNodeDependencies } from '../engine/dependencyEngine';
import { formatNodeType, riskColorHex } from '../lib/formatters';
import { RiskText, StatusText } from './RiskText';
import { AnimatedCounter } from './MotionPrimitives';

export function GeospatialMapView({
  locations,
  edges,
  risks,
  reports,
  initialSelectedNodeId,
  onOpenDependencies,
  onOpenSimulator,
}: {
  locations: DrainageNode[];
  edges: DrainageEdge[];
  risks: Record<string, NodeRiskAssessment>;
  reports: IssueReport[];
  initialSelectedNodeId: string | null;
  onOpenDependencies: (nodeId: string) => void;
  onOpenSimulator: (nodeId: string) => void;
}) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [selectedId, setSelectedId] = useState<string>(
    initialSelectedNodeId ?? locations[0]?.id ?? '',
  );
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');

  useEffect(() => {
    if (initialSelectedNodeId) {
      setSelectedId(initialSelectedNodeId);
    }
  }, [initialSelectedNodeId]);

  const graph = useMemo(() => buildDependencyGraph(locations, edges), [locations, edges]);
  const traversal = useMemo(
    () => (selectedId ? traceNodeDependencies(selectedId, graph) : null),
    [selectedId, graph],
  );
  const selectedNode = locations.find((l) => l.id === selectedId) ?? locations[0];
  const selectedRisk = selectedNode ? risks[selectedNode.id] : null;
  const linkedReports = reports.filter((r) => r.nodeId === selectedNode?.id);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [13.0518, 80.2428],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      className: 'urbixel-osm-tiles',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (locations.length > 0) {
      const bounds = L.latLngBounds(locations.map((n) => [n.lat, n.lng] as [number, number]));
      map.fitBounds(bounds.pad(0.18));
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render glowing animated markers and flowing conduit edges
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const downstreamSet = new Set(traversal?.downstreamIds ?? []);
    const upstreamSet = new Set(traversal?.upstreamIds ?? []);
    const nodeById = new Map(locations.map((l) => [l.id, l]));

    for (const edge of edges) {
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      if (!from || !to) continue;

      const isDownstreamPath =
        (edge.fromNodeId === selectedId || downstreamSet.has(edge.fromNodeId)) &&
        downstreamSet.has(edge.toNodeId);
      const isUpstreamPath =
        (edge.toNodeId === selectedId || upstreamSet.has(edge.toNodeId)) &&
        upstreamSet.has(edge.fromNodeId);

      // Soft outer glow line behind active conduits
      if (isDownstreamPath || isUpstreamPath) {
        L.polyline(
          [
            [from.lat, from.lng],
            [to.lat, to.lng],
          ],
          {
            color: isDownstreamPath ? '#00C781' : '#f59e0b',
            weight: 9,
            opacity: 0.22,
          },
        ).addTo(group);
      }

      L.polyline(
        [
          [from.lat, from.lng],
          [to.lat, to.lng],
        ],
        {
          color: isDownstreamPath
            ? '#00C781'
            : isUpstreamPath
              ? '#f59e0b'
              : 'rgba(117,230,177, 0.36)',
          weight: isDownstreamPath || isUpstreamPath ? 3.5 : 1.8,
          opacity: isDownstreamPath || isUpstreamPath ? 0.98 : 0.65,
          className: isDownstreamPath
            ? 'urbixel-flow-line'
            : isUpstreamPath
              ? 'urbixel-flow-line-slow'
              : undefined,
        },
      )
        .bindTooltip(
          `${from.code} → ${to.code} (${edge.pipeDiameterMm}mm · ${edge.lengthMeters}m)`,
          { sticky: true },
        )
        .addTo(group);
    }

    for (const loc of locations) {
      const r = risks[loc.id];
      if (riskFilter !== 'ALL' && r?.level !== riskFilter) continue;

      const color = r ? riskColorHex(r.level) : '#75E6B1';
      const isSelected = loc.id === selectedId;
      const isDownstream = downstreamSet.has(loc.id);
      const shouldPulse = isSelected || r?.level === 'Critical' || r?.level === 'High' || isDownstream;

      const icon = L.divIcon({
        className: '',
        html: `<div class="urbixel-marker-root ${isSelected ? 'is-selected' : ''} ${isDownstream ? 'is-downstream' : ''}" style="--marker-color:${color}">
          ${shouldPulse ? '<span class="urbixel-marker-pulse"></span>' : ''}
          <span class="urbixel-marker-core"></span>
        </div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

      L.marker([loc.lat, loc.lng], { icon, title: `${loc.code} ${loc.name}` })
        .on('click', () => {
          setSelectedId(loc.id);
          mapRef.current?.flyTo([loc.lat, loc.lng], Math.max(mapRef.current.getZoom(), 14.5), {
            duration: 0.7,
          });
        })
        .bindTooltip(
          `<div style="font-size:12px"><strong>${loc.code}</strong> · ${loc.name}<br/>Risk: ${r?.totalScore ?? 0}/100 (${r?.level ?? 'Low'})</div>`,
          { direction: 'top', offset: [0, -12] },
        )
        .addTo(group);
    }
  }, [locations, edges, risks, selectedId, riskFilter, traversal]);

  function handleFitBasin() {
    if (!mapRef.current || locations.length === 0) return;
    const bounds = L.latLngBounds(locations.map((n) => [n.lat, n.lng] as [number, number]));
    mapRef.current.fitBounds(bounds.pad(0.18), { animate: true, duration: 0.7 });
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-2xl flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#061712]/90 border border-[#00C781]/14">
          {(['ALL', 'Critical', 'High', 'Moderate', 'Low'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setRiskFilter(level)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                riskFilter === level
                  ? 'bg-[#00C781]/22 text-[#B7FF4A] border border-[#00C781]/30'
                  : 'text-[#8EB2A0] hover:text-[#EAF7EF] border border-transparent'
              }`}
            >
              {level === 'ALL' ? 'All Levels' : level}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#8EB2A0]">
          <span>Emerald stream: downstream impact</span>
          <span>Amber stream: upstream inflow</span>
          <button
            type="button"
            onClick={handleFitBasin}
            className="px-3 py-1.5 rounded-xl bg-[#0D261D]/85 hover:bg-[#00C781]/15 text-xs font-medium text-[#B7FF4A] border border-[#00C781]/20 whitespace-nowrap transition-colors"
          >
            Reset View
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 rounded-2xl overflow-hidden border border-[#00C781]/20 shadow-[0_24px_60px_-24px_rgba(0,199,129,0.22)] bg-[#061712] h-[380px] sm:h-[480px] xl:h-[560px]">
          <div ref={mapContainerRef} className="h-full w-full" data-testid="leaflet-map" />
        </div>

        <aside className="xl:col-span-4 glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-5">
          {selectedNode && selectedRisk ? (
            <div className="space-y-4">
              <div className="pb-4 border-b border-[#00C781]/12">
                <div className="text-xs font-mono text-[#75E6B1]">
                  {selectedNode.code} · {formatNodeType(selectedNode.type)}
                </div>
                <h2 className="text-lg font-semibold text-[#EAF7EF] mt-0.5">{selectedNode.name}</h2>
                <div className="text-xs text-[#8EB2A0] mt-1">{selectedNode.zone}</div>
                <div className="mt-3 flex items-baseline gap-2.5">
                  <span className="font-mono text-3xl font-bold text-[#EAF7EF]">
                    <AnimatedCounter value={selectedRisk.totalScore} />
                  </span>
                  <RiskText level={selectedRisk.level} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[#8EB2A0]">Defect Index</div>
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
                  <div className="text-[#8EB2A0]">Upstream Links</div>
                  <div className="font-mono text-sm text-amber-300 tabular-nums mt-0.5">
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

              <p className="text-xs text-[#B8D8C6] leading-relaxed pt-3 border-t border-[#00C781]/12">
                {selectedNode.notes}
              </p>

              <div className="pt-3 border-t border-[#00C781]/12 space-y-2">
                <h3 className="text-xs font-medium text-[#8EB2A0]">
                  Location Reports ({linkedReports.length})
                </h3>
                {linkedReports.length === 0 ? (
                  <p className="text-xs text-[#6F9682]">No field reports linked to this asset.</p>
                ) : (
                  <ul className="space-y-2">
                    {linkedReports.slice(0, 3).map((rep) => (
                      <li key={rep.id} className="text-xs border-b border-[#00C781]/10 pb-2 last:border-b-0">
                        <div className="text-[#DDF2E6] font-medium">{rep.title}</div>
                        <div className="text-[#8EB2A0] mt-0.5">
                          {rep.category} · <StatusText status={rep.status} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-[#00C781]/12 text-[11px] font-mono text-[#6F9682] tabular-nums">
                GPS: {selectedNode.lat.toFixed(4)}, {selectedNode.lng.toFixed(4)}
              </div>
            </div>
          ) : null}

          {selectedNode ? (
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onOpenDependencies(selectedNode.id)}
                className="py-2.5 px-3 rounded-xl bg-[#0D261D]/85 hover:bg-[#103024] text-xs font-medium text-[#EAF7EF] border border-[#00C781]/18 transition-colors whitespace-nowrap"
              >
                Explore Graph
              </button>
              <button
                type="button"
                onClick={() => onOpenSimulator(selectedNode.id)}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold shadow-[0_0_20px_-6px_rgba(0,199,129,0.6)] transition-all whitespace-nowrap"
              >
                Simulate Fix
              </button>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
