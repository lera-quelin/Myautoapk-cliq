import React from 'react';

const MICRO_DOTS = Array.from({ length: 12 }, (_, idx) => idx);

export function LeraShowcaseVisual() {
  return (
    <div
      className="relative mx-auto flex h-[132px] w-full items-center justify-center overflow-hidden rounded-2xl border border-black/[0.06] bg-white/50 px-2.5 backdrop-blur-sm dark:border-violet-400/20 dark:bg-[#141728]/85 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
      aria-label="Lera - Zafin'i Redy - Mitady vola madinika"
    >
      {/* Subtle FlowShape-style ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 left-1/2 h-24 w-44 -translate-x-1/2 rounded-full bg-amber-300/20 blur-2xl dark:bg-violet-500/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-8 left-1/2 h-20 w-40 -translate-x-1/2 rounded-full bg-sky-300/20 blur-2xl dark:bg-sky-400/20"
      />

      {/* Micro square coordinate dots (top-left & bottom-right geometric motif) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 top-2.5 grid grid-cols-4 gap-1 opacity-55 dark:opacity-75"
      >
        {MICRO_DOTS.map((idx) => (
          <span
            key={`tl-${idx}`}
            className={`h-1 w-1 rounded-[1px] border ${
              idx === 5
                ? 'border-rose-400 bg-rose-400/80'
                : 'border-zinc-400/50 dark:border-slate-500/60'
            }`}
          />
        ))}
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2.5 right-2.5 grid grid-cols-4 gap-1 opacity-55 dark:opacity-75"
      >
        {MICRO_DOTS.map((idx) => (
          <span
            key={`br-${idx}`}
            className={`h-1 w-1 rounded-[1px] border ${
              idx === 6
                ? 'border-sky-400 bg-sky-400/80'
                : 'border-zinc-400/50 dark:border-slate-500/60'
            }`}
          />
        ))}
      </div>

      {/* Concentric lightweight orbital SVG rings */}
      <svg
        viewBox="0 0 260 132"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="leraRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#F3C644" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="leraRingSoft" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FB7185" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#34D399" stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Crosshair guide hairlines */}
        <line
          x1="16"
          y1="66"
          x2="244"
          y2="66"
          stroke="currentColor"
          strokeWidth="0.6"
          strokeDasharray="2 4"
          className="text-zinc-400/35 dark:text-slate-500/35"
        />
        <line
          x1="130"
          y1="8"
          x2="130"
          y2="124"
          stroke="currentColor"
          strokeWidth="0.6"
          strokeDasharray="2 4"
          className="text-zinc-400/30 dark:text-slate-500/30"
        />

        {/* Outer rotating dashed orbit */}
        <g className="animate-orbit-cw" style={{ transformOrigin: '130px 66px' }}>
          <circle
            cx="130"
            cy="66"
            r="56"
            fill="none"
            stroke="url(#leraRingGrad)"
            strokeWidth="1.1"
            strokeDasharray="12 7 4 7"
          />
          <circle cx="186" cy="66" r="2.2" fill="#38BDF8" />
          <circle cx="74" cy="66" r="2" fill="#F3C644" />
        </g>

        {/* Inner counter-rotating orbit */}
        <g className="animate-orbit-ccw" style={{ transformOrigin: '130px 66px' }}>
          <circle
            cx="130"
            cy="66"
            r="43"
            fill="none"
            stroke="url(#leraRingSoft)"
            strokeWidth="1"
            strokeDasharray="8 6"
          />
          <circle cx="130" cy="23" r="1.8" fill="#A78BFA" />
          <circle cx="130" cy="109" r="1.8" fill="#34D399" />
        </g>
      </svg>

      {/* Orbiting & Floating Animated $ Dollar Symbols */}
      <span
        aria-hidden="true"
        className="animate-dollar-a pointer-events-none absolute left-3 bottom-2.5 flex h-6 w-6 items-center justify-center rounded-full border border-amber-400/40 bg-amber-300/20 font-mono text-xs font-bold text-amber-700 shadow-xs dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-[#F3C644]"
      >
        $
      </span>

      <span
        aria-hidden="true"
        className="animate-dollar-b pointer-events-none absolute right-3 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border border-sky-400/40 bg-sky-300/20 font-mono text-xs font-bold text-sky-700 shadow-xs dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-300"
        style={{ animationDelay: '0.5s' }}
      >
        $
      </span>

      <span
        aria-hidden="true"
        className="animate-dollar-c pointer-events-none absolute left-[15%] top-2 font-mono text-[13px] font-bold text-emerald-600 dark:text-emerald-400"
        style={{ animationDelay: '0.9s' }}
      >
        $
      </span>

      <span
        aria-hidden="true"
        className="animate-dollar-a pointer-events-none absolute right-[15%] bottom-2 font-mono text-[13px] font-bold text-violet-600 dark:text-violet-400"
        style={{ animationDelay: '1.3s' }}
      >
        $
      </span>

      <span
        aria-hidden="true"
        className="animate-dollar-b pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-amber-600/85 dark:text-amber-300/85"
        style={{ animationDelay: '1.7s' }}
      >
        $
      </span>

      <span
        aria-hidden="true"
        className="animate-dollar-c pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-rose-500/85 dark:text-rose-400/90"
        style={{ animationDelay: '0.25s' }}
      >
        $
      </span>

      {/* Central Frosted Typographic Crest (3 centered lines) */}
      <div className="relative z-10 flex max-w-[94%] flex-col items-center justify-center rounded-2xl border border-black/[0.08] bg-white/90 px-3.5 py-2.5 text-center shadow-[0_6px_22px_-8px_rgba(17,17,19,0.16)] backdrop-blur-md dark:border-white/15 dark:bg-[#191D31]/92 dark:shadow-[0_8px_28px_-6px_rgba(139,92,246,0.35)]">
        <div className="flex items-center justify-center gap-1.5 leading-tight">
          <span className="animate-dollar-c inline-block text-[12px]" aria-hidden="true">
            💪
          </span>
          <span className="animate-lera-shimmer bg-[linear-gradient(110deg,#111113_0%,#6D28D9_35%,#D97706_68%,#111113_100%)] dark:bg-[linear-gradient(110deg,#F8FAFC_0%,#38BDF8_32%,#A78BFA_64%,#F3C644_88%,#F8FAFC_100%)] bg-clip-text text-[12.5px] font-bold tracking-tight text-transparent">
            - Lera -
          </span>
          <span
            className="animate-dollar-c inline-block text-[12px]"
            style={{ animationDelay: '0.6s' }}
            aria-hidden="true"
          >
            💪
          </span>
        </div>

        <div className="mt-1 text-[11px] font-semibold tracking-wide text-zinc-700 dark:text-sky-200/95 leading-tight">
          Zafin&apos;i Redy
        </div>

        <div className="mt-1 flex items-center justify-center gap-1.5 leading-tight whitespace-nowrap">
          <span className="text-[11.5px]" aria-hidden="true">
            😁
          </span>
          <span className="font-mono text-[10.5px] font-semibold tracking-tight text-amber-700 dark:text-[#F3C644]">
            Mitady vola madinika
          </span>
          <span className="text-[11.5px]" aria-hidden="true">
            😁
          </span>
        </div>

        {/* Precision horizontal shimmer track */}
        <div
          aria-hidden="true"
          className="relative mt-2 h-[2px] w-28 overflow-hidden rounded-full bg-zinc-200 dark:bg-slate-700/80"
        >
          <div className="animate-scan-beam h-full w-12 rounded-full bg-[linear-gradient(90deg,transparent,#8B5CF6,#38BDF8,#F3C644,transparent)]" />
        </div>
      </div>
    </div>
  );
}
