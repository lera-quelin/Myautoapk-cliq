import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Delete,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AuroraConstellationCanvas } from './AuroraConstellationCanvas';
import { ZafinHeroCollage } from './ZafinHeroCollage';

export type PinGateMode = 'loading' | 'setup' | 'unlock' | 'error';

interface CoverPinGateProps {
  mode: PinGateMode;
  source: 'env' | 'setup' | 'none';
  onRetryStatus: () => void;
  onUnlocked: (token: string, source: 'env' | 'setup') => void;
}

const PIN_LENGTH = 6;
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const HERO_NAV_ITEMS = ['OBSERVABILITÉ', 'AUTOMATISATION', 'JOURNAUX', 'OBJECTIFS'];

/** Sculpted cyan-violet-blue folded Z ribbon logo mark (recreated in pure vector SVG) */
function ZafinRibbonLogo() {
  return (
    <svg viewBox="0 0 44 44" className="h-9 w-9 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="zRibbonTop" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id="zRibbonDiag" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <linearGradient id="zRibbonBot" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>
      </defs>
      {/* Top fold */}
      <path d="M7 9H35L28 17H7Z" fill="url(#zRibbonTop)" />
      {/* Diagonal ribbon */}
      <path d="M35 9L17 35H8L26 9Z" fill="url(#zRibbonDiag)" />
      {/* Bottom fold */}
      <path d="M8 35H37L37 27H17Z" fill="url(#zRibbonBot)" />
    </svg>
  );
}

/** Sculpted neon rocket icon matching the reference hero headline */
function TakeOffRocket() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="inline-block h-[0.95em] w-[0.95em] ml-2 -mt-2 align-middle drop-shadow-[0_0_20px_rgba(139,92,246,0.55)] animate-hero-float-slow"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rocketBody" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#E0F2FE" />
        </linearGradient>
        <linearGradient id="rocketFin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id="rocketFlame" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#FB923C" />
          <stop offset="100%" stopColor="#F43F5E" />
        </linearGradient>
      </defs>

      <g transform="rotate(42 32 32)">
        {/* Flickering flame */}
        <path
          d="M27 45 L32 61 L37 45 Z"
          fill="url(#rocketFlame)"
          className="animate-thruster"
        />
        {/* Fins */}
        <path d="M23 36 L14 45 L24 44 Z" fill="url(#rocketFin)" />
        <path d="M41 36 L50 45 L40 44 Z" fill="url(#rocketFin)" />
        {/* Fuselage */}
        <path
          d="M32 6 C41 14 43 28 41 44 L23 44 C21 28 23 14 32 6 Z"
          fill="url(#rocketBody)"
        />
        {/* Porthole */}
        <circle cx="32" cy="24" r="5" fill="#0F172A" stroke="#E0F2FE" strokeWidth="2" />
        <circle cx="30.5" cy="22.5" r="1.4" fill="#38BDF8" />
      </g>
    </svg>
  );
}

