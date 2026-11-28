'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';

/* ── Flat-Solid MyMobPay Geometric Mark ─────────────────────── */
export function MyMobPayFlatMark({ className = 'w-8 h-8' }) {
  return (
    <span className={`${className} rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center p-1 shrink-0`}>
      <svg className="w-full h-full overflow-visible" viewBox="115 225 790 530" fill="none" aria-label="MyMobPay Logo">
        <path d="M 470 575 L 555 340 C 585 260, 680 260, 710 340 L 625 575 C 595 655, 500 655, 470 575 Z" fill="#EA580C" />
        <path d="M 310 340 L 395 575 C 425 655, 520 655, 550 575 L 465 340 C 435 260, 340 260, 310 340 Z" fill="#1E40AF" />
        <path d="M 168 645 L 290 340 C 320 260, 425 260, 455 340 L 332 645 C 308 725, 192 725, 168 645 Z" fill="#0F2BFF" />
        <path d="M 565 340 C 595 260, 700 260, 730 340 L 852 645 C 828 725, 712 725, 688 645 L 565 340 Z" fill="#F97316" />
      </svg>
    </span>
  );
}

/* ── Copy Icon & Check Icon ─────────────────────────────────── */
export const CopyIcon = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

/* ── Harmonic Web Audio Bell Chime (C5 -> G5) ─────────────────── */
export function playConfirmationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, offset: 0.0, duration: 0.5, peak: 0.13 },
      { freq: 783.99, offset: 0.12, duration: 0.72, peak: 0.15 },
    ];

    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const shimmer = ctx.createOscillator();
      const mainGain = ctx.createGain();
      const shimmerGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.offset);

      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(n.freq * 2, now + n.offset);

      shimmerGain.gain.setValueAtTime(0.02, now + n.offset);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.duration * 0.65);

      mainGain.gain.setValueAtTime(0.0001, now + n.offset);
      mainGain.gain.linearRampToValueAtTime(n.peak, now + n.offset + 0.02);
      mainGain.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.duration);

      osc.connect(mainGain);
      shimmer.connect(shimmerGain);
      shimmerGain.connect(mainGain);
      mainGain.connect(ctx.destination);

      osc.start(now + n.offset);
      shimmer.start(now + n.offset);
      osc.stop(now + n.offset + n.duration + 0.05);
      shimmer.stop(now + n.offset + n.duration + 0.05);
    });
  } catch {}
}

/* ── Full-Viewport Flat-Solid Confetti Canvas ───────────────── */
export function CelebrationCanvas({ triggerKey }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!triggerKey) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let originX = vw * 0.5;
    let originY = vh * 0.34;
    const badges = document.querySelectorAll('.celeb-badge-anchor');
    for (let b = 0; b < badges.length; b++) {
      const rect = badges[b].getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        originX = rect.left + rect.width * 0.5;
        originY = rect.top + rect.height * 0.45;
        break;
      }
    }

    const palette = ['#10B981', '#0F2BFF', '#EA580C', '#0284C7', '#0F172A'];
    const particles = [];
    const total = 96;

    for (let i = 0; i < total; i++) {
      const isLeft = i % 2 === 0;
      let spreadX = isLeft ? -16 : 16;
      let angle = isLeft
        ? -Math.PI * 0.64 + (Math.random() - 0.5) * 0.5
        : -Math.PI * 0.36 + (Math.random() - 0.5) * 0.5;

      if (i % 6 === 0) {
        angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.72;
        spreadX = (Math.random() - 0.5) * 20;
      }

      const speed = 7.5 + Math.random() * 8.5;
      const isRibbon = i % 3 === 0;
      const w = isRibbon ? 12 + Math.random() * 5 : 7 + Math.random() * 4;
      const h = isRibbon ? 4 : w;

      particles.push({
        x: originX + spreadX + (Math.random() - 0.5) * 10,
        y: originY + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        gravity: 0.34 + Math.random() * 0.09,
        drag: 0.985,
        color: palette[i % palette.length],
        w,
        h,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.22,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 0.09 + Math.random() * 0.14,
      });
    }

    const startTs = performance.now();
    const duration = 2800;

    const renderFrame = (now) => {
      const elapsed = now - startTs;
      if (elapsed >= duration) {
        ctx.clearRect(0, 0, vw, vh);
        rafRef.current = null;
        return;
      }

      ctx.clearRect(0, 0, vw, vh);
      const alpha = elapsed > duration - 750 ? Math.max(0, (duration - elapsed) / 750) : 1;

      for (let j = 0; j < particles.length; j++) {
        const p = particles[j];
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.rotSpeed;
        p.flip += p.flipSpeed;

        const scaleY = Math.max(0.2, Math.abs(Math.cos(p.flip)));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, scaleY);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      }

      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [triggerKey]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-50"
      aria-hidden="true"
    />
  );
}

