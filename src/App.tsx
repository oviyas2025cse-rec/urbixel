import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Menu, RefreshCw, AlertCircle } from 'lucide-react';
import type {
  AppView,
  DrainageNode,
  InspectionRecord,
  IssueReport,
  MaintenancePriorityItem,
  ReportCategory,
  ReportStatus,
  RiskLevel,
  UrbixelState,
} from './types/urbixel';
import { RAINFALL_SCENARIOS } from './data/seedData';
import { assessNetworkRisk } from './engine/riskEngine';
import { buildMaintenancePriorityQueue } from './engine/maintenanceEngine';
import { api, type ApiMeta, type AuthUser } from './lib/api';
import { AmbientBackdrop } from './components/MotionPrimitives';
import { HeroLandingView } from './components/HeroLandingView';
import { Sidebar, VIEW_TITLES } from './components/Sidebar';
import { AuthModal } from './components/AuthModal';
import { CommandCenterView } from './components/CommandCenterView';
import { InspectionView } from './components/InspectionView';
import { RiskEngineView } from './components/RiskEngineView';
import { GeospatialMapView } from './components/GeospatialMapView';
import { DependencyEngineView } from './components/DependencyEngineView';
import { SimulatorView } from './components/SimulatorView';
import { MaintenanceQueueView } from './components/MaintenanceQueueView';
import { ReportsView } from './components/ReportsView';
import { AnalyticsView } from './components/AnalyticsView';

