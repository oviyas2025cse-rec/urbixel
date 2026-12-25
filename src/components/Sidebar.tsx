import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Camera,
  ClipboardList,
  FileWarning,
  GitBranch,
  LayoutDashboard,
  MapPin,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import type { AppView } from '../types/urbixel';
import type { AuthUser } from '../lib/api';
import { UrbixelLogoMark } from './MotionPrimitives';

interface NavItem {
  id: AppView;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'command', label: 'Command Center', icon: LayoutDashboard },
  { id: 'inspection', label: 'AI Inspection', icon: Camera },
  { id: 'risk', label: 'Risk Engine', icon: Activity },
  { id: 'map', label: 'Geospatial Map', icon: MapPin },
  { id: 'dependencies', label: 'Dependencies', icon: GitBranch },
  { id: 'simulator', label: 'Intervention Sim', icon: SlidersHorizontal },
  { id: 'maintenance', label: 'Maintenance Queue', icon: ClipboardList },
  { id: 'reports', label: 'Field Reports', icon: FileWarning },
  { id: 'analytics', label: 'Analytics & Brief', icon: BarChart3 },
];

export const VIEW_TITLES: Record<AppView, { title: string; subtitle: string }> = {
  command: {
    title: 'Command Center',
    subtitle: 'Digital-twin risk overview, simulated rainfall load, and live operational activity.',
  },
  inspection: {
    title: 'AI Infrastructure Inspection',
    subtitle: 'Server-side Gemini vision scan for visible blockages, waste buildup, and structural defects.',
  },
  risk: {
    title: 'Predictive Risk Engine',
    subtitle: 'Explainable heuristic weighting across condition, rainfall, geography, history, and network.',
  },
  map: {
    title: 'Geospatial Intelligence',
    subtitle: 'Interactive OpenStreetMap drainage network with glowing risk markers and flow dependencies.',
  },
  dependencies: {
    title: 'Infrastructure Dependency Engine',
    subtitle: 'Directed upstream-to-downstream flow tracing and cascading hydraulic impact narratives.',
  },
  simulator: {
    title: 'What-If Intervention Simulator',
    subtitle: 'Simulate cleaning, repairs, or upgrades and compare before-and-after network risk shifts.',
  },
  maintenance: {
    title: 'Smart Maintenance Prioritization',
    subtitle: 'Ranked intervention queue blending risk score, downstream exposure, and open reports.',
  },
  reports: {
    title: 'Field Reporting System',
    subtitle: 'Submit photographed infrastructure issues with GPS coordinates and track resolution status.',
  },
  analytics: {
    title: 'Analytics & Report Generation',
    subtitle: 'Sub-catchment risk summaries, rainfall sensitivity curves, and exportable executive briefs.',
  },
};

export function Sidebar({
  activeView,
  onSelectView,
  onShowHero,
  mobileOpen,
  onCloseMobile,
  openReportsCount,
  user,
  onOpenAuth,
}: {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onShowHero: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  openReportsCount: number;
  user: AuthUser | null;
  onOpenAuth: () => void;
}) {
  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#082018]/86 backdrop-blur-2xl border-r border-[#00C781]/16">
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#00C781]/14 shrink-0">
        <button
          type="button"
          onClick={() => {
            onShowHero();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781] rounded-md"
          title="Return to URBIXEL overview"
        >
          <UrbixelLogoMark size={24} />
          <span className="font-display text-lg font-bold tracking-[0.12em] text-[#EAF7EF] whitespace-nowrap">
            URBIXEL
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-[#8EB2A0] hover:text-[#EAF7EF] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781] ${
                isActive ? 'text-[#EAF7EF]' : 'text-[#9CC0AC] hover:text-[#EAF7EF]'
              }`}
            >
              {isActive ? (
                <motion.span
                  layoutId="activeNavGlow"
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#00C781]/24 via-[#00C781]/12 to-[#B7FF4A]/10 border border-[#00C781]/40 shadow-[0_0_24px_-8px_rgba(0,199,129,0.6)]"
                />
              ) : null}
              <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#B7FF4A]' : 'text-[#6F9682]'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'reports' && openReportsCount > 0 ? (
                <span className="relative z-10 font-mono text-xs tabular-nums text-[#B7FF4A] shrink-0">
                  {openReportsCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#00C781]/14 space-y-3 shrink-0">
        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#EAF7EF] bg-[#0D261D]/85 hover:bg-[#13382A] border border-[#00C781]/24 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781]"
        >
          <UserCheck className="h-4 w-4 text-[#00C781] shrink-0" />
          <span className="truncate">
            {user?.email ? user.email : 'Operator Sign In'}
          </span>
        </button>
        <p className="text-[11px] leading-relaxed text-[#6F9682] px-1">
          Simulated scenario data powers baseline nodes and rainfall presets. Risk scores are heuristic indices, not validated flood forecasts.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 z-20 no-print">
        {sidebarBody}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-[1200] lg:hidden no-print" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#02050e]/80 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[82vw] z-10 shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      ) : null}
    </>
  );
}