/* ── Download Flat Receipt Helper ───────────────────────────── */
export function downloadPaymentReceipt({ orderId, item, amount, utr, methodLabel, confirmedAt, merchantName }) {
  const safeId = orderId || 'order_receipt';
  const lines = [
    '==============================================',
    'MYMOBPAY OFFICIAL PAYMENT RECEIPT',
    '==============================================',
    `Order ID        : ${safeId}`,
    `Item            : ${item || 'Direct Checkout'}`,
    `Amount Paid     : INR ${Number(amount || 0).toFixed(2)}`,
    'Platform Fee    : INR 0.00 (0% MDR)',
    'Status          : Verified',
    `UTR / Ref No.   : ${utr || 'VERIFIED'}`,
    `Payment Method  : ${methodLabel || 'UPI / QR Direct'}`,
    'Settlement Rail : Direct-to-Bank T+0',
    `Confirmed At    : ${confirmedAt || new Date().toLocaleString('en-IN')}`,
    `Merchant        : ${merchantName || 'MyMobPay Merchant'}`,
    '==============================================',
  ].join('\n');

  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeId}_receipt.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ── Shared Crypto Network Config ───────────────────────────── */
export function getCryptoNetworks(numAmt, defaultUsdtWallet) {
  return {
    USDT: {
      label: 'USDT (TRC20)',
      networkTitle: 'Deposit Address (TRC20)',
      val: `${(numAmt / 86.42).toFixed(2)} USDT`,
      address: defaultUsdtWallet || 'TYsP8a3k8sLmQzK9vN2D6m4E9qB1wX2yZ7',
    },
    BTC: {
      label: 'BTC',
      networkTitle: 'Deposit Address (Bitcoin)',
      val: `${(numAmt / 7868421).toFixed(6)} BTC`,
      address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    },
    ETH: {
      label: 'ETH',
      networkTitle: 'Deposit Address (ERC20)',
      val: `${(numAmt / 265070).toFixed(6)} ETH`,
      address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    },
  };
}

