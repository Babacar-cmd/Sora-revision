import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import {
  SENEGAL_INSTITUTIONS,
  type SenegaleseInstitution,
} from '../../../models/senegalInstitutionsModel';

/**
 * Bespoke heraldic vector crest crafted specifically for each Senegalese institution.
 */
function InstitutionCrest({
  institution,
  size = 56,
}: {
  institution: SenegaleseInstitution;
  size?: number;
}) {
  const uid = useId().replace(/:/g, '');
  const gid = (s: string) => `${institution.id}_${s}_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className="h-full w-full drop-shadow-[0_4px_10px_rgba(11,22,44,0.3)]"
    >
      <defs>
        <linearGradient id={gid('bg')} x1="12" y1="8" x2="108" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#09132A" />
          <stop offset="55%" stopColor={institution.accentFrom} />
          <stop offset="100%" stopColor={institution.accentTo} />
        </linearGradient>
        <linearGradient id={gid('gold')} x1="20" y1="14" x2="100" y2="106" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF3C7" />
          <stop offset="48%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id={gid('inner')} x1="24" y1="18" x2="96" y2="102" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B162C" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#0B162C" stopOpacity="0.62" />
        </linearGradient>
      </defs>

      <path
        d="M60 8 L104 24 V58 C104 85 84 103 60 113 C36 103 16 85 16 58 V24 L60 8 Z"
        fill={`url(#${gid('bg')})`}
        stroke={`url(#${gid('gold')})`}
        strokeWidth="3.2"
      />
      <path
        d="M60 15 L97 29 V57 C97 80 80 96 60 105 C40 96 23 80 23 57 V29 L60 15 Z"
        fill={`url(#${gid('inner')})`}
        stroke="#FFFFFF"
        strokeOpacity="0.18"
        strokeWidth="1.2"
      />

      {institution.id === 'ept' && (
        <g>
          <circle cx="60" cy="54" r="19" stroke={`url(#${gid('gold')})`} strokeWidth="4" strokeDasharray="7 4" />
          <circle cx="60" cy="54" r="10" stroke="#93C5FD" strokeWidth="2.5" />
          <path d="M60 28 L44 74 M60 28 L76 74 M48 62 H72" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="60" cy="28" r="3.5" fill="#FBBF24" />
        </g>
      )}

      {institution.id === 'ems' && (
        <g>
          <path d="M60 25 V86" stroke={`url(#${gid('gold')})`} strokeWidth="3.2" strokeLinecap="round" />
          <path
            d="M44 43 C44 35, 76 35, 76 45 C76 54, 46 54, 46 64 C46 72, 74 72, 74 80"
            stroke="#6EE7B7"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <path d="M40 36 C49 30, 56 32, 60 36 C64 32, 71 30, 80 36" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M60 20 L62.5 26 L69 26 L63.8 29.8 L65.8 36 L60 32.2 L54.2 36 L56.2 29.8 L51 26 L57.5 26 Z" fill="#FBBF24" />
        </g>
      )}

      {institution.id === 'esmt' && (
        <g>
          <circle cx="60" cy="58" r="20" stroke="#7DD3FC" strokeWidth="2.2" />
          <ellipse cx="60" cy="58" rx="10" ry="20" stroke="#7DD3FC" strokeWidth="1.8" />
          <path d="M40 58 H80" stroke="#7DD3FC" strokeWidth="1.8" />
          <path d="M48 36 C54 30, 66 30, 72 36" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M42 30 C51 21, 69 21, 78 30" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="60" cy="40" r="3.5" fill="#FFFFFF" />
        </g>
      )}

      {institution.id === 'pms' && (
        <g>
          <path d="M60 36 V79" stroke={`url(#${gid('gold')})`} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M46 47 L74 75 M74 47 L46 75" stroke="#FCA5A5" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M60 21 L63.5 31 L74 31 L65.5 37.2 L68.8 47 L60 41 L51.2 47 L54.5 37.2 L46 31 L56.5 31 Z" fill={`url(#${gid('gold')})`} />
          <path d="M36 66 C39 78, 48 85, 60 88 C72 85, 81 78, 84 66" stroke="#FDE68A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </g>
      )}

      {institution.id === 'estm' && (
        <g>
          <rect x="38" y="60" width="9" height="22" rx="2" fill="#5EEAD4" />
          <rect x="55.5" y="48" width="9" height="34" rx="2" fill="#FFFFFF" />
          <rect x="73" y="36" width="9" height="46" rx="2" fill={`url(#${gid('gold')})`} />
          <path d="M37 46 L58 34 L79 27" stroke="#93C5FD" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="79" cy="27" r="3.8" fill="#FBBF24" />
        </g>
      )}

      {institution.id === 'ucad' && (
        <g>
          <circle cx="60" cy="40" r="11" fill={`url(#${gid('gold')})`} />
          <path d="M60 22 V26 M44 29 L47 32 M76 29 L73 32 M38 40 H43 M77 40 H82" stroke="#FDE68A" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M34 55 C44 52, 54 54, 60 60 C66 54, 76 52, 86 55 V79 C76 76, 66 78, 60 84 C54 78, 44 76, 34 79 Z" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M60 60 V84" stroke="#B45309" strokeWidth="2.2" />
        </g>
      )}

      {institution.id === 'ugb' && (
        <g>
          <path d="M36 60 C42 40, 78 40, 84 60" stroke={`url(#${gid('gold')})`} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M44 60 V48 M60 60 V43 M76 60 V48" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M34 62 H86" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M34 72 C42 68, 50 76, 60 72 C70 68, 78 76, 86 72" stroke="#38BDF8" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <path d="M38 80 C46 77, 54 83, 60 80 C66 77, 74 83, 82 80" stroke="#6EE7B7" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <circle cx="60" cy="30" r="5" fill="#FBBF24" />
        </g>
      )}

      {institution.id === 'uadb' && (
        <g>
          <path d="M55 82 C56 70, 56 64, 54 56 L66 56 C64 64, 64 70, 65 82 Z" fill={`url(#${gid('gold')})`} />
          <path d="M60 56 C46 56, 37 49, 39 40 C41 32, 50 28, 60 29 C70 28, 79 32, 81 40 C83 49, 74 56, 60 56 Z" fill="#6EE7B7" fillOpacity="0.9" />
          <path d="M46 43 C52 38, 68 38, 74 43" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M36 83 C48 79, 72 79, 84 83" stroke="#A5B4FC" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </g>
      )}

      {institution.id === 'uasz' && (
        <g>
          <path d="M60 76 V42" stroke={`url(#${gid('gold')})`} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M60 44 C50 35, 40 37, 36 45" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <path d="M60 44 C70 35, 80 37, 84 45" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <path d="M60 44 C52 29, 44 27, 39 32" stroke="#34D399" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M60 44 C68 29, 76 27, 81 32" stroke="#34D399" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M38 73 C47 70, 55 72, 60 77 C65 72, 73 70, 82 73 V84 C73 81, 65 83, 60 88 C55 83, 47 81, 38 84 Z" fill="#FFFFFF" fillOpacity="0.92" />
          <circle cx="60" cy="25" r="4" fill="#FDE047" />
        </g>
      )}

      <text
        x="60"
        y="99"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="11.5"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
        letterSpacing="1.1"
      >
        {institution.acronym}
      </text>
    </svg>
  );
}

