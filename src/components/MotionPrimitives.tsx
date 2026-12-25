import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const motionVal = useMotionValue(prefersReduced ? value : 0);
  const springVal = useSpring(motionVal, {
    stiffness: 75,
    damping: 20,
    mass: 0.7,
  });
  const [display, setDisplay] = useState(
    prefersReduced ? value.toFixed(decimals) : (0).toFixed(decimals),
  );

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value.toFixed(decimals));
      return;
    }
    motionVal.set(value);
  }, [value, decimals, motionVal, prefersReduced]);

  useEffect(() => {
    if (prefersReduced) return;
    return springVal.on('change', (latest) => {
      setDisplay(latest.toFixed(decimals));
    });
  }, [springVal, decimals, prefersReduced]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

export function TiltGlassCard({
  children,
  className = '',
  intensity = 5,
}: {
  children: ReactNode;
  className?: string;
  intensity?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const glowOpacity = useMotionValue(0);

  const springX = useSpring(mouseX, { stiffness: 180, damping: 24 });
  const springY = useSpring(mouseY, { stiffness: 180, damping: 24 });

  const rotateX = useTransform(springY, [0, 1], [intensity, -intensity]);
  const rotateY = useTransform(springX, [0, 1], [-intensity, intensity]);
  const spotX = useTransform(springX, (v) => `${v * 100}%`);
  const spotY = useTransform(springY, (v) => `${v * 100}%`);

  const sheenBackground = useMotionTemplate`radial-gradient(360px circle at ${spotX} ${spotY}, rgba(0, 199, 129, 0.16), transparent 65%)`;

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (prefersReduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    mouseX.set((e.clientX - rect.left) / rect.width);
    mouseY.set((e.clientY - rect.top) / rect.height);
    glowOpacity.set(1);
  }

  function handleLeave() {
    mouseX.set(0.5);
    mouseY.set(0.5);
    glowOpacity.set(0);
  }

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        prefersReduced
          ? undefined
          : {
              rotateX,
              rotateY,
              transformPerspective: 900,
              transformStyle: 'preserve-3d',
            }
      }
      className={`relative rounded-2xl glass-panel glass-panel-hover overflow-hidden ${className}`}
    >
      {!prefersReduced ? (
        <motion.div
          aria-hidden="true"
          style={{ background: sheenBackground, opacity: glowOpacity }}
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        />
      ) : null}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

export function FloatingCard({
  children,
  className = '',
  delay = 0,
  amplitude = 8,
  duration = 6,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  amplitude?: number;
  duration?: number;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      animate={{ y: [-amplitude / 2, amplitude / 2, -amplitude / 2] }}
      transition={{
        duration,
        repeat: Infinity,
        ease: 'easeInOut',
        delay,
      }}
    >
      {children}
    </motion.div>
  );
}

const AMBIENT_PARTICLES = [
  { left: '8%', top: '18%', size: 3, delay: 0, duration: 9 },
  { left: '22%', top: '64%', size: 2.5, delay: 1.4, duration: 11 },
  { left: '38%', top: '28%', size: 2, delay: 0.7, duration: 10 },
  { left: '54%', top: '78%', size: 3.5, delay: 2.1, duration: 12 },
  { left: '68%', top: '22%', size: 2.5, delay: 0.3, duration: 8.5 },
  { left: '79%', top: '54%', size: 3, delay: 1.9, duration: 13 },
  { left: '91%', top: '34%', size: 2, delay: 2.8, duration: 10.5 },
  { left: '14%', top: '82%', size: 2, delay: 3.2, duration: 11.5 },
];

export function AmbientBackdrop() {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#071C16] no-print"
    >
      {/* Subtle animated architectural emerald grid */}
      <div className="absolute inset-0 urbixel-grid-bg urbixel-grid-animate opacity-65 [mask-image:radial-gradient(ellipse_80%_70%_at_50%_30%,#000_40%,transparent_100%)]" />

      {/* Volumetric forest-green gradient orbs */}
      <div className="urbixel-aurora absolute -top-40 -left-24 h-[520px] w-[520px] rounded-full bg-[#00C781]/16 blur-[110px]" />
      <div
        className="urbixel-aurora absolute top-1/4 -right-32 h-[540px] w-[540px] rounded-full bg-[#B7FF4A]/10 blur-[125px]"
        style={{ animationDelay: '3s' }}
      />
      <div
        className="urbixel-aurora absolute -bottom-48 left-1/3 h-[480px] w-[620px] rounded-full bg-[#75E6B1]/12 blur-[120px]"
        style={{ animationDelay: '6s' }}
      />

      {/* Ambient floating emerald & lime light particles */}
      {!prefersReduced
        ? AMBIENT_PARTICLES.map((p, idx) => (
            <motion.span
              key={idx}
              className={`absolute rounded-full ${idx % 3 === 0 ? 'bg-[#B7FF4A]/65' : 'bg-[#75E6B1]/65'}`}
              style={{
                left: p.left,
                top: p.top,
                width: p.size,
                height: p.size,
                boxShadow:
                  idx % 3 === 0
                    ? '0 0 12px rgba(183, 255, 74, 0.7)'
                    : '0 0 10px rgba(0, 199, 129, 0.75)',
              }}
              animate={{
                y: [0, -24, 0],
                opacity: [0.2, 0.78, 0.2],
              }}
              transition={{
                duration: p.duration,
                repeat: Infinity,
                ease: 'easeInOut',
                delay: p.delay,
              }}
            />
          ))
        : null}
    </div>
  );
}

export function UrbixelLogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="urbixel-hex" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B7FF4A" />
          <stop offset="50%" stopColor="#00C781" />
          <stop offset="100%" stopColor="#75E6B1" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25L16 2.5Z"
        stroke="url(#urbixel-hex)"
        strokeWidth="2"
        fill="rgba(0, 199, 129, 0.14)"
      />
      <path
        d="M16 8.5v7l6.2 3.6M16 15.5l-6.2 3.6"
        stroke="#75E6B1"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="16" cy="15.5" r="2.4" fill="#B7FF4A" />
    </svg>
  );
}