export function CoverPinGate({
  mode,
  source,
  onRetryStatus,
  onUnlocked,
}: CoverPinGateProps) {
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [setupStep, setSetupStep] = useState<'create' | 'confirm'>('create');
  const [firstPin, setFirstPin] = useState('');
  const [digits, setDigits] = useState('');
  const [revealDigits, setRevealDigits] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unlockedFlash, setUnlockedFlash] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [shake, setShake] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [spotlight, setSpotlight] = useState({ x: 180, y: 120, active: false });
  const hiddenInputRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const isSetup = mode === 'setup';
  const isDisabled =
    submitting || unlockedFlash || cooldownSec > 0 || mode === 'loading' || mode === 'error';

  useEffect(() => {
    setSetupStep('create');
    setFirstPin('');
    setDigits('');
    setErrorMsg(null);
    setUnlockedFlash(false);
  }, [mode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (pinModalOpen && (mode === 'setup' || mode === 'unlock')) {
      window.setTimeout(() => hiddenInputRef.current?.focus(), 60);
    }
  }, [pinModalOpen, mode, setupStep]);

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    setParallax({ x: nx, y: ny });

    const rect = cardRef.current?.getBoundingClientRect();
    if (rect) {
      setSpotlight({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true,
      });
    }
  }, []);

  const triggerShake = useCallback(() => {
    setShake(true);
    window.setTimeout(() => setShake(false), 460);
  }, []);

  const openPinVault = useCallback(() => {
    setErrorMsg(null);
    setPinModalOpen(true);
  }, []);

  const closePinVault = useCallback(() => {
    if (submitting || unlockedFlash) return;
    setPinModalOpen(false);
  }, [submitting, unlockedFlash]);

  const finishUnlockWithFlourish = useCallback(
    (token: string, resolvedSource: 'env' | 'setup') => {
      setUnlockedFlash(true);
      window.setTimeout(() => {
        onUnlocked(token, resolvedSource);
      }, 380);
    },
    [onUnlocked]
  );

  const submitVerify = useCallback(
    async (pinValue: string) => {
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const resp = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ pin: pinValue }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          token?: string;
          source?: 'env' | 'setup';
          error?: string;
          retryAfterSec?: number;
          setupRequired?: boolean;
        };
        if (resp.ok && typeof data.token === 'string') {
          setDigits('');
          finishUnlockWithFlourish(
            data.token,
            data.source ?? (source === 'env' ? 'env' : 'setup')
          );
          return;
        }
        if (data.setupRequired) {
          onRetryStatus();
          return;
        }
        if (resp.status === 429 && typeof data.retryAfterSec === 'number') {
          setCooldownSec(data.retryAfterSec);
        }
        setErrorMsg(data.error || 'Code PIN incorrect.');
        setDigits('');
        triggerShake();
      } catch {
        setErrorMsg('Serveur inaccessible. Vérifiez votre connexion et réessayez.');
        setDigits('');
        triggerShake();
      } finally {
        setSubmitting(false);
      }
    },
    [finishUnlockWithFlourish, onRetryStatus, source, triggerShake]
  );

  const submitSetup = useCallback(
    async (pinValue: string, confirmValue: string) => {
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const resp = await fetch('/api/auth/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ pin: pinValue, confirmPin: confirmValue }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          token?: string;
          error?: string;
          retryAfterSec?: number;
        };
        if (resp.ok && typeof data.token === 'string') {
          setDigits('');
          setFirstPin('');
          finishUnlockWithFlourish(data.token, 'setup');
          return;
        }
        if (resp.status === 409) {
          onRetryStatus();
          return;
        }
        if (resp.status === 429 && typeof data.retryAfterSec === 'number') {
          setCooldownSec(data.retryAfterSec);
        }
        setErrorMsg(data.error || "Impossible d'enregistrer ce code PIN.");
        setSetupStep('create');
        setFirstPin('');
        setDigits('');
        triggerShake();
      } catch {
        setErrorMsg('Serveur inaccessible. Veuillez réessayer.');
        setDigits('');
        triggerShake();
      } finally {
        setSubmitting(false);
      }
    },
    [finishUnlockWithFlourish, onRetryStatus, triggerShake]
  );

  const handleCompletePin = useCallback(
    (completed: string) => {
      if (isSetup) {
        if (setupStep === 'create') {
          setFirstPin(completed);
          setDigits('');
          setErrorMsg(null);
          setSetupStep('confirm');
        } else {
          if (completed !== firstPin) {
            setErrorMsg('Les deux codes PIN ne correspondent pas. Recommencez la confirmation.');
            setDigits('');
            triggerShake();
            return;
          }
          void submitSetup(firstPin, completed);
        }
      } else {
        void submitVerify(completed);
      }
    },
    [firstPin, isSetup, setupStep, submitSetup, submitVerify, triggerShake]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (isDisabled || !/^\d$/.test(digit)) return;
      setErrorMsg(null);
      setDigits((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          window.setTimeout(() => handleCompletePin(next), 95);
        }
        return next;
      });
    },
    [handleCompletePin, isDisabled]
  );

  const removeDigit = useCallback(() => {
    if (isDisabled) return;
    setErrorMsg(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [isDisabled]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pinModalOpen) {
        closePinVault();
        return;
      }
      if (mode !== 'setup' && mode !== 'unlock') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target !== hiddenInputRef.current &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        if (!pinModalOpen) {
          setPinModalOpen(true);
        }
        appendDigit(e.key);
      } else if (e.key === 'Backspace' && pinModalOpen) {
        e.preventDefault();
        removeDigit();
      } else if (e.key === 'Enter' && pinModalOpen && digits.length === PIN_LENGTH && !isDisabled) {
        e.preventDefault();
        handleCompletePin(digits);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, closePinVault, digits, handleCompletePin, isDisabled, mode, pinModalOpen, removeDigit]);

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, PIN_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    if (isDisabled) return;
    setErrorMsg(null);
    setDigits(pasted);
    if (pasted.length === PIN_LENGTH) {
      window.setTimeout(() => handleCompletePin(pasted), 95);
    }
  };

  const modalTitle = unlockedFlash
    ? 'Accès autorisé'
    : mode === 'loading'
      ? 'Vérification…'
      : mode === 'error'
        ? 'Connexion requise'
        : isSetup
          ? setupStep === 'create'
            ? 'Créer votre code PIN'
            : 'Confirmer le code PIN'
          : 'Déverrouiller l’espace';

  const modalSubtitle = unlockedFlash
    ? 'Ouverture de votre tableau de bord…'
    : mode === 'loading'
      ? 'Préparation de la session sécurisée…'
      : mode === 'error'
        ? 'Impossible de joindre le serveur pour le moment.'
        : isSetup
          ? setupStep === 'create'
            ? 'Premier lancement : choisissez un code à 6 chiffres.'
            : 'Saisissez une seconde fois vos 6 chiffres pour confirmer.'
          : 'Saisissez votre code PIN à 6 chiffres pour continuer.';

  return (
    <div
      onPointerMove={handleStagePointerMove}
      onPointerLeave={() => setSpotlight((prev) => ({ ...prev, active: false }))}
      className="relative min-h-screen w-full overflow-x-clip bg-[#060814] text-white flex flex-col"
    >
      {/* Interactive animated aurora + constellation sky */}
      <AuroraConstellationCanvas />

      {/* Top Navigation Bar matching the reference silhouette with our own copy */}
      <header className="relative z-10 w-full max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-14 pt-6 sm:pt-8 pb-4 flex items-center justify-between gap-4 animate-cover-reveal-1">
        <div className="flex items-center gap-5 lg:gap-7 min-w-0">
          <div className="flex items-center gap-3 shrink-0">
            <ZafinRibbonLogo />
            <div className="leading-[1.08] font-bold tracking-[0.04em] text-sm sm:text-[15px] text-white">
              <div>ZAFIN&apos;I</div>
              <div>REDY</div>
            </div>
          </div>

          <span className="hidden md:block h-7 w-px bg-white/20" aria-hidden="true" />

          <nav aria-label="Sections du tableau de bord" className="hidden md:flex items-center gap-6 lg:gap-8">
            {HERO_NAV_ITEMS.map((label) => (
              <button
                key={label}
                type="button"
                onClick={openPinVault}
                className="text-xs lg:text-[13px] font-medium tracking-[0.09em] text-slate-300/90 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={openPinVault}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white hover:border-cyan-400/50 hover:bg-cyan-400/12 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Lock className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
          <span>Ouvrir</span>
        </button>
      </header>

      {/* Main Full-Bleed Hero Stage (recreating the reference 2-column layout in real live HTML/SVG) */}
      <main className="relative z-10 flex-1 w-full max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-14 pb-12 pt-4 lg:pt-2 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-8">
        {/* Left Hero Typography & Actions */}
        <section
          aria-label="Présentation Zafin'i Redy"
          className="w-full lg:w-[46%] xl:w-[44%] flex flex-col items-start text-left"
        >
          <p className="font-mono text-xs sm:text-[13px] uppercase tracking-[0.18em] text-slate-300/90 animate-cover-reveal-1">
            SUIVI • AUTOMATISATION • OBJECTIFS
          </p>

          <h1 className="mt-4 sm:mt-5 text-[46px] sm:text-[60px] lg:text-[64px] xl:text-[74px] font-bold tracking-[-0.03em] leading-[1.03] text-white animate-cover-reveal-2">
            <span className="block">Zafin&apos;i Redy</span>
            <span className="mt-1 flex items-center flex-wrap">
              <span className="bg-gradient-to-r from-[#22D3EE] via-[#60A5FA] to-[#A855F7] bg-clip-text text-transparent animate-cover-gradient">
                take off
              </span>
              <TakeOffRocket />
            </span>
          </h1>

          <div className="mt-6 sm:mt-7 animate-cover-reveal-3">
            <p className="text-[28px] sm:text-[34px] xl:text-[38px] font-bold tracking-[-0.02em] leading-tight text-white">
              Ketriketrika de tafa
            </p>
            <p className="mt-2.5 text-xs sm:text-[13.5px] font-medium uppercase tracking-[0.08em] text-slate-300/80 max-w-md leading-relaxed">
              MITADY VOLA MADINIKA • TABLEAU DE BORD EN DIRECT
            </p>
          </div>

          <div className="mt-8 sm:mt-9 flex flex-wrap items-center gap-5 animate-cover-reveal-3">
            <button
              type="button"
              onClick={openPinVault}
              className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#22D3EE] via-[#6366F1] to-[#9333EA] px-7 py-3.5 text-sm font-semibold tracking-wide text-white shadow-[0_0_32px_rgba(56,189,248,0.38),0_0_44px_rgba(147,51,234,0.32)] hover:shadow-[0_0_42px_rgba(56,189,248,0.55),0_0_56px_rgba(147,51,234,0.45)] hover:scale-[1.03] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <span>Accéder au dashboard</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={openPinVault}
              className="inline-flex items-center gap-2 font-mono text-sm font-medium tracking-[0.08em] text-slate-200 hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="text-slate-500">[</span>
              <Lock className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              <span>ENTRER</span>
              <span className="text-slate-500">]</span>
            </button>
          </div>
        </section>

        {/* Right Hero Signature Layered Code & Telemetry Collage */}
        <section
          aria-label="Illustration animée de l'atelier de code et suivi en direct"
          className="w-full lg:w-[54%] xl:w-[56%] flex items-center justify-center animate-cover-reveal-2"
        >
          <ZafinHeroCollage parallax={parallax} />
        </section>
      </main>

      {/* Interactive 6-digit PIN Vault Modal Overlay */}
      {pinModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-vault-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePinVault();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
        >
          <div
            ref={cardRef}
            className="relative w-full max-w-[392px] rounded-[28px] p-[1.5px] pin-vault-rim shadow-[0_32px_95px_rgba(0,0,0,0.8)] animate-cover-reveal-1"
          >
            {unlockedFlash && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[28px] bg-gradient-to-tr from-cyan-400/50 via-emerald-400/40 to-violet-500/40 animate-unlock-bloom"
              />
            )}

            <div className="relative overflow-hidden rounded-[26.5px] bg-[#0B0F1F]/96 p-6 sm:p-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: spotlight.active ? 1 : 0,
                  background: `radial-gradient(280px circle at ${spotlight.x}px ${spotlight.y}px, rgba(56, 189, 248, 0.14), transparent 65%)`,
                }}
              />

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closePinVault();
                }}
                aria-label="Fermer la fenêtre de code PIN"
                className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="relative flex flex-col items-center text-center">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-all duration-300 ${
                    unlockedFlash
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 shadow-[0_0_28px_rgba(52,211,153,0.45)] scale-105'
                      : 'border-white/12 bg-gradient-to-br from-violet-500/25 via-indigo-500/20 to-cyan-400/25 text-cyan-300 shadow-[0_0_24px_rgba(56,189,248,0.22)]'
                  }`}
                >
                  {unlockedFlash ? (
                    <Check className="h-6 w-6" aria-hidden="true" />
                  ) : isSetup ? (
                    <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                  ) : (
                    <Lock className="h-6 w-6" aria-hidden="true" />
                  )}
                </div>

                <h2
                  id="pin-vault-title"
                  className="mt-4 text-xl font-semibold tracking-tight text-white"
                >
                  {modalTitle}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400 max-w-[300px]">
                  {modalSubtitle}
                </p>

                {isSetup && !unlockedFlash && (
                  <div className="mt-3 flex items-center gap-2" aria-label="Étape de configuration">
                    <span
                      className={`h-1.5 w-8 rounded-full transition-colors ${
                        setupStep === 'create' ? 'bg-cyan-400' : 'bg-emerald-400'
                      }`}
                    />
                    <span
                      className={`h-1.5 w-8 rounded-full transition-colors ${
                        setupStep === 'confirm' ? 'bg-cyan-400' : 'bg-white/15'
                      }`}
                    />
                  </div>
                )}
              </div>

              {mode === 'loading' ? (
                <div className="relative my-10 flex flex-col items-center justify-center gap-3 text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin text-cyan-400" aria-hidden="true" />
                  <span className="text-xs">Chargement…</span>
                </div>
              ) : mode === 'error' ? (
                <div className="relative mt-6 space-y-4">
                  <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-center text-xs text-amber-200">
                    Vérifiez que le serveur est actif puis réessayez.
                  </p>
                  <button
                    type="button"
                    onClick={onRetryStatus}
                    className="w-full rounded-full bg-gradient-to-r from-violet-600 to-cyan-500 py-2.5 text-sm font-medium text-white hover:from-violet-500 hover:to-cyan-400 transition-all cursor-pointer"
                  >
                    Réessayer
                  </button>
                </div>
              ) : (
                <div className="relative mt-6">
                  <input
                    ref={hiddenInputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={PIN_LENGTH}
                    value={digits}
                    onPaste={handlePaste}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
                      setErrorMsg(null);
                      setDigits(cleaned);
                      if (cleaned.length === PIN_LENGTH && !isDisabled) {
                        window.setTimeout(() => handleCompletePin(cleaned), 95);
                      }
                    }}
                    disabled={isDisabled}
                    aria-label="Code PIN à 6 chiffres"
                    className="sr-only"
                  />

                  <div
                    onClick={() => hiddenInputRef.current?.focus()}
                    className={`flex items-center justify-center gap-2.5 cursor-text ${
                      shake ? 'animate-pin-shake' : ''
                    }`}
                  >
                    {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
                      const ch = digits[idx];
                      const isFilled = ch !== undefined;
                      const isCurrent = idx === digits.length && !isDisabled;
                      return (
                        <div
                          key={`${idx}-${isFilled ? 'f' : 'e'}`}
                          className={`flex h-12 w-11 items-center justify-center rounded-xl border font-mono text-lg font-bold transition-all ${
                            unlockedFlash
                              ? 'border-emerald-400/75 bg-emerald-400/18 text-emerald-200 shadow-[0_0_18px_rgba(52,211,153,0.35)]'
                              : isFilled
                                ? 'border-cyan-400/75 bg-cyan-400/14 text-white shadow-[0_0_18px_rgba(56,189,248,0.28)] animate-pin-pop'
                                : isCurrent
                                  ? 'border-violet-400/80 bg-white/[0.06] shadow-[0_0_14px_rgba(139,92,246,0.25)]'
                                  : 'border-white/12 bg-white/[0.03] text-slate-500'
                          }`}
                        >
                          {isFilled ? (
                            revealDigits ? (
                              <span>{ch}</span>
                            ) : (
                              <span className="h-2.5 w-2.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                            )
                          ) : unlockedFlash ? (
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
                          ) : isCurrent ? (
                            <span className="h-4 w-[2px] rounded-full bg-violet-400/85 animate-pulse" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex min-h-[26px] items-center justify-between gap-2 px-1">
                    {isSetup && setupStep === 'confirm' && !unlockedFlash ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSetupStep('create');
                          setFirstPin('');
                          setDigits('');
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                        <span>Modifier</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {cooldownSec > 0
                          ? `Blocage : ${cooldownSec} s`
                          : unlockedFlash
                            ? 'Vérifié'
                            : `${digits.length}/6`}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setRevealDigits((v) => !v)}
                      aria-label={revealDigits ? 'Masquer les chiffres' : 'Afficher les chiffres'}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                    >
                      {revealDigits ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Masquer</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Afficher</span>
                        </>
                      )}
                    </button>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="mt-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-center text-[11.5px] text-rose-200"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2.5" role="group" aria-label="Clavier numérique">
                    {KEYPAD_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => appendDigit(key)}
                        className="flex h-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.045] font-mono text-lg font-semibold text-white hover:border-cyan-400/50 hover:bg-cyan-400/[0.08] hover:shadow-[0_0_16px_rgba(56,189,248,0.16)] active:scale-95 disabled:opacity-40 transition-all cursor-pointer select-none"
                      >
                        {key}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={isDisabled || digits.length === 0}
                      onClick={removeDigit}
                      aria-label="Effacer le dernier chiffre"
                      className="flex h-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.025] text-slate-300 hover:border-white/25 hover:bg-white/[0.08] active:scale-95 disabled:opacity-35 transition-all cursor-pointer"
                    >
                      <Delete className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={() => appendDigit('0')}
                      className="flex h-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.045] font-mono text-lg font-semibold text-white hover:border-cyan-400/50 hover:bg-cyan-400/[0.08] hover:shadow-[0_0_16px_rgba(56,189,248,0.16)] active:scale-95 disabled:opacity-40 transition-all cursor-pointer select-none"
                    >
                      0
                    </button>

                    <button
                      type="button"
                      disabled={isDisabled || digits.length !== PIN_LENGTH}
                      onClick={() => handleCompletePin(digits)}
                      aria-label={isSetup && setupStep === 'create' ? 'Continuer' : 'Valider le code PIN'}
                      className="flex h-12 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow-[0_6px_20px_-4px_rgba(56,189,248,0.5)] hover:from-violet-500 hover:to-cyan-400 active:scale-95 disabled:opacity-35 disabled:shadow-none transition-all cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : unlockedFlash ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <p className="mt-4 text-center text-[10.5px] text-slate-500">
                    {source === 'env'
                      ? 'Protégé par le secret serveur configuré.'
                      : isSetup
                        ? 'Code chiffré côté serveur pour les prochaines connexions.'
                        : 'Saisissez au clavier ou utilisez le pavé numérique.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