/**
 * Displays the official emblem of each Senegalese institution inside a crisp luminous
 * white medallion so every seal, crest, and wordmark stays sharp in both light and dark modes.
 */
function OfficialInstitutionLogo({
  institution,
  size,
  paddingClass = 'p-1',
  roundedClass = 'rounded-lg',
}: {
  institution: SenegaleseInstitution;
  size: number;
  paddingClass?: string;
  roundedClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <InstitutionCrest institution={institution} size={size} />;
  }

  return (
    <span
      className={`flex h-full w-full items-center justify-center overflow-hidden bg-white ${roundedClass} ${paddingClass} ring-1 ring-slate-200/85 shadow-[0_2px_8px_rgba(11,22,44,0.08)] dark:ring-white/20`}
    >
      <img
        src={institution.logoUrl}
        alt={`Logo officiel ${institution.name}`}
        width={size}
        height={size}
        loading="eager"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain select-none"
      />
    </span>
  );
}

const ROTATE_MS = 4800;

/**
 * Compact, splendid animated dedication crown displayed directly above Sora's portrait.
 * Cycles smoothly across all 9 Senegalese schools of excellence & public universities
 * with an interactive scrolling official logo ribbon and live spotlight tribute.
 */
export function SenegalExcellenceShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SENEGAL_INSTITUTIONS.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const active = SENEGAL_INSTITUTIONS[activeIndex];
  const marqueeItems = [...SENEGAL_INSTITUTIONS, ...SENEGAL_INSTITUTIONS];

  const goPrev = () =>
    setActiveIndex((prev) => (prev - 1 + SENEGAL_INSTITUTIONS.length) % SENEGAL_INSTITUTIONS.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % SENEGAL_INSTITUTIONS.length);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="w-full max-w-[540px] min-w-0"
    >
      {/* Subtle Tricolore Crown Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-1.5 w-8 shrink-0 overflow-hidden rounded-full sm:w-9" aria-hidden="true">
            <span className="w-1/3 bg-emerald-600" />
            <span className="w-1/3 bg-amber-400" />
            <span className="w-1/3 bg-red-600" />
          </span>
          <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400 sm:text-[10.5px] sm:tracking-[0.14em]">
            Dédicaces · Excellence au Sénégal
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Établissement précédent"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition-colors hover:border-blue-400 hover:text-[#0B162C] dark:border-slate-800 dark:text-slate-400 dark:hover:text-white sm:h-7 sm:w-7 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Établissement suivant"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition-colors hover:border-blue-400 hover:text-[#0B162C] dark:border-slate-800 dark:text-slate-400 dark:hover:text-white sm:h-7 sm:w-7 cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Continuous Animated Parade of the 9 Official Institutional Logos */}
      <div
        className="relative overflow-hidden py-1"
        style={{
          maskImage: 'linear-gradient(to right, transparent, black 9%, black 91%, transparent)',
          WebkitMaskImage: 'linear-gradient(to right, transparent, black 9%, black 91%, transparent)',
        }}
      >
        <motion.div
          className="flex w-max items-center gap-2.5"
          animate={{ x: ['0%', '-50%'] }}
          transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
        >
          {marqueeItems.map((inst, idx) => {
            const realIndex = idx % SENEGAL_INSTITUTIONS.length;
            const isSelected = realIndex === activeIndex;
            return (
              <motion.button
                key={`${inst.id}-${idx}`}
                type="button"
                whileHover={{ y: -2, scale: 1.04 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setActiveIndex(realIndex)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-blue-500/70 bg-blue-50/90 shadow-xs dark:border-blue-400/70 dark:bg-blue-950/60'
                    : 'border-slate-200/80 bg-[#F6F8FC]/90 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1526]/90 dark:hover:border-slate-700'
                }`}
              >
                <span className="h-8 w-8 shrink-0">
                  <OfficialInstitutionLogo
                    institution={inst}
                    size={32}
                    paddingClass="p-0.5"
                    roundedClass="rounded-lg"
                  />
                </span>
                <span className="text-left leading-tight">
                  <span className="block font-display text-[11px] font-bold text-[#0B162C] dark:text-white">
                    {inst.acronym}
                  </span>
                  <span className="block text-[9.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {inst.city}
                  </span>
                </span>
              </motion.button>
            );
          })}
        </motion.div>
      </div>

      {/* Live Animated Spotlight Tribute Card */}
      <div className="relative mt-2.5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-[0_14px_34px_-18px_rgba(11,22,44,0.22)] backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1629]/95 sm:p-3.5">
        {/* Institutional Ambient Aura */}
        <motion.div
          key={`glow-${active.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-2xl"
          style={{ background: active.glowRgba }}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex items-center gap-3 sm:gap-3.5"
          >
            {/* Animated Orbital Official Logo Medallion */}
            <div className="relative h-14 w-14 shrink-0 sm:h-16 sm:w-16">
              <motion.div
                aria-hidden="true"
                animate={{ rotate: 360 }}
                transition={{ duration: 9, repeat: Infinity, ease: 'linear' }}
                className="pointer-events-none absolute -inset-1.5 rounded-full opacity-90"
                style={{
                  background: `conic-gradient(from 0deg, ${active.accentFrom}, transparent 42%, ${active.accentTo}, transparent 82%, ${active.accentFrom})`,
                  maskImage: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                  WebkitMaskImage:
                    'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                }}
              />
              <motion.div
                initial={{ scale: 0.82, rotate: -6 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                className="relative h-14 w-14 overflow-hidden rounded-xl sm:h-16 sm:w-16 sm:rounded-2xl"
              >
                <OfficialInstitutionLogo
                  institution={active}
                  size={64}
                  paddingClass="p-1.5"
                  roundedClass="rounded-xl sm:rounded-2xl"
                />
                <motion.span
                  aria-hidden="true"
                  initial={{ x: '-160%' }}
                  animate={{ x: '220%' }}
                  transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute inset-y-[-25%] w-[55%] rotate-[22deg] bg-gradient-to-r from-transparent via-white/70 to-transparent"
                />
              </motion.div>
            </div>

            {/* Name + Dedication */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-medium text-blue-600 dark:text-sky-400">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {active.categoryLabel} · {active.city}
                </span>
              </div>
              <h3 className="mt-0.5 line-clamp-2 font-display text-[13px] font-bold leading-snug text-[#0B162C] dark:text-white sm:truncate sm:text-sm">
                {active.name} ({active.acronym})
              </h3>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-xs">
                {active.dedication}
              </p>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Subtle Progress Bar across the 9 Institutions */}
        <div className="relative z-10 mt-3 flex items-center gap-1">
          {SENEGAL_INSTITUTIONS.map((inst, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={inst.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Afficher la dédicace pour ${inst.name}`}
                className="group relative h-1 flex-1 overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-800 cursor-pointer"
              >
                {isCurrent && (
                  <motion.span
                    key={`progress-${active.id}-${paused ? 'p' : 'r'}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: paused ? 1 : 1 }}
                    transition={{ duration: paused ? 0.2 : ROTATE_MS / 1000, ease: 'linear' }}
                    style={{
                      transformOrigin: 'left center',
                      background: `linear-gradient(90deg, ${inst.accentFrom}, ${inst.accentTo})`,
                    }}
                    className="absolute inset-0 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
