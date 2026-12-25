import { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import {
  ArrowRight,
  Camera,
  GitBranch,
  MapPin,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AppView,
  DrainageNode,
  NodeRiskAssessment,
  RainfallScenario,
} from '../types/urbixel';
import {
  AnimatedCounter,
  FloatingCard,
  TiltGlassCard,
  UrbixelLogoMark,
} from './MotionPrimitives';

import heroGreenTwinUrl from '../assets/images/urbixel_green_twin_hero_1798203648338.jpg';

const CAPABILITIES: Array<{
  view: AppView;
  title: string;
  description: string;
  icon: typeof Camera;
  accent: string;
}> = [
  {
    view: 'inspection',
    title: 'AI Vision Inspection',
    description:
      'Gemini analyzes uploaded drain and culvert photographs with radar scanning feedback, visible evidence, and honest limitations.',
    icon: Camera,
    accent: 'text-[#00C781]',
  },
  {
    view: 'map',
    title: 'Geospatial Digital Twin',
    description:
      'Interactive Leaflet & OpenStreetMap network with glowing emerald, lime, and amber risk markers and flow conduits.',
    icon: MapPin,
    accent: 'text-[#75E6B1]',
  },
  {
    view: 'dependencies',
    title: 'Dependency Graph Engine',
    description:
      'Cycle-safe directed topology tracing upstream contributors and explaining cascading hydraulic stress downstream.',
    icon: GitBranch,
    accent: 'text-[#B7FF4A]',
  },
  {
    view: 'simulator',
    title: 'What-If Simulator',
    description:
      'Test cleaning, repair, and capacity upgrades across connected assets to compare before-and-after risk deltas.',
    icon: SlidersHorizontal,
    accent: 'text-[#00C781]',
  },
];

export function HeroLandingView({
  locations,
  risks,
  rainfallScenario,
  onEnterPlatform,
}: {
  locations: DrainageNode[];
  risks: Record<string, NodeRiskAssessment>;
  rainfallScenario: RainfallScenario;
  onEnterPlatform: (targetView?: AppView) => void;
}) {
  const prefersReduced = useReducedMotion();
  const sectionRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const scrollImageY = useTransform(scrollYProgress, [0, 1], [0, 64]);
  const scrollTextY = useTransform(scrollYProgress, [0, 1], [0, 28]);

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 100, damping: 24 });
  const smoothY = useSpring(pointerY, { stiffness: 100, damping: 24 });
  const parallaxImgX = useTransform(smoothX, [-1, 1], [-12, 12]);
  const parallaxImgY = useTransform(smoothY, [-1, 1], [-8, 8]);
  const parallaxCardX = useTransform(smoothX, [-1, 1], [16, -16]);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set(((e.clientX - rect.left) / rect.width) * 2 - 1);
    pointerY.set(((e.clientY - rect.top) / rect.height) * 2 - 1);
  }

  const highestRiskNode = [...locations].sort(
    (a, b) => (risks[b.id]?.totalScore ?? 0) - (risks[a.id]?.totalScore ?? 0),
  )[0];
  const highestRisk = highestRiskNode ? risks[highestRiskNode.id] : null;
  const maxDownstream = Math.max(
    0,
    ...Object.values(risks).map((r) => r.downstreamAffectedCount),
  );
  const criticalHighCount = Object.values(risks).filter(
    (r) => r.level === 'Critical' || r.level === 'High',
  ).length;

  return (
    <div
      ref={sectionRef}
      onMouseMove={handleMouseMove}
      className="relative z-10 min-h-screen flex flex-col"
    >
      {/* Top Bar */}
      <header className="w-full max-w-[1440px] mx-auto px-6 lg:px-10 h-20 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 shrink-0">
          <UrbixelLogoMark size={28} />
          <span className="font-display text-xl font-bold tracking-[0.12em] text-[#EAF7EF] whitespace-nowrap">
            URBIXEL
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B8D8C6]">
          <button
            type="button"
            onClick={() => onEnterPlatform('map')}
            className="hover:text-[#B7FF4A] transition-colors whitespace-nowrap"
          >
            Geospatial Map
          </button>
          <button
            type="button"
            onClick={() => onEnterPlatform('inspection')}
            className="hover:text-[#B7FF4A] transition-colors whitespace-nowrap"
          >
            AI Inspection
          </button>
          <button
            type="button"
            onClick={() => onEnterPlatform('dependencies')}
            className="hover:text-[#B7FF4A] transition-colors whitespace-nowrap"
          >
            Dependencies
          </button>
          <button
            type="button"
            onClick={() => onEnterPlatform('simulator')}
            className="hover:text-[#B7FF4A] transition-colors whitespace-nowrap"
          >
            Simulator
          </button>
        </nav>

        <button
          type="button"
          onClick={() => onEnterPlatform('command')}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-[#051811] bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] transition-all shadow-[0_0_26px_-4px_rgba(0,199,129,0.55)] whitespace-nowrap shrink-0"
        >
          Open Platform
        </button>
      </header>

      {/* Main Hero Stage */}
      <section className="flex-1 w-full max-w-[1440px] mx-auto px-6 lg:px-10 pt-6 pb-16 lg:pt-10 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
        {/* Left Copy Column */}
        <motion.div
          style={prefersReduced ? undefined : { y: scrollTextY }}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 space-y-7"
        >
          <div className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.6rem] font-bold leading-[1.06] tracking-tight text-[#EAF7EF]">
              See the City.{' '}
              <span className="bg-gradient-to-r from-[#00C781] via-[#75E6B1] to-[#B7FF4A] bg-clip-text text-transparent">
                Predict the Risks.
              </span>{' '}
              Shape the Future.
            </h1>

            <p className="text-base sm:text-lg text-[#C0DECD]/90 leading-relaxed max-w-xl">
              URBIXEL fuses AI vision inspection, explainable risk modeling, and sustainable drainage network simulation so cities prevent urban waterlogging before bottlenecks cascade.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <motion.button
              type="button"
              whileHover={prefersReduced ? undefined : { scale: 1.02 }}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              onClick={() => onEnterPlatform('command')}
              className="group inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#00C781] via-[#22D694] to-[#B7FF4A] text-[#051811] font-semibold text-sm shadow-[0_0_34px_-4px_rgba(0,199,129,0.62)] hover:shadow-[0_0_44px_-2px_rgba(183,255,74,0.5)] transition-shadow whitespace-nowrap"
            >
              Explore Infrastructure Intelligence
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </motion.button>

            <button
              type="button"
              onClick={() => onEnterPlatform('simulator')}
              className="px-5 py-3.5 rounded-xl glass-panel glass-panel-hover text-sm font-medium text-[#EAF7EF] whitespace-nowrap"
            >
              Launch Intervention Sim
            </button>
          </div>

          {/* Scenario Metrics Strip */}
          <div className="pt-6 border-t border-[#00C781]/20 grid grid-cols-3 gap-5 max-w-md">
            <div>
              <div className="font-mono text-2xl font-semibold text-[#EAF7EF]">
                <AnimatedCounter value={locations.length || 14} />
              </div>
              <div className="text-xs text-[#8EB2A0] mt-0.5">Modeled nodes</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-[#75E6B1]">
                <AnimatedCounter value={criticalHighCount} />
              </div>
              <div className="text-xs text-[#8EB2A0] mt-0.5">Elevated risk</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-[#B7FF4A] whitespace-nowrap">
                <AnimatedCounter value={rainfallScenario.intensityMmHr} />
                <span className="text-xs font-normal text-[#8EB2A0] ml-1">mm/hr</span>
              </div>
              <div className="text-xs text-[#8EB2A0] mt-0.5">Scenario load</div>
            </div>
          </div>

          <p className="text-xs text-[#6F9682]">
            Baseline network data and rainfall scenarios are simulated for engineering demonstration. Scores represent heuristic indices, not validated flood forecasts.
          </p>
        </motion.div>

        {/* Right Sustainable Digital Twin Visual + Floating Risk Cards */}
        <motion.div
          style={prefersReduced ? undefined : { y: scrollImageY }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
          className="lg:col-span-7 relative"
        >
          {/* Ambient emerald back glow */}
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-[2rem] bg-gradient-to-tr from-[#00C781]/22 via-[#75E6B1]/10 to-[#B7FF4A]/14 blur-3xl opacity-80"
          />

          <motion.div
            style={prefersReduced ? undefined : { x: parallaxImgX, y: parallaxImgY }}
            className="relative rounded-2xl overflow-hidden border border-[#00C781]/30 shadow-[0_32px_80px_-20px_rgba(2,12,9,0.95)] bg-[#071C16]"
          >
            <img
              src={heroGreenTwinUrl}
              alt="Isometric sustainable green smart city digital twin visualizing illuminated emerald underground drainage conduits"
              referrerPolicy="no-referrer"
              className="w-full h-auto aspect-[16/10] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#071C16]/85 via-transparent to-[#071C16]/18 pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#071C16]/40 via-transparent to-transparent pointer-events-none" />

            {/* Corner targeting reticle accents */}
            <span className="absolute top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-[#B7FF4A]/70 rounded-tl-md" aria-hidden="true" />
            <span className="absolute top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-[#00C781]/80 rounded-tr-md" aria-hidden="true" />
            <span className="absolute bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-[#00C781]/80 rounded-bl-md" aria-hidden="true" />
            <span className="absolute bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-[#B7FF4A]/70 rounded-br-md" aria-hidden="true" />
          </motion.div>

          {/* Floating Risk Card 1 (Top Left) */}
          {highestRiskNode && highestRisk ? (
            <motion.div
              style={prefersReduced ? undefined : { x: parallaxCardX }}
              className="hidden sm:block absolute -top-6 -left-4 lg:-left-10 w-60 z-20"
            >
              <FloatingCard amplitude={10} duration={6.5}>
                <div className="glass-float rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#8EB2A0]">
                    <span>{highestRiskNode.code}</span>
                    <span className="text-rose-400 font-medium">{highestRisk.level}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#EAF7EF] truncate">
                    {highestRiskNode.name}
                  </div>
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-mono text-2xl font-bold text-[#EAF7EF]">
                      <AnimatedCounter value={highestRisk.totalScore} />
                      <span className="text-xs font-normal text-[#8EB2A0]">/100</span>
                    </span>
                    <span className="text-[11px] text-[#75E6B1]">Peak node · Simulated</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#05140F] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${highestRisk.totalScore}%` }}
                      transition={{ duration: 1.1, delay: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-gradient-to-r from-[#B7FF4A] via-amber-400 to-rose-400"
                    />
                  </div>
                </div>
              </FloatingCard>
            </motion.div>
          ) : null}

          {/* Floating Risk Card 2 (Bottom Right) */}
          <motion.div
            style={prefersReduced ? undefined : { x: parallaxCardX }}
            className="hidden sm:block absolute -bottom-7 right-2 lg:-right-6 w-64 z-20"
          >
            <FloatingCard amplitude={9} duration={7.2} delay={1.1}>
              <div className="glass-float rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#8EB2A0]">
                  <span>Network Cascade</span>
                  <span className="text-[#00C781]">Directed Graph</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-[#B7FF4A]">
                    <AnimatedCounter value={maxDownstream} />
                  </span>
                  <span className="text-xs text-[#C0DECD]">max downstream nodes</span>
                </div>
                <div className="text-[11px] text-[#75E6B1]/95">
                  Upstream repairs propagate relief automatically
                </div>
              </div>
            </FloatingCard>
          </motion.div>

          {/* Floating Card 3 (Bottom Left on xl) */}
          <div className="hidden xl:block absolute bottom-8 -left-12 w-52 z-20">
            <FloatingCard amplitude={7} duration={5.8} delay={2}>
              <div className="glass-float rounded-2xl p-3.5 space-y-1.5">
                <div className="text-[11px] font-mono text-[#B7FF4A]">Vision Inspection</div>
                <div className="text-xs text-[#EAF7EF]/90 leading-snug">
                  Gemini visual analysis flags blockages, silt, and concrete cracks with evidence.
                </div>
              </div>
            </FloatingCard>
          </div>
        </motion.div>
      </section>

      {/* Capability Modules Strip */}
      <section className="w-full max-w-[1440px] mx-auto px-6 lg:px-10 pb-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {CAPABILITIES.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <motion.div
                key={cap.view}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.55,
                  delay: 0.25 + idx * 0.08,
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                <TiltGlassCard intensity={4} className="h-full">
                  <button
                    type="button"
                    onClick={() => onEnterPlatform(cap.view)}
                    className="w-full h-full p-5 text-left flex flex-col justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781] rounded-2xl"
                  >
                    <div className="space-y-3">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#00C781]/14 border border-[#00C781]/28">
                        <Icon className={`h-5 w-5 ${cap.accent}`} />
                      </div>
                      <h2 className="text-base font-semibold text-[#EAF7EF]">{cap.title}</h2>
                      <p className="text-xs text-[#8EB2A0] leading-relaxed">{cap.description}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#75E6B1]">
                      Open module
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </TiltGlassCard>
              </motion.div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
