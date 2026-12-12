import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../../lib/utils';

export interface SoraLogoProps {
  compact?: boolean;
  light?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: {
    box: 'h-8 w-8 rounded-[9px]',
    wordmark: 'text-base tracking-[0.16em]',
    gap: 'gap-2',
    star: 'h-2.5 w-2.5',
  },
  md: {
    box: 'h-9 w-9 rounded-[11px]',
    wordmark: 'text-[1.15rem] tracking-[0.18em]',
    gap: 'gap-2.5',
    star: 'h-3 w-3',
  },
  lg: {
    box: 'h-11 w-11 rounded-[13px]',
    wordmark: 'text-[1.3rem] tracking-[0.2em]',
    gap: 'gap-3',
    star: 'h-3.5 w-3.5',
  },
} as const;

export function SoraLogo({ compact = false, light = false, size = 'md', className }: SoraLogoProps) {
  const dims = SIZE_MAP[size];

  return (
    <motion.span
      initial="rest"
      whileHover="hover"
      animate="rest"
      className={cn('group relative inline-flex items-center whitespace-nowrap shrink-0 select-none', dims.gap, className)}
    >
      {/* Jewel Medallion Emblem */}
      <motion.span
        variants={{
          rest: { scale: 1, rotate: 0 },
          hover: { scale: 1.09, rotate: -3 },
        }}
        transition={{ type: 'spring', stiffness: 380, damping: 20 }}
        className={cn('relative inline-flex shrink-0 items-center justify-center', dims.box)}
      >
        {/* Ambient Volumetric Sapphire-Violet Halo */}
        <motion.span
          aria-hidden="true"
          variants={{
            rest: { opacity: 0.42, scale: 0.94 },
            hover: { opacity: 0.92, scale: 1.22 },
          }}
          transition={{ duration: 0.35 }}
          className="pointer-events-none absolute -inset-1 rounded-[32%] bg-gradient-to-tr from-blue-600/55 via-sky-400/45 to-violet-600/60 blur-[7px]"
        />

        {/* Crisp Squircle Crest Container */}
        <span
          className={cn(
            'relative block h-full w-full overflow-hidden bg-[#071126] ring-1 ring-white/25 shadow-[0_6px_18px_-4px_rgba(37,99,235,0.5)]',
            dims.box
          )}
        >
          <img
            src="/assets/sora_logo_emblem.png"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />

          {/* Subtle Specular Rim Highlight */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white/25 via-transparent to-violet-400/15"
          />

          {/* Live Breathing Glint on the Zenith North Star */}
          <motion.span
            aria-hidden="true"
            animate={{ opacity: [0.35, 1, 0.35], scale: [0.75, 1.3, 0.75] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            className={cn(
              'pointer-events-none absolute right-[10%] top-[8%] rounded-full bg-sky-100 blur-[2px] mix-blend-screen',
              dims.star
            )}
          />

          {/* Diagonal Liquid-Glass Sheen Sweep on Hover */}
          <motion.span
            aria-hidden="true"
            variants={{
              rest: { x: '-160%', opacity: 0 },
              hover: { x: '220%', opacity: 1 },
            }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-y-[-25%] w-[55%] rotate-[22deg] bg-gradient-to-r from-transparent via-white/45 to-transparent"
          />
        </span>
      </motion.span>

      {/* Bespoke Architectural Wordmark */}
      {!compact && (
        <span className="relative inline-flex flex-col">
          <span
            className={cn(
              'font-display font-extrabold leading-none transition-colors duration-200',
              dims.wordmark,
              light ? 'text-white' : 'text-[#0B162C] dark:text-white'
            )}
          >
            SOR
            <span className="bg-gradient-to-tr from-blue-600 via-sky-400 to-violet-500 bg-clip-text text-transparent">
              A
            </span>
          </span>
          {/* Subtle Hover Accent Bar */}
          <motion.span
            aria-hidden="true"
            variants={{
              rest: { scaleX: 0, opacity: 0 },
              hover: { scaleX: 1, opacity: 1 },
            }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="mt-0.5 block h-[2px] w-full rounded-full bg-gradient-to-r from-sky-400 via-blue-500 to-violet-500"
          />
        </span>
      )}
    </motion.span>
  );
}
