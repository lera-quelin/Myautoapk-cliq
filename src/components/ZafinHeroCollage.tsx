import React from 'react';
import { Check, Code2, Play, Settings, Share2 } from 'lucide-react';

interface ZafinHeroCollageProps {
  parallax: { x: number; y: number };
}

function DotGrid({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none grid grid-cols-5 gap-3 ${className ?? ''}`}
    >
      {Array.from({ length: 30 }).map((_, i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full border border-white/20 bg-white/[0.04]"
        />
      ))}
    </div>
  );
}

function TrafficDots() {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      <span className="h-2.5 w-2.5 rounded-full bg-[#FB7185]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#34D399]" />
    </div>
  );
}

export function ZafinHeroCollage({ parallax }: ZafinHeroCollageProps) {
  const tx = parallax.x;
  const ty = parallax.y;

  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-[650px] aspect-[1.06/1] sm:aspect-[1.12/1] select-none pointer-events-none"
      style={{
        transform: `perspective(1200px) rotateX(${ty * -2.8}deg) rotateY(${tx * 3.4}deg)`,
        transition: 'transform 260ms ease-out',
      }}
    >
      {/* Ambient violet-cyan glow behind the collage */}
      <div
        className="absolute inset-[10%] rounded-full"
        style={{
          background:
            'radial-gradient(circle at 48% 50%, rgba(124,58,237,0.34) 0%, rgba(34,211,238,0.14) 44%, transparent 72%)',
        }}
      />

      {/* Dot matrices (top-left & bottom-right like reference) */}
      <DotGrid className="absolute top-[5%] left-[12%] opacity-75" />
      <DotGrid className="hidden sm:grid absolute bottom-[12%] right-[6%] opacity-55" />

      {/* Circuit traces connecting floating cards */}
      <svg
        viewBox="0 0 640 560"
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id="traceCyanViolet" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="tracePinkCyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F472B6" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="donutSeg1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id="donutSeg2" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#C084FC" />
          </linearGradient>
        </defs>

        {/* Top-center glowing path */}
        <path
          d="M 418 76 V 32 H 508"
          fill="none"
          stroke="url(#traceCyanViolet)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="508" cy="32" r="4.5" fill="#22D3EE" />

        {/* Left </> connector */}
        <path
          d="M 102 204 V 242 Q 102 256 116 256 H 168"
          fill="none"
          stroke="url(#traceCyanViolet)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Lower-left connector */}
        <path
          d="M 116 332 V 396 H 198"
          fill="none"
          stroke="rgba(167,139,250,0.65)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="116" cy="332" r="3.5" fill="#A78BFA" />
        <path
          d="M 80 412 V 454 H 134"
          fill="none"
          stroke="rgba(139,92,246,0.55)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="80" cy="412" r="4" fill="#A78BFA" />

        {/* Right circuit branches */}
        <path
          d="M 556 176 H 592 V 230 H 566"
          fill="none"
          stroke="url(#traceCyanViolet)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="592" cy="176" r="3.5" fill="#22D3EE" />
        <path
          d="M 562 288 H 588 V 366 H 542"
          fill="none"
          stroke="rgba(56,189,248,0.65)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="588" cy="288" r="3.5" fill="#38BDF8" />

        {/* Bottom-right magenta line */}
        <path
          d="M 412 522 H 504"
          fill="none"
          stroke="url(#tracePinkCyan)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="412" cy="522" r="4.5" fill="#FB7185" />

        {/* Top-right segmented graphic arc with vector selection frame */}
        <g transform="translate(508, 42)">
          <rect
            x="-4"
            y="-4"
            width="102"
            height="92"
            fill="none"
            stroke="rgba(226,232,240,0.45)"
            strokeWidth="1.2"
          />
          <rect x="-8" y="-8" width="8" height="8" fill="#E2E8F0" />
          <rect x="94" y="-8" width="8" height="8" fill="#E2E8F0" />
          <rect x="-8" y="84" width="8" height="8" fill="#E2E8F0" />
          <rect x="94" y="84" width="8" height="8" fill="#E2E8F0" />
          <path
            d="M 20 14 A 40 40 0 0 1 78 24"
            fill="none"
            stroke="url(#donutSeg1)"
            strokeWidth="14"
            strokeLinecap="butt"
          />
          <path
            d="M 80 34 A 40 40 0 0 1 68 78"
            fill="none"
            stroke="url(#donutSeg2)"
            strokeWidth="14"
            strokeLinecap="butt"
          />
          <path
            d="M 56 82 A 40 40 0 0 1 20 70"
            fill="none"
            stroke="rgba(99,102,241,0.55)"
            strokeWidth="14"
          />
        </g>
      </svg>

      {/* Top glowing cloud icon */}
      <div
        className="absolute top-[1.5%] left-[44%] flex h-11 w-14 items-center justify-center animate-hero-float-slow"
        style={{ transform: `translate3d(${tx * 6}px, ${ty * 5}px, 0)` }}
      >
        <svg viewBox="0 0 64 44" className="h-10 w-14 drop-shadow-[0_0_16px_rgba(56,189,248,0.65)]">
          <defs>
            <linearGradient id="cloudIconGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          <path
            d="M18 38H48C54.6 38 60 32.8 60 26.4C60 20.4 55.4 15.5 49.5 14.9C47.7 7.6 41.1 2.2 33.2 2.2C24.2 2.2 16.9 9.2 16.4 18C10.5 18.8 6 23.8 6 29.8C6 34.4 9.8 38 14.6 38H18Z"
            fill="url(#cloudIconGrad)"
          />
        </svg>
      </div>

      {/* Main Central IDE Code Window */}
      <div className="absolute top-[14%] left-[21%] w-[52%] min-w-[215px] rounded-[22px] border border-white/15 bg-[linear-gradient(160deg,rgba(24,28,50,0.92)_0%,rgba(14,17,34,0.96)_100%)] shadow-[0_32px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#16192E]/95 px-4 py-2.5">
          <TrafficDots />
          <span className="font-mono text-[10px] text-slate-400">index.html</span>
        </div>

        <div className="flex items-center gap-2 border-b border-white/[0.06] bg-[#111427]/85 px-4 py-1.5 text-[10.5px] font-mono text-slate-200">
          <Code2 className="h-3 w-3 text-cyan-400" />
          <span>HTML</span>
        </div>

        <div className="px-3.5 py-3.5 font-mono text-[9.5px] sm:text-[10.5px] leading-[1.68] whitespace-nowrap overflow-hidden">
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">1</span>
            <span className="text-slate-500">&lt;!DOCTYPE html&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">2</span>
            <span className="text-sky-400">&lt;html</span>{' '}
            <span className="text-amber-300">lang</span>=<span className="text-emerald-300">&quot;fr&quot;</span>
            <span className="text-sky-400">&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">3</span>
            <span className="text-sky-400">&lt;head&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">4</span>
            <span className="pl-3 text-sky-400">&lt;meta</span>{' '}
            <span className="text-amber-300">charset</span>=<span className="text-emerald-300">&quot;utf-8&quot;</span>
            <span className="text-sky-400">&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">5</span>
            <span className="pl-3 text-sky-400">&lt;title&gt;</span>
            <span className="text-slate-100">Zafin&apos;i Redy</span>
            <span className="text-sky-400">&lt;/title&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">6</span>
            <span className="text-sky-400">&lt;/head&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">7</span>
            <span className="text-sky-400">&lt;body&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">8</span>
            <span className="pl-3 text-sky-400">&lt;h1&gt;</span>
            <span className="text-slate-100">Take off</span>
            <span className="text-sky-400">&lt;/h1&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">9</span>
            <span className="pl-3 text-sky-400">&lt;p&gt;</span>
            <span className="text-violet-200">Ketriketrika de tafa</span>
            <span className="text-sky-400">&lt;/p&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">10</span>
            <span className="pl-3 text-sky-400">&lt;app&gt;</span>
            <span className="text-cyan-300">Mitady vola</span>
            <span className="text-sky-400">&lt;/app&gt;</span>
            <span className="ml-0.5 inline-block h-2.5 w-[2px] align-middle bg-cyan-300 animate-pulse" />
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">11</span>
            <span className="text-sky-400">&lt;/body&gt;</span>
          </div>
          <div>
            <span className="mr-3 inline-block w-3.5 text-right text-slate-600">12</span>
            <span className="text-sky-400">&lt;/html&gt;</span>
          </div>
        </div>
        <div className="h-24 bg-gradient-to-b from-transparent to-[#0B0E20]/80" />
      </div>

      {/* Floating Tile Left: </> */}
      <div
        className="absolute top-[25%] left-[8.5%] flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-600 shadow-[0_0_28px_rgba(56,189,248,0.48)] animate-hero-float-reverse"
        style={{ transform: `translate3d(${tx * -10}px, ${ty * -8}px, 0)` }}
      >
        <span className="font-mono text-base sm:text-lg font-bold text-white">&lt;/&gt;</span>
      </div>

      {/* Top-Right Floating Card: 100% Circular Gauge */}
      <div
        className="absolute top-[15%] right-[4%] w-[28%] min-w-[126px] rounded-2xl border border-white/15 bg-[linear-gradient(155deg,rgba(24,29,56,0.92)_0%,rgba(14,17,36,0.95)_100%)] p-3 sm:p-4 text-center shadow-[0_20px_50px_rgba(0,0,0,0.58)] animate-hero-float-slow"
        style={{ transform: `translate3d(${tx * 12}px, ${ty * -9}px, 0)` }}
      >
        <div className="relative mx-auto flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
            <defs>
              <linearGradient id="ringReadyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="55%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#A855F7" />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="7"
            />
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="url(#ringReadyGrad)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray="251.2"
              strokeDashoffset="14"
              className="drop-shadow-[0_0_8px_rgba(56,189,248,0.55)]"
            />
          </svg>
          <span className="absolute font-mono text-lg sm:text-xl font-bold text-white tabular-nums">
            100%
          </span>
        </div>
        <div className="mt-2 font-mono text-[8.5px] sm:text-[9.5px] font-semibold uppercase tracking-[0.12em] text-slate-200 whitespace-nowrap">
          Prêt à décoller
        </div>
      </div>

      {/* Mid-Left Floating Card: Tech Stack */}
      <div
        className="absolute top-[39%] left-[2%] w-[26%] min-w-[122px] rounded-2xl border border-white/14 bg-[#14182E]/92 p-2.5 sm:p-3 shadow-[0_18px_45px_rgba(0,0,0,0.55)] animate-hero-float-slow"
        style={{ transform: `translate3d(${tx * -11}px, ${ty * 8}px, 0)` }}
      >
        <TrafficDots />
        <div className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] font-bold">
          <span className="text-sky-400">&lt;/&gt;</span>
          <span className="text-slate-500">/</span>
          <span className="h-3.5 w-3.5 rounded-full border-2 border-rose-400/80 border-t-transparent animate-orbit-cw" />
          <span className="text-slate-500">/</span>
          <span className="text-amber-300">&#123; &#125;</span>
        </div>
        <div className="mt-2 space-y-0.5 text-[9.5px] sm:text-[10px] leading-snug text-slate-300">
          <div>React · TypeScript</div>
          <div>Python · Android</div>
          <div className="text-slate-400">Runs &amp; Télémétrie</div>
        </div>
      </div>

      {/* Mid-Right Floating Card: Waveform Live */}
      <div
        className="absolute top-[49%] right-[2%] w-[28%] min-w-[128px] rounded-2xl border border-white/14 bg-[linear-gradient(155deg,rgba(24,29,56,0.92)_0%,rgba(14,17,36,0.95)_100%)] p-3 shadow-[0_18px_45px_rgba(0,0,0,0.58)] animate-hero-float-reverse"
        style={{ transform: `translate3d(${tx * 11}px, ${ty * 7}px, 0)` }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[8.5px] sm:text-[9.5px] font-semibold tracking-wider text-slate-200 whitespace-nowrap">
          <Play className="h-2.5 w-2.5 fill-cyan-400 text-cyan-400" />
          <span>SUIVI EN DIRECT</span>
        </div>
        <div className="mt-2 h-9 w-full overflow-hidden rounded-lg bg-white/[0.03]">
          <svg viewBox="0 0 240 40" className="h-full w-[200%] animate-wave-glide">
            <defs>
              <linearGradient id="waveAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 32 Q 15 10, 30 22 T 60 18 T 90 26 T 120 12 T 150 24 T 180 14 T 210 26 T 240 20 L 240 40 L 0 40 Z"
              fill="url(#waveAreaGrad)"
            />
            <path
              d="M0 32 Q 15 10, 30 22 T 60 18 T 90 26 T 120 12 T 150 24 T 180 14 T 210 26 T 240 20"
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M0 28 Q 20 18, 40 26 T 80 22 T 120 20 T 160 28 T 200 18 T 240 24"
              fill="none"
              stroke="#A78BFA"
              strokeWidth="1.6"
              strokeOpacity="0.85"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Bottom-Left Floating Card: Python Code Window */}
      <div
        className="absolute bottom-[9%] left-[9%] w-[41%] min-w-[180px] rounded-2xl border border-white/14 bg-[linear-gradient(155deg,rgba(24,29,56,0.94)_0%,rgba(13,16,32,0.96)_100%)] shadow-[0_24px_55px_rgba(0,0,0,0.62)] overflow-hidden animate-hero-float-reverse"
        style={{ transform: `translate3d(${tx * -9}px, ${ty * 10}px, 0)` }}
      >
        <div className="border-b border-white/[0.08] bg-[#171B32]/95 px-3.5 py-2">
          <TrafficDots />
        </div>
        <div className="px-3.5 py-3 font-mono text-[9px] sm:text-[10px] leading-[1.6] whitespace-nowrap overflow-hidden">
          <div>
            <span className="text-sky-400">def</span>{' '}
            <span className="text-cyan-200">decoller</span>
            <span className="text-slate-300">(idees):</span>
          </div>
          <div className="pl-3">
            <span className="text-violet-300">for</span>{' '}
            <span className="text-slate-200">etape</span>{' '}
            <span className="text-violet-300">in</span>{' '}
            <span className="text-slate-200">idees:</span>
          </div>
          <div className="pl-6">
            <span className="text-sky-300">print</span>
            <span className="text-slate-300">(</span>
            <span className="text-emerald-300">&quot;Go :&quot;</span>
            <span className="text-slate-300">, etape)</span>
          </div>
          <div className="pl-3">
            <span className="text-violet-300">return</span>{' '}
            <span className="text-emerald-300">&quot;Prêt !&quot;</span>
          </div>
          <div className="mt-1.5 text-slate-300">
            decoller([<span className="text-amber-300">&quot;Shorts&quot;</span>,{' '}
            <span className="text-amber-300">&quot;Feed&quot;</span>])
          </div>
        </div>
      </div>

      {/* Bottom-Right Floating Card: Synchro Active */}
      <div
        className="absolute bottom-[17%] right-[9%] w-[36%] min-w-[162px] rounded-2xl border border-white/14 bg-[linear-gradient(155deg,rgba(24,29,56,0.94)_0%,rgba(14,17,36,0.96)_100%)] p-3 shadow-[0_20px_50px_rgba(0,0,0,0.6)] animate-hero-float-slow"
        style={{ transform: `translate3d(${tx * 9}px, ${ty * 8}px, 0)` }}
      >
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-[#07131A]">
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </span>
          <span className="font-mono text-[9px] sm:text-[10px] font-semibold tracking-wider text-slate-100">
            SYNCHRO ACTIVE
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full w-[86%] rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 shadow-[0_0_12px_rgba(52,211,153,0.6)]" />
        </div>
      </div>

      {/* Floating Tile Right: Settings Gear */}
      <div
        className="hidden sm:flex absolute bottom-[25%] right-[-2%] h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-500 to-violet-600 shadow-[0_0_28px_rgba(139,92,246,0.52)]"
        style={{ transform: `translate3d(${tx * 13}px, ${ty * 5}px, 0)` }}
      >
        <Settings className="h-6 w-6 text-white animate-orbit-cw" />
      </div>

      {/* Floating Tile Bottom-Right: Share Network */}
      <div
        className="hidden sm:flex absolute bottom-[3%] right-[4%] h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 via-violet-500 to-sky-400 shadow-[0_0_28px_rgba(217,70,239,0.48)] animate-hero-float-reverse"
        style={{ transform: `translate3d(${tx * 8}px, ${ty * 11}px, 0)` }}
      >
        <Share2 className="h-5 w-5 text-white" />
      </div>
    </div>
  );
}
