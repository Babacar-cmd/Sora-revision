import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { BookOpen, FileText, Layers, NotebookPen } from 'lucide-react';

const SORA_CUTOUT = '/assets/sora_profile_cutout.png';

const ORBIT_PARTICLES = [
  { id: 1, left: '14%', top: '20%', size: 6, delay: 0, duration: 4.6, color: '#60A5FA' },
  { id: 2, left: '84%', top: '16%', size: 8, delay: 0.8, duration: 5.2, color: '#A78BFA' },
  { id: 3, left: '9%', top: '62%', size: 5, delay: 1.4, duration: 4.1, color: '#38BDF8' },
  { id: 4, left: '88%', top: '58%', size: 7, delay: 0.4, duration: 5.6, color: '#F59E0B' },
  { id: 5, left: '24%', top: '82%', size: 5, delay: 1.9, duration: 4.8, color: '#818CF8' },
  { id: 6, left: '76%', top: '84%', size: 6, delay: 1.1, duration: 4.4, color: '#60A5FA' },
  { id: 7, left: '50%', top: '6%', size: 5, delay: 0.3, duration: 5.0, color: '#C4B5FD' },
];

export function SoraPortraitShowcase() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 120, damping: 18, mass: 0.6 });
  const smoothY = useSpring(mouseY, { stiffness: 120, damping: 18, mass: 0.6 });

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [8, -8]);
  const portraitShiftX = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const portraitShiftY = useTransform(smoothY, [-0.5, 0.5], [-8, 8]);
  const auraShiftX = useTransform(smoothX, [-0.5, 0.5], [18, -18]);
  const auraShiftY = useTransform(smoothY, [-0.5, 0.5], [14, -14]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(nx);
    mouseY.set(ny);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative mx-auto flex w-full max-w-[540px] items-center justify-center py-2 select-none sm:py-3"
      style={{ perspective: 1100 }}
    >
      {/* Interactive 3D Stage — Fluidly scales from 260px on small phones up to 460px on desktop */}
      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex aspect-square w-[min(84vw,340px)] items-center justify-center sm:w-[410px] lg:w-[450px]"
      >
        {/* 1. Deep Breathing Volumetric Aurora Halo */}
        <motion.div
          style={{ x: auraShiftX, y: auraShiftY }}
          animate={{
            scale: [1, 1.09, 0.98, 1],
            opacity: [0.55, 0.85, 0.6, 0.55],
          }}
          transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-4 rounded-full blur-3xl"
        >
          <div
            className="h-full w-full rounded-full"
            style={{
              background:
                'radial-gradient(circle at 35% 30%, rgba(37, 99, 235, 0.55), rgba(124, 58, 237, 0.38) 52%, rgba(11, 22, 44, 0.12) 82%)',
            }}
          />
        </motion.div>

        {/* 2. Outer Counter-Rotating Architectural SVG Orbit Ring */}
        <motion.svg
          viewBox="0 0 460 460"
          className="pointer-events-none absolute inset-0 h-full w-full"
          animate={{ rotate: 360 }}
          transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="soraRingOuter" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.9" />
              <stop offset="50%" stopColor="#7C3AED" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <circle
            cx="230"
            cy="230"
            r="214"
            fill="none"
            stroke="url(#soraRingOuter)"
            strokeWidth="1.75"
            strokeDasharray="110 26 32 18"
            strokeLinecap="round"
          />
          <circle cx="230" cy="16" r="4.5" fill="#2563EB" />
          <circle cx="444" cy="230" r="3.5" fill="#7C3AED" />
        </motion.svg>

        {/* 3. Mid Counter-Rotating Precision Conic Halo Ring */}
        <motion.svg
          viewBox="0 0 460 460"
          className="pointer-events-none absolute inset-0 h-full w-full"
          animate={{ rotate: -360 }}
          transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="soraRingMid" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.85" />
              <stop offset="45%" stopColor="#2563EB" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <circle
            cx="230"
            cy="230"
            r="188"
            fill="none"
            stroke="url(#soraRingMid)"
            strokeWidth="2.2"
            strokeDasharray="78 36 16 28"
            strokeLinecap="round"
          />
          <circle cx="42" cy="230" r="4" fill="#F59E0B" />
        </motion.svg>

        {/* 4. Sculpted Luminous Disc Pedestal behind Sora */}
        <motion.div
          animate={{ scale: [1, 1.025, 1] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute h-[79%] w-[79%] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 38% 24%, #1D4ED8 0%, #0F274F 54%, #0B162C 100%)',
            boxShadow:
              '0 28px 70px -18px rgba(11, 22, 44, 0.55), 0 0 48px -10px rgba(37, 99, 235, 0.45), inset 0 1px 1px rgba(255,255,255,0.28)',
          }}
        >
          {/* Rotating Luminous Rim Sweep */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
            className="absolute -inset-[2px] rounded-full p-[2px] opacity-85"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(37,99,235,0.05) 0deg, rgba(96,165,250,0.95) 80deg, rgba(167,139,250,0.9) 140deg, rgba(245,158,11,0.75) 185deg, rgba(37,99,235,0.05) 250deg, rgba(37,99,235,0.05) 360deg)',
              WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              maskComposite: 'exclude',
            }}
          />

          {/* Subtle Architectural Grid Shimmer inside the Disc */}
          <div
            className="absolute inset-0 rounded-full opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.55) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />
        </motion.div>

        {/* 5. Floating Constellation Light Particles */}
        {ORBIT_PARTICLES.map((p) => (
          <motion.span
            key={p.id}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full"
            style={{
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              backgroundColor: p.color,
              boxShadow: `0 0 14px ${p.color}`,
            }}
            animate={{
              y: [0, -16, 4, 0],
              opacity: [0.3, 0.95, 0.4, 0.3],
              scale: [0.85, 1.35, 0.9, 0.85],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}

        {/* 6. Sora Transparent Cutout — 3D Pop-Out Portrait with Weightless Levitation */}
        <motion.div
          style={{ x: portraitShiftX, y: portraitShiftY, transform: 'translateZ(36px)' }}
          initial={{ opacity: 0, y: 28, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-[10.5%] z-10 flex h-[89%] w-[79%] items-end justify-center overflow-hidden rounded-b-full"
        >
          <motion.div
            animate={{ y: [0, -7, 0] }}
            transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative flex h-full w-full items-end justify-center"
          >
            {!imgFailed ? (
              <img
                src={SORA_CUTOUT}
                alt="Portrait de Sora, ambassadrice de la plateforme universitaire SORA"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-[108%] w-[108%] max-w-none translate-x-1 translate-y-2.5 object-contain object-bottom drop-shadow-[0_22px_28px_rgba(11,22,44,0.45)]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-display text-4xl font-bold text-white">
                SORA
              </div>
            )}

            {/* Subtle luminous light sweep passing gracefully across the portrait */}
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-130%', '160%'] }}
              transition={{ duration: 4.5, repeat: Infinity, repeatDelay: 3.5, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent"
            />
          </motion.div>
        </motion.div>

        {/* 7. Orbiting Minimalist Academic Satellites (4 corner floaters with staggered physics) */}
        {[
          { icon: Layers, pos: 'left-0 top-[14%] sm:-left-2 sm:top-16', delay: 0, dy: -9 },
          { icon: NotebookPen, pos: 'right-0 top-[19%] sm:-right-2 sm:top-24', delay: 0.7, dy: 10 },
          { icon: FileText, pos: 'left-1 bottom-[14%] sm:left-0 sm:bottom-20', delay: 1.3, dy: 8 },
          { icon: BookOpen, pos: 'right-1 bottom-[11%] sm:right-0 sm:bottom-16', delay: 0.4, dy: -10 },
        ].map((sat, idx) => {
          const Icon = sat.icon;
          return (
            <motion.div
              key={idx}
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{
                opacity: 1,
                scale: 1,
                y: [0, sat.dy, 0],
              }}
              transition={{
                opacity: { duration: 0.5, delay: 0.35 + idx * 0.1 },
                scale: { duration: 0.5, delay: 0.35 + idx * 0.1 },
                y: { duration: 4.4 + idx * 0.6, delay: sat.delay, repeat: Infinity, ease: 'easeInOut' },
              }}
              className={`pointer-events-none absolute z-20 flex h-9 w-9 items-center justify-center rounded-xl border border-white/60 bg-white/90 text-[#0B162C] shadow-lg backdrop-blur-md dark:border-slate-700/80 dark:bg-[#0D1526]/90 dark:text-blue-400 sm:h-11 sm:w-11 sm:rounded-2xl ${sat.pos}`}
            >
              <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
