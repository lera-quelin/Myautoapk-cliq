import React, { useEffect, useRef } from 'react';

interface StarNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  rgb: string;
}

const STAR_PALETTE = [
  '226, 232, 240',
  '56, 189, 248',
  '167, 139, 250',
  '226, 232, 240',
  '34, 211, 238',
  '251, 191, 36',
];

export function AuroraConstellationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastDraw = 0;
    const pointer = { x: -9999, y: -9999, active: false };
    let stars: StarNode[] = [];

    const seedStars = () => {
      const count = Math.min(50, Math.max(24, Math.round((width * height) / 28000)));
      stars = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.32,
        vy: (Math.random() - 0.5) * 0.32,
        radius: 1 + Math.random() * 1.7,
        alpha: 0.42 + Math.random() * 0.5,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.025 + Math.random() * 0.03,
        rgb: STAR_PALETTE[i % STAR_PALETTE.length],
      }));
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedStars();
    };

    const drawFrame = (nowMs: number) => {
      if (!prefersReduced && lastDraw !== 0 && nowMs - lastDraw < 33) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }
      lastDraw = nowMs;

      ctx.clearRect(0, 0, width, height);

      // Subtle architectural horizon lines for depth
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
      ctx.lineWidth = 1;
      const horizonY = height * 0.78;
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const ratio = i / 4;
        const y = horizonY + ratio * ratio * (height - horizonY);
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      const linkDist = Math.min(150, Math.max(95, width * 0.11));
      const linkDistSq = linkDist * linkDist;

      ctx.lineWidth = 0.85;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!prefersReduced) {
          s.x += s.vx;
          s.y += s.vy;
          s.twinklePhase += s.twinkleSpeed;

          if (pointer.active) {
            const dx = pointer.x - s.x;
            const dy = pointer.y - s.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 180 * 180 && distSq > 4) {
              const pull = (1 - Math.sqrt(distSq) / 180) * 0.02;
              s.x += dx * pull;
              s.y += dy * pull;
            }
          }

          if (s.x < -12) s.x = width + 12;
          else if (s.x > width + 12) s.x = -12;
          if (s.y < -12) s.y = height + 12;
          else if (s.y > height + 12) s.y = -12;
        }

        for (let j = i + 1; j < stars.length; j++) {
          const o = stars[j];
          const dx = s.x - o.x;
          const dy = s.y - o.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < linkDistSq) {
            const strength = 1 - Math.sqrt(dSq) / linkDist;
            ctx.strokeStyle = `rgba(125, 211, 252, ${(strength * 0.22).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(o.x, o.y);
            ctx.stroke();
          }
        }

        if (pointer.active) {
          const pdx = pointer.x - s.x;
          const pdy = pointer.y - s.y;
          const pdSq = pdx * pdx + pdy * pdy;
          if (pdSq < 165 * 165) {
            const pStrength = 1 - Math.sqrt(pdSq) / 165;
            ctx.strokeStyle = `rgba(167, 139, 250, ${(pStrength * 0.42).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      for (const s of stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(s.twinklePhase);
        const alpha = s.alpha * twinkle;
        if (s.radius > 1.55) {
          ctx.fillStyle = `rgba(${s.rgb}, ${(alpha * 0.2).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.radius * 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${s.rgb}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    resize();
    drawFrame(performance.now());
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden bg-[#04060F]">
      {/* Pure GPU-composited picturesque aurora ribbons (zero main-thread gradient repaint) */}
      <div
        className="absolute -top-[28%] -left-[16%] h-[78vh] w-[72vw] rounded-full animate-hero-float-slow"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(124,58,237,0.34) 0%, rgba(56,189,248,0.16) 42%, transparent 72%)',
        }}
      />
      <div
        className="absolute -bottom-[26%] -right-[14%] h-[76vh] w-[70vw] rounded-full animate-hero-float-reverse"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(34,211,238,0.26) 0%, rgba(139,92,246,0.18) 44%, transparent 72%)',
        }}
      />
      <div
        className="absolute top-[18%] left-[28%] h-[52vh] w-[46vw] rounded-full animate-hero-float-slow"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(244,114,182,0.15) 0%, rgba(251,191,36,0.08) 46%, transparent 72%)',
        }}
      />

      {/* Crisp lightweight twinkling constellation network */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