export default function App() {
  const [showHero, setShowHero] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') !== '1';
    } catch {
      return true;
    }
  });
  const [activeView, setActiveView] = useState<AppView>('command');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [state, setState] = useState<UrbixelState | null>(null);
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedState, loadedMeta] = await Promise.all([
        api.getState(),
        api.getMeta(),
      ]);
      setState(loadedState);
      setMeta(loadedMeta);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load URBIXEL infrastructure data from the server.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const risks = useMemo(() => {
    if (!state) return {};
    return assessNetworkRisk(
      state.locations,
      state.edges,
      state.rainfallScenario.intensityMmHr,
    );
  }, [state]);

  const priorityQueue = useMemo(() => {
    if (!state) return [];
    return buildMaintenancePriorityQueue(
      state.locations,
      state.edges,
      state.reports,
      state.rainfallScenario.intensityMmHr,
    );
  }, [state]);

  const openReportsCount = useMemo(
    () => state?.reports.filter((r) => r.status !== 'Resolved').length ?? 0,
    [state],
  );

  async function handleSelectScenarioPreset(scenarioId: string) {
    const preset = RAINFALL_SCENARIOS.find((s) => s.id === scenarioId);
    if (!preset) return;
    try {
      const saved = await api.updateScenario(preset);
      setState((prev) => (prev ? { ...prev, rainfallScenario: saved } : prev));
      showToast('success', `Scenario updated to ${saved.label} (${saved.intensityMmHr} mm/hr).`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed updating scenario.');
    }
  }

  async function handleSaveCustomRainfall(mmHr: number) {
    try {
      const saved = await api.updateScenario({
        label: 'Custom Scenario',
        intensityMmHr: mmHr,
        durationHours: 2,
      });
      setState((prev) => (prev ? { ...prev, rainfallScenario: saved } : prev));
      showToast('success', `Simulated rainfall set to ${saved.intensityMmHr} mm/hr.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed updating rainfall.');
    }
  }

  async function handleUpdateNodeCondition(nodeId: string, defectIndex: number) {
    try {
      const updatedNode = await api.updateLocation(nodeId, { conditionDefectIndex: defectIndex });
      const fresh = await api.getState();
      setState(fresh);
      showToast('success', `${updatedNode.code} defect index saved (${updatedNode.conditionDefectIndex}/100).`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed updating condition.');
    }
  }

  function handleInspectionSaved(record: InspectionRecord) {
    setState((prev) =>
      prev
        ? {
            ...prev,
            inspections: [record, ...prev.inspections],
          }
        : prev,
    );
    void api.getState().then((fresh) => setState(fresh)).catch(() => undefined);
    showToast('success', `AI inspection saved for ${record.nodeName}.`);
  }

  function handleInspectionApplied(_inspection: InspectionRecord, node: DrainageNode) {
    void api.getState().then((fresh) => setState(fresh)).catch(() => undefined);
    showToast('success', `Applied inspection defect index (${node.conditionDefectIndex}/100) to ${node.code}.`);
  }

  async function handleCreateReport(payload: {
    title: string;
    description: string;
    category: ReportCategory;
    severity: RiskLevel;
    nodeId: string | null;
    lat: number;
    lng: number;
    addressLabel: string;
    reportedBy?: string;
    photoDataUrl?: string | null;
  }) {
    const created: IssueReport = await api.createReport(payload);
    const fresh = await api.getState();
    setState(fresh);
    showToast('success', `Report "${created.title}" submitted.`);
  }

  async function handleUpdateReportStatus(reportId: string, status: ReportStatus) {
    try {
      await api.updateReportStatus(reportId, status);
      const fresh = await api.getState();
      setState(fresh);
      showToast('success', `Report status updated to ${status}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed updating report status.');
    }
  }

  async function handleDeleteReport(reportId: string) {
    try {
      await api.deleteReport(reportId);
      setState((prev) =>
        prev
          ? {
              ...prev,
              reports: prev.reports.filter((r) => r.id !== reportId),
            }
          : prev,
      );
      showToast('success', 'Report removed.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed removing report.');
    }
  }

  async function handleDispatchCrew(item: MaintenancePriorityItem) {
    try {
      await api.logActivity({
        nodeId: item.node.id,
        nodeName: item.node.name,
        actionType: 'dispatch',
        title: `Crew dispatched to ${item.node.code}`,
        detail: `${item.risk.urgency} priority (${item.risk.level}, score ${item.risk.totalScore}/100). ${item.risk.recommendedAction}`,
      });
      const fresh = await api.getState();
      setState(fresh);
      showToast('success', `Maintenance crew dispatch logged for ${item.node.code}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed logging dispatch.');
    }
  }

  async function handleSaveSimulationPlan(
    title: string,
    detail: string,
    primaryNodeId: string | null,
  ) {
    try {
      const node = primaryNodeId ? state?.locations.find((l) => l.id === primaryNodeId) : undefined;
      await api.logActivity({
        nodeId: primaryNodeId,
        nodeName: node?.name ?? 'Multi-Node Plan',
        actionType: 'simulation',
        title,
        detail,
      });
      const fresh = await api.getState();
      setState(fresh);
      showToast('success', 'Simulated intervention plan recorded in activity log.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed saving simulation plan.');
    }
  }

  function jumpToMap(nodeId: string) {
    setFocusNodeId(nodeId);
    setActiveView('map');
  }

  function jumpToDependencies(nodeId: string) {
    setFocusNodeId(nodeId);
    setActiveView('dependencies');
  }

  function jumpToSimulator(nodeId: string) {
    setFocusNodeId(nodeId);
    setActiveView('simulator');
  }

  function handleEnterPlatform(targetView?: AppView) {
    if (targetView) {
      setActiveView(targetView);
    }
    setShowHero(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const activeHeader = VIEW_TITLES[activeView];

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#071C16] text-[#EAF7EF] overflow-x-clip">
        <AmbientBackdrop />

        <AnimatePresence mode="wait">
          {showHero ? (
            <motion.div
              key="hero-landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10"
            >
              <HeroLandingView
                locations={state?.locations ?? []}
                risks={risks}
                rainfallScenario={
                  state?.rainfallScenario ?? RAINFALL_SCENARIOS[1]
                }
                onEnterPlatform={handleEnterPlatform}
              />
            </motion.div>
          ) : (
            <motion.div
              key="platform-shell"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 min-h-screen flex"
            >
              <Sidebar
                activeView={activeView}
                onSelectView={setActiveView}
                onShowHero={() => setShowHero(true)}
                mobileOpen={mobileMenuOpen}
                onCloseMobile={() => setMobileMenuOpen(false)}
                openReportsCount={openReportsCount}
                user={user}
                onOpenAuth={() => setAuthModalOpen(true)}
              />

              <div className="flex-1 min-w-0 flex flex-col">
                {/* Emerald Glass Top Header Bar */}
                <header className="sticky top-0 z-[500] h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-[#071C16]/80 backdrop-blur-xl border-b border-[#00C781]/16 no-print">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(true)}
                      aria-label="Open navigation menu"
                      className="lg:hidden p-2 -ml-2 text-[#B8D8C6] hover:text-[#EAF7EF] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781]"
                    >
                      <Menu className="h-5 w-5" />
                    </button>
                    <div className="min-w-0">
                      <h1 className="font-display text-base sm:text-lg font-semibold text-[#EAF7EF] truncate">
                        {activeHeader.title}
                      </h1>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {state ? (
                      <select
                        aria-label="Simulated rainfall scenario"
                        value={
                          RAINFALL_SCENARIOS.some((s) => s.id === state.rainfallScenario.id)
                            ? state.rainfallScenario.id
                            : 'custom'
                        }
                        onChange={(e) => {
                          if (e.target.value !== 'custom') {
                            void handleSelectScenarioPreset(e.target.value);
                          }
                        }}
                        className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#0D261D]/92 border border-[#00C781]/26 text-xs font-medium text-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#00C781] sm:min-w-[205px] max-w-[190px] sm:max-w-[260px]"
                      >
                        {RAINFALL_SCENARIOS.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.label} ({sc.intensityMmHr} mm/hr)
                          </option>
                        ))}
                        {!RAINFALL_SCENARIOS.some((s) => s.id === state.rainfallScenario.id) ? (
                          <option value="custom">
                            Custom ({state.rainfallScenario.intensityMmHr} mm/hr)
                          </option>
                        ) : null}
                      </select>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => setActiveView('reports')}
                      className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-xs font-semibold shadow-[0_0_22px_-6px_rgba(0,199,129,0.6)] transition-all whitespace-nowrap shrink-0"
                    >
                      Report Issue
                    </button>
                  </div>
                </header>

                <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
                  <p className="text-xs text-[#8EB2A0] mb-5 no-print">
                    {activeHeader.subtitle}
                  </p>

                  {loading ? (
                    <div className="space-y-4" aria-busy="true" aria-label="Loading infrastructure data">
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        {[1, 2, 3, 4].map((k) => (
                          <div key={k} className="h-28 rounded-2xl glass-panel animate-pulse" />
                        ))}
                      </div>
                      <div className="h-80 rounded-2xl glass-panel animate-pulse" />
                    </div>
                  ) : error || !state ? (
                    <div className="rounded-2xl glass-panel border border-rose-500/35 p-8 text-center space-y-4 max-w-xl mx-auto mt-12">
                      <AlertCircle className="h-8 w-8 text-rose-400 mx-auto" />
                      <div className="space-y-1">
                        <h2 className="font-display text-lg font-semibold text-white">Unable to Load Platform Data</h2>
                        <p className="text-sm text-slate-400">{error || 'Unexpected empty response from server.'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadData()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-sm font-semibold"
                      >
                        <RefreshCw className="h-4 w-4" />
                        Retry Connection
                      </button>
                    </div>
                  ) : (
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeView}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      >
                        {activeView === 'command' ? (
                          <CommandCenterView
                            locations={state.locations}
                            edges={state.edges}
                            risks={risks}
                            reports={state.reports}
                            activities={state.activities}
                            priorityQueue={priorityQueue}
                            rainfallScenario={state.rainfallScenario}
                            onNavigate={setActiveView}
                            onSelectNodeOnMap={jumpToMap}
                            onJumpToSimulator={jumpToSimulator}
                          />
                        ) : null}

                        {activeView === 'inspection' ? (
                          <InspectionView
                            locations={state.locations}
                            inspections={state.inspections}
                            onInspectionSaved={handleInspectionSaved}
                            onInspectionApplied={handleInspectionApplied}
                          />
                        ) : null}

                        {activeView === 'risk' ? (
                          <RiskEngineView
                            locations={state.locations}
                            risks={risks}
                            rainfallScenario={state.rainfallScenario}
                            onSaveScenarioIntensity={handleSaveCustomRainfall}
                            onUpdateNodeCondition={handleUpdateNodeCondition}
                          />
                        ) : null}

                        {activeView === 'map' ? (
                          <GeospatialMapView
                            locations={state.locations}
                            edges={state.edges}
                            risks={risks}
                            reports={state.reports}
                            initialSelectedNodeId={focusNodeId}
                            onOpenDependencies={jumpToDependencies}
                            onOpenSimulator={jumpToSimulator}
                          />
                        ) : null}

                        {activeView === 'dependencies' ? (
                          <DependencyEngineView
                            locations={state.locations}
                            edges={state.edges}
                            risks={risks}
                            initialSelectedNodeId={focusNodeId}
                            onOpenSimulator={jumpToSimulator}
                          />
                        ) : null}

                        {activeView === 'simulator' ? (
                          <SimulatorView
                            locations={state.locations}
                            edges={state.edges}
                            rainfallScenario={state.rainfallScenario}
                            preselectedNodeId={focusNodeId}
                            onSaveSimulationPlan={handleSaveSimulationPlan}
                          />
                        ) : null}

                        {activeView === 'maintenance' ? (
                          <MaintenanceQueueView
                            queue={priorityQueue}
                            onDispatchCrew={handleDispatchCrew}
                            onOpenSimulator={jumpToSimulator}
                          />
                        ) : null}

                        {activeView === 'reports' ? (
                          <ReportsView
                            locations={state.locations}
                            reports={state.reports}
                            onCreateReport={handleCreateReport}
                            onUpdateStatus={handleUpdateReportStatus}
                            onDeleteReport={handleDeleteReport}
                          />
                        ) : null}

                        {activeView === 'analytics' ? (
                          <AnalyticsView
                            locations={state.locations}
                            edges={state.edges}
                            risks={risks}
                            reports={state.reports}
                            priorityQueue={priorityQueue}
                            rainfallScenario={state.rainfallScenario}
                          />
                        ) : null}
                      </motion.div>
                    </AnimatePresence>
                  )}
                </main>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Transient Notification */}
        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast.message}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              role="status"
              aria-live="polite"
              className={`fixed bottom-5 right-5 z-[1500] max-w-sm rounded-xl px-4 py-3 text-xs font-medium shadow-2xl border backdrop-blur-xl no-print ${
                toast.kind === 'error'
                  ? 'bg-[#260f16]/94 text-rose-200 border-rose-500/40'
                  : 'bg-[#0D261D]/94 text-[#EAF7EF] border-[#00C781]/42'
              }`}
            >
              {toast.message}
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          meta={meta}
          user={user}
          onAuthChange={setUser}
        />
      </div>
    </MotionConfig>
  );
}