/* ── Shared Direct Bank Transfer Panel ──────────────────────── */
export function DirectBankPanel({
  bankName,
  bankBranch,
  bankAcc,
  bankIfsc,
  isMobile = false,
  onCopy,
}) {
  const [acVisible, setAcVisible] = useState(true);
  const maskedAcc = bankAcc
    ? bankAcc.length > 4
      ? `${'\u2022'.repeat(Math.min(9, bankAcc.length - 4))}${bankAcc.slice(-4)}`
      : bankAcc
    : '';

  return (
    <div className={isMobile ? 'bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3' : 'bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-5 space-y-3'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0F172A]">Direct Bank Settlement Account</span>
        <span className="px-2 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[10px] font-semibold">
          IMPS / NEFT / RTGS
        </span>
      </div>

      <dl className={`${isMobile ? 'bg-[#F8FAFC]' : 'bg-white'} border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] text-xs`}>
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <dt className="text-[#64748B]">Beneficiary</dt>
          <dd className="font-bold text-[#0F172A] text-right truncate max-w-[60%]">{bankName}</dd>
        </div>
        {bankBranch ? (
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <dt className="text-[#64748B]">Bank</dt>
            <dd className="font-semibold text-[#0F172A] text-right truncate max-w-[60%]">{bankBranch}</dd>
          </div>
        ) : null}
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <dt className="text-[#64748B]">Account No</dt>
          <dd className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono-code font-bold text-[#0F172A] truncate">
              {acVisible ? bankAcc : maskedAcc}
            </span>
            <button
              type="button"
              onClick={() => setAcVisible((v) => !v)}
              className="min-h-[26px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[11px] font-semibold text-[#64748B] cursor-pointer shrink-0"
            >
              {acVisible ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              onClick={() => onCopy(bankAcc, 'Account number copied')}
              className="min-h-[26px] px-2 py-0.5 rounded bg-[#EFF4FF] text-[11px] font-semibold text-[#0F2BFF] cursor-pointer shrink-0"
            >
              Copy
            </button>
          </dd>
        </div>
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <dt className="text-[#64748B]">IFSC</dt>
          <dd className="flex items-center gap-1.5">
            <span className="font-mono-code font-bold text-[#0F172A]">{bankIfsc}</span>
            <button
              type="button"
              onClick={() => onCopy(bankIfsc, 'IFSC code copied')}
              className="min-h-[26px] px-2 py-0.5 rounded bg-[#EFF4FF] text-[11px] font-semibold text-[#0F2BFF] cursor-pointer shrink-0"
            >
              Copy
            </button>
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ── Shared Crypto Currency Panel ───────────────────────────── */
export function CryptoPaymentPanel({
  numAmt,
  cryptoWallet,
  cryptoToken,
  setCryptoToken,
  txHash,
  setTxHash,
  submitTx,
  txBusy,
  txMsg,
  isMobile = false,
  onCopy,
}) {
  const networks = getCryptoNetworks(numAmt, cryptoWallet);
  const current = networks[cryptoToken] || networks.USDT;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {['USDT', 'BTC', 'ETH'].map((tk) => {
          const item = networks[tk];
          const active = cryptoToken === tk;
          return (
            <button
              key={tk}
              type="button"
              onClick={() => setCryptoToken(tk)}
              className={`mmp-crypto-net-btn ${active ? 'active' : ''} ${isMobile ? 'min-h-[44px]' : ''}`}
            >
              <div className="text-xs font-bold text-[#0F172A] truncate">{item.label}</div>
              <div className={`font-mono-code text-[11px] font-semibold mt-0.5 truncate ${active ? 'text-[#EA580C]' : 'text-[#64748B]'}`}>
                {item.val}
              </div>
            </button>
          );
        })}
      </div>

      <div className={`${isMobile ? 'bg-white' : 'bg-[#F8FAFC]'} border border-[#E2E8F0] rounded-2xl p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#64748B]">{current.networkTitle}</span>
          <span className="font-mono-code text-xs font-bold text-[#EA580C] tabular-nums">{current.val}</span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className={`${isMobile ? 'w-[96px] h-[96px]' : 'w-28 h-28'} p-2 rounded-xl bg-white border border-[#E2E8F0] shrink-0 flex items-center justify-center`}>
            <QRCode
              value={current.address}
              size={isMobile ? 76 : 92}
              style={{ height: '100%', width: '100%' }}
              fgColor="#0F172A"
              bgColor="#FFFFFF"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            <div className="text-[11px] text-[#64748B] leading-snug">
              Send the exact converted amount to the wallet address below.
            </div>
            <div className={`${isMobile ? 'bg-[#F8FAFC]' : 'bg-white'} border border-[#E2E8F0] rounded-xl p-2 flex items-center justify-between gap-2`}>
              <span className="font-mono-code text-[11px] font-medium text-[#0F172A] truncate">{current.address}</span>
              <button
                type="button"
                onClick={() => onCopy(current.address, `${cryptoToken} deposit address copied`)}
                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#EA580C] text-xs font-semibold shrink-0 cursor-pointer"
              >
                Copy
              </button>
            </div>
          </div>
        </div>

        {typeof submitTx === 'function' && (
          <form onSubmit={submitTx} className="pt-2.5 border-t border-[#E2E8F0] space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={txHash || ''}
                onChange={(e) => setTxHash?.(e.target.value)}
                placeholder="Paste Transaction Hash (TXID) after transfer"
                className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] font-mono-code text-xs text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={txBusy || !(txHash || '').trim()}
                className="h-10 px-3.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                {txBusy ? 'Checking...' : 'Submit TX'}
              </button>
            </div>
            {txMsg && (
              <p className="text-[11px] font-semibold text-[#059669]">{txMsg}</p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

/* ── Shared Stage 2: 20-Second Verification + 12-Digit UTR ──── */
export function VerificationStagePanel({
  formattedAmount,
  timerStr,
  timeLeft,
  sessionSecs,
  verifySeconds,
  utr,
  setUtr,
  submitUtr,
  utrBusy,
  utrMsg,
  checkMsg,
  isChecking,
  triggerChecking,
  orderMode,
  onBack,
  isMobile = false,
}) {
  const cleanDigits = (utr || '').replace(/\D/g, '').slice(0, 12);
  const autoCheckFinished = verifySeconds <= 0;
  const elapsedSegs = autoCheckFinished ? 20 : Math.max(1, 20 - verifySeconds);
  const circumference = 276.46;
  const ringOffset = sessionSecs > 0
    ? (circumference * (1 - Math.max(0, Math.min(1, (timeLeft || 0) / sessionSecs)))).toFixed(2)
    : '0';

  const inputId = isMobile ? 'mob-utr-input' : 'pc-utr-input';

  const handleUtrFormSubmit = (e) => {
    e.preventDefault();
    if (cleanDigits.length !== 12) return;
    if (submitUtr) submitUtr(e);
  };

  return (
    <div className={`flex-1 flex flex-col justify-between space-y-4 ${isMobile ? 'pb-5' : ''} mmp-animate-panel-in`}>
      {/* Top Circular Expiry Gauge */}
      <div className="flex flex-col items-center text-center space-y-2 pt-1">
        <div className="relative w-24 h-24 flex items-center justify-center">
          <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="44" stroke="#E2E8F0" strokeWidth="6" fill="none" />
            <circle
              cx="50"
              cy="50"
              r="44"
              stroke="#0F2BFF"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={ringOffset}
              fill="none"
              style={{ transition: 'stroke-dashoffset 0.8s linear' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono-code text-base font-bold text-[#0F172A] tabular-nums">{timerStr}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Expiry</span>
          </div>
        </div>

        <div>
          <h2 className={`${isMobile ? 'text-lg' : 'text-xl'} font-bold tracking-tight text-[#0F172A]`}>
            Verifying Bank Settlement...
          </h2>
          <p className={`${isMobile ? 'text-xs' : 'text-sm'} text-[#64748B] mt-0.5`}>
            {autoCheckFinished
              ? 'Auto-check finished — enter 12-digit UTR below'
              : `Polling NPCI & bank switch for \u20B9${formattedAmount}`}
          </p>
        </div>
      </div>

      {/* 20-Segment Bar + 12-Digit UTR Fallback Card */}
      <div className={`${isMobile ? 'bg-white' : 'bg-[#F8FAFC]'} border border-[#E2E8F0] rounded-2xl p-4 space-y-3.5`}>
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-[#0F172A]">Auto-Verification Window</span>
          <span className="font-mono-code text-sm font-bold text-[#0F2BFF] tabular-nums">
            00:{String(Math.max(0, verifySeconds)).padStart(2, '0')}
          </span>
        </div>

        {/* 20-Segment Progress Bar */}
        <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(20, minmax(0, 1fr))' }}>
          {Array.from({ length: 20 }, (_, idx) => {
            const cellNum = idx + 1;
            const isTip = cellNum === elapsedSegs;
            const isFilled = cellNum < elapsedSegs;
            return (
              <div
                key={cellNum}
                className={`mmp-seg-cell ${isTip ? 'tip' : isFilled ? 'filled' : ''}`}
              />
            );
          })}
        </div>

        {/* Test-Mode-Only Instant Verification Button */}
        {orderMode === 'test' && (
          <button
            type="button"
            disabled={isChecking}
            onClick={triggerChecking}
            className={`${isMobile ? 'w-full min-h-[40px]' : 'min-h-[38px]'} px-4 py-2 rounded-xl mmp-btn-emerald text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{isChecking ? 'Verifying Sandbox...' : 'Simulate Instant Bank Match (Test Mode)'}</span>
          </button>
        )}

        {/* Status feedback message if any */}
        {(utrMsg || checkMsg) && (
          <div className={`px-3 py-2 rounded-xl text-xs font-medium border ${
            (utrMsg || checkMsg).startsWith('✓')
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
              : 'bg-[#EFF4FF] border-[#BFDBFE] text-[#0F2BFF]'
          }`}>
            {utrMsg || checkMsg}
          </div>
        )}

        {/* 12-Digit Manual UTR Fallback */}
        <form
          onSubmit={handleUtrFormSubmit}
          className={`pt-3.5 border-t border-[#E2E8F0] space-y-2.5 transition-colors ${
            autoCheckFinished ? 'bg-[#EFF4FF] rounded-xl p-3 border-t-0' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={inputId} className="text-xs font-bold text-[#0F172A]">
              12-Digit Manual UTR Fallback
            </label>
            <span
              className={`px-2 py-0.5 rounded-full font-mono-code text-[11px] font-semibold border ${
                cleanDigits.length === 12
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
                  : 'bg-[#F1F5F9] border-[#E2E8F0] text-[#64748B]'
              }`}
            >
              {cleanDigits.length} / 12 digits
            </span>
          </div>

          {isMobile ? (
            <>
              <input
                id={inputId}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={12}
                value={cleanDigits}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="Enter 12-digit UTR / Ref No."
                className="w-full h-12 px-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-base font-semibold text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={utrBusy || cleanDigits.length !== 12}
                className="w-full h-12 px-4 rounded-xl mmp-btn-cobalt text-sm font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                {utrBusy ? 'Verifying UTR...' : 'Verify 12-Digit UTR'}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <input
                id={inputId}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={12}
                value={cleanDigits}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="Enter 12-digit UTR / Ref No."
                className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#CBD5E1] font-mono-code text-sm font-semibold text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={utrBusy || cleanDigits.length !== 12}
                className="h-11 px-4 rounded-xl mmp-btn-cobalt text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {utrBusy ? 'Checking...' : 'Verify UTR'}
              </button>
            </div>
          )}
        </form>
      </div>

      <button
        type="button"
        onClick={onBack}
        className={`w-full ${isMobile ? 'min-h-[44px] py-2.5' : 'h-11'} px-4 rounded-xl mmp-btn-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer`}
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M19 12H5" />
          <path d="m12 19-7-7 7-7" />
        </svg>
        <span>Back to Payment Methods</span>
      </button>
    </div>
  );
}

/* ── Shared Stage 3: Confirmed Receipt & 3-Row Proof ────────── */
export function ConfirmedStagePanel({
  activeId,
  orderNote,
  numAmt,
  utrValue,
  methodLabel,
  confirmedTime,
  bizName,
  hasReturnTarget,
  onReturn,
  onReplayCelebration,
  onCopy,
  isMobile = false,
}) {
  return (
    <div className={`flex-1 flex flex-col justify-between space-y-5 ${isMobile ? 'pb-5' : ''} mmp-animate-panel-in`}>
      <div className="flex flex-col items-center text-center space-y-3 pt-2">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <span className="celeb-ring-1 absolute inset-0 rounded-2xl border-2 border-[#10B981] pointer-events-none mmp-animate-ring-1" />
          <span className="celeb-ring-2 absolute inset-0 rounded-2xl border-2 border-[#10B981] pointer-events-none mmp-animate-ring-2" />
          <div className="celeb-badge celeb-badge-anchor relative w-16 h-16 rounded-2xl bg-[#10B981] text-white flex items-center justify-center mmp-animate-badge-spring">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline className="celeb-check mmp-animate-check-stroke" points="20 6 9 17 4 12" />
            </svg>
          </div>
        </div>

        <div className="space-y-1">
          <h2 className={`celeb-headline ${isMobile ? 'text-xl' : 'text-2xl'} font-bold tracking-tight text-[#0F172A] mmp-animate-headline-pop`}>
            Payment Confirmed!
          </h2>
          <p className={`${isMobile ? 'text-xs' : 'text-sm'} text-[#64748B]`}>
            Bank settlement verified. Instant access unlocked.
          </p>
        </div>
      </div>

      {/* 3-Row Settlement Proof Card */}
      <dl className={`${isMobile ? 'bg-white text-xs' : 'bg-[#F8FAFC] text-[13px]'} border border-[#E2E8F0] rounded-2xl overflow-hidden divide-y divide-[#E2E8F0]`}>
        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <dt className="text-[#64748B] font-medium">UTR / Ref No.</dt>
          <dd className="flex items-center gap-2 min-w-0">
            <span className="font-mono-code text-xs font-semibold text-[#0F172A] truncate">
              {utrValue || 'VERIFIED'}
            </span>
            <button
              type="button"
              onClick={() => onCopy(utrValue || 'VERIFIED', 'UTR / Ref No. copied')}
              className={`${isMobile ? 'min-h-[32px] bg-[#F8FAFC]' : 'bg-white'} px-2.5 py-1 rounded-lg border border-[#E2E8F0] hover:border-[#0F2BFF] text-[11px] font-semibold text-[#0F2BFF] inline-flex items-center gap-1 shrink-0 cursor-pointer`}
            >
              <CopyIcon className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </dd>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <dt className="text-[#64748B] font-medium">Payment Method</dt>
          <dd className="font-semibold text-[#0F172A]">{methodLabel}</dd>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <dt className="text-[#64748B] font-medium">Confirmed At</dt>
          <dd className="font-medium text-[#0F172A] tabular-nums">{confirmedTime}</dd>
        </div>
      </dl>

      <div className="space-y-2.5 pt-1">
        {hasReturnTarget ? (
          <button
            type="button"
            onClick={onReturn}
            className="w-full h-12 px-4 rounded-xl mmp-btn-emerald text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Continue to {bizName}</span>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() =>
            downloadPaymentReceipt({
              orderId: activeId,
              item: orderNote,
              amount: numAmt,
              utr: utrValue,
              methodLabel,
              confirmedAt: confirmedTime,
              merchantName: bizName,
            })
          }
          className={`w-full h-12 px-4 rounded-xl ${hasReturnTarget ? 'mmp-btn-outline' : 'mmp-btn-cobalt'} text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer`}
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Download Receipt</span>
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onReplayCelebration}
            className={`${isMobile ? 'min-h-[44px] py-2.5' : 'h-11'} px-3 rounded-xl mmp-btn-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer`}
          >
            <svg className="w-3.5 h-3.5 text-[#0F2BFF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            <span>Replay Celebration</span>
          </button>

          <button
            type="button"
            onClick={onReturn}
            className={`${isMobile ? 'min-h-[44px] py-2.5' : 'h-11'} px-3 rounded-xl mmp-btn-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer`}
          >
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
}
