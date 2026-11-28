'use client';

import React, { useState } from 'react';
import QRCode from 'react-qr-code';
import {
  CopyIcon,
  DirectBankPanel,
  CryptoPaymentPanel,
  VerificationStagePanel,
  ConfirmedStagePanel,
} from '@/components/CheckoutShared';

export default function MobileCheckoutView({
  merchant,
  activeId,
  displayAmt,
  formattedAmount,
  bizName,
  bizInitial,
  upiId,
  upiQrValue,
  timerStr,
  timeLeft,
  sessionSecs,
  selectedMethod,
  setSelectedMethod,
  checkoutStage,
  onStartVerifying,
  onBackToPay,
  verifySeconds,
  isChecking,
  triggerChecking,
  checkMsg,
  hasReturnTarget,
  handleReturn,
  buildUpiLink,
  bankName,
  bankAcc,
  bankIfsc,
  bankBranch,
  hasBankTransfer,
  cryptoWallet,
  cryptoToken,
  setCryptoToken,
  txHash,
  setTxHash,
  submitTx,
  txBusy,
  txMsg,
  utr,
  setUtr,
  submitUtr,
  utrBusy,
  utrMsg,
  verifiedUtr,
  confirmedTime,
  orderMode,
  orderNote,
  paramProject,
  isLinkPayment,
  custName,
  setCustName,
  custPhone,
  setCustPhone,
  custDetailsErr,
  showPromo,
  setShowPromo,
  promoCode,
  setPromoCode,
  submitPromo,
  promoLoading,
  promoMsg,
  promoApplied,
  onCopy,
  onReplayCelebration,
  onShowToast,
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [upiBannerApp, setUpiBannerApp] = useState('');

  const isConfirmed = checkoutStage === 'confirmed';
  const method = selectedMethod || 'upi';
  const itemLabel = orderNote || paramProject || 'Direct Checkout';

  const methodLabel =
    method === 'bank'
      ? 'IMPS / NEFT Direct'
      : method === 'crypto'
      ? `Crypto Direct (${cryptoToken})`
      : 'UPI / QR Direct';

  const handleLaunchUpiApp = (appName, appId) => {
    setUpiBannerApp(appName);
    if (onShowToast) {
      onShowToast(`Opening ${appName} UPI intent for \u20B9${formattedAmount}...`);
    }
    if (typeof buildUpiLink === 'function' && displayAmt) {
      const deepLink = buildUpiLink(appId, displayAmt, activeId, merchant, false);
      if (typeof window !== 'undefined' && deepLink) {
        window.location.href = deepLink;
      }
    }
  };

  return (
    <div className="block md:hidden w-full max-w-[100vw] mx-auto">
      <div className="w-full min-h-[calc(100dvh-52px)] bg-[#F8FAFC] flex flex-col justify-between overflow-x-clip">
        {/* ── 1. COMPACT STICKY TOP MERCHANT & PAYABLE HEADER ── */}
        <div className="sticky top-0 z-20 bg-white border-b border-[#E2E8F0] px-4 py-3.5 space-y-3">
          {/* Row 1: Monogram + Business + NPCI Direct + Right Status Pill */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0F172A] text-white font-bold text-sm flex items-center justify-center shrink-0">
                {bizInitial}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm text-[#0F172A] truncate">{bizName}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[10px] font-semibold shrink-0">
                    NPCI Direct
                  </span>
                </div>
                <div className="font-mono-code text-[11px] text-[#64748B] truncate mt-0.5">
                  {activeId}
                </div>
              </div>
            </div>

            <span
              className={
                isConfirmed
                  ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#059669] shrink-0'
                  : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] font-mono-code text-xs font-semibold text-[#0F172A] tabular-nums shrink-0'
              }
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              <span>{isConfirmed ? 'Paid • Verified' : timerStr}</span>
            </span>
          </div>

          {/* Row 2: Payable Amount + Tappable Details Accordion Toggle */}
          <div className="pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
            <div>
              <div className="font-mono-code text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                {isConfirmed ? 'AMOUNT PAID' : 'AMOUNT DUE'}
              </div>
              <div className="text-2xl font-extrabold text-[#0F172A] tabular-nums leading-tight mt-0.5">
                &#8377;{formattedAmount}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDetailsOpen((o) => !o)}
              aria-expanded={detailsOpen}
              className="min-h-[36px] px-3 rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F2BFF] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>{detailsOpen ? 'Hide' : 'Details'}</span>
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-150 ${detailsOpen ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>

          {/* Collapsible 5-Row Invoice Breakdown Drawer */}
          {detailsOpen && (
            <div className="pt-2.5 border-t border-[#E2E8F0] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#64748B]">Item</span>
                <span className="font-mono-code font-semibold text-[#0F172A] truncate max-w-[200px]">{itemLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#64748B]">Order ID</span>
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="font-mono-code font-medium text-[#0F172A] truncate max-w-[155px]">{activeId}</span>
                  <button
                    type="button"
                    onClick={() => onCopy(activeId, 'Order ID copied')}
                    className="px-2 py-0.5 rounded bg-[#EFF4FF] text-[#0F2BFF] font-mono-code text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    Copy
                  </button>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#64748B]">Settlement Rail</span>
                <span className="font-semibold text-[#0F172A]">Direct-to-Bank (T+0)</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#64748B]">Platform Fee</span>
                <span className="font-mono-code font-semibold text-[#059669]">&#8377;0.00 (0%)</span>
              </div>
              <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{isConfirmed ? 'Total Paid' : 'Total Payable'}</span>
                <span className="font-extrabold text-[#0F172A] tabular-nums">&#8377;{formattedAmount}</span>
              </div>
              {!isConfirmed && !promoApplied && typeof submitPromo === 'function' && (
                <div className="pt-2 border-t border-[#E2E8F0]">
                  {!showPromo ? (
                    <button
                      type="button"
                      onClick={() => setShowPromo(true)}
                      className="text-[11px] font-semibold text-[#0F2BFF] cursor-pointer"
                    >
                      Have a promo code?
                    </button>
                  ) : (
                    <form onSubmit={submitPromo} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                        placeholder="PROMO CODE"
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-xs uppercase text-[#0F172A]"
                      />
                      <button
                        type="submit"
                        disabled={promoLoading}
                        className="h-9 px-3 rounded-lg mmp-btn-cobalt text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {promoLoading ? '...' : 'Apply'}
                      </button>
                    </form>
                  )}
                  {promoMsg && <p className="text-[11px] font-semibold text-[#059669] mt-1">{promoMsg}</p>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── 2. MOBILE DYNAMIC STAGE CONTENT AREA ── */}
        <div className="flex-1 flex flex-col justify-between p-4 pb-0">
          {checkoutStage === 'pay' && (
            <div className="flex-1 flex flex-col justify-between space-y-4 mmp-animate-panel-in">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#0F172A]">Select Payment Method</h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                    <span>0% Fee</span>
                  </span>
                </div>

                {/* Segmented Tab Switcher */}
                <div
                  className={`grid gap-1.5 p-1 rounded-xl bg-white border border-[#E2E8F0] ${
                    hasBankTransfer ? 'grid-cols-3' : 'grid-cols-2'
                  }`}
                  role="tablist"
                  aria-label="Mobile Payment Methods"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('upi')}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      method === 'upi' ? 'mmp-btn-cobalt' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <rect x="3" y="3" width="7" height="7" />
                      <rect x="14" y="3" width="7" height="7" />
                      <rect x="3" y="14" width="7" height="7" />
                      <path d="M14 14h7v7h-7z" />
                    </svg>
                    <span>UPI / QR</span>
                  </button>

                  {hasBankTransfer && (
                    <button
                      type="button"
                      onClick={() => setSelectedMethod('bank')}
                      className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        method === 'bank' ? 'mmp-btn-cobalt' : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                        <line x1="3" y1="22" x2="21" y2="22" />
                        <line x1="6" y1="18" x2="6" y2="11" />
                        <line x1="14" y1="18" x2="14" y2="11" />
                        <polygon points="12 2 20 7 4 7" />
                      </svg>
                      <span>Bank</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedMethod('crypto')}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      method === 'crypto' ? 'mmp-btn-cobalt' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M9.5 8h4a2 2 0 0 1 0 4h-4h4.5a2 2 0 0 1 0 4h-4.5" />
                    </svg>
                    <span>Crypto</span>
                  </button>
                </div>

                {/* MOBILE METHOD A: UPI / QR */}
                {method === 'upi' && (
                  <div className="space-y-3">
                    {/* 2x2 App Intent Grid */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleLaunchUpiApp('Google Pay', 'gpay')}
                        className="mmp-mob-upi-tile min-h-[54px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#EFF4FF] text-[#0F2BFF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 12a9 9 0 1 1-3-6.7" />
                              <polyline points="12 12 21 12" />
                            </svg>
                          </span>
                          <span className="text-left min-w-0">
                            <span className="block text-xs font-bold text-[#0F172A] truncate">Google Pay</span>
                            <span className="block text-[10px] text-[#64748B]">Instant UPI</span>
                          </span>
                        </span>
                        <svg className="w-4 h-4 text-[#64748B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLaunchUpiApp('PhonePe', 'phonepe')}
                        className="mmp-mob-upi-tile min-h-[54px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#F3E8FF] text-[#7E22CE] border border-[#E9D5FF] flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="6" y="3" width="12" height="18" rx="2" />
                              <line x1="12" y1="17" x2="12.01" y2="17" />
                            </svg>
                          </span>
                          <span className="text-left min-w-0">
                            <span className="block text-xs font-bold text-[#0F172A] truncate">PhonePe</span>
                            <span className="block text-[10px] text-[#64748B]">Instant UPI</span>
                          </span>
                        </span>
                        <svg className="w-4 h-4 text-[#64748B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLaunchUpiApp('Paytm', 'paytm')}
                        className="mmp-mob-upi-tile min-h-[54px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="2" y="5" width="20" height="14" rx="2" />
                              <line x1="2" y1="10" x2="22" y2="10" />
                            </svg>
                          </span>
                          <span className="text-left min-w-0">
                            <span className="block text-xs font-bold text-[#0F172A] truncate">Paytm</span>
                            <span className="block text-[10px] text-[#64748B]">Instant UPI</span>
                          </span>
                        </span>
                        <svg className="w-4 h-4 text-[#64748B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLaunchUpiApp('CRED / BHIM', 'bhim')}
                        className="mmp-mob-upi-tile min-h-[54px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                              <polyline points="9 12 11 14 15 10" />
                            </svg>
                          </span>
                          <span className="text-left min-w-0">
                            <span className="block text-xs font-bold text-[#0F172A] truncate">CRED / BHIM</span>
                            <span className="block text-[10px] text-[#64748B]">Any UPI App</span>
                          </span>
                        </span>
                        <svg className="w-4 h-4 text-[#64748B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </button>
                    </div>

                    {/* Inline UPI Intent Feedback Banner */}
                    {upiBannerApp && (
                      <div className="bg-[#EFF4FF] border border-[#BFDBFE] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-[#0F2BFF] shrink-0" />
                          <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                            Opening {upiBannerApp} UPI intent...
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onStartVerifying}
                          className="min-h-[36px] px-3 rounded-lg mmp-btn-emerald text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          I&apos;ve Paid
                        </button>
                      </div>
                    )}

                    {/* 1-Click Copy Merchant VPA Bar */}
                    <div className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                          Merchant UPI ID
                        </div>
                        <div className="font-mono-code text-xs font-semibold text-[#0F172A] truncate">
                          {upiId || 'Loading...'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCopy(upiId, 'Merchant VPA copied')}
                        className="min-h-[36px] px-3 rounded-lg bg-[#EFF4FF] hover:bg-[#DBEAFE] text-[#0F2BFF] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>Copy VPA</span>
                      </button>
                    </div>

                    {/* Toggleable 'Show Scan QR Code' Drawer */}
                    <button
                      type="button"
                      onClick={() => setQrOpen((o) => !o)}
                      aria-expanded={qrOpen}
                      className="w-full min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] inline-flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <svg className="w-4 h-4 text-[#0F2BFF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                          <rect x="3" y="3" width="7" height="7" />
                          <rect x="14" y="3" width="7" height="7" />
                          <rect x="3" y="14" width="7" height="7" />
                          <path d="M14 14h7v7h-7z" />
                        </svg>
                        <span>{qrOpen ? 'Hide Scan QR Code' : 'Show Scan QR Code'}</span>
                      </span>
                      <svg
                        className={`w-4 h-4 text-[#64748B] transition-transform duration-150 ${qrOpen ? 'rotate-180' : ''}`}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {qrOpen && (
                      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col items-center gap-2.5">
                        <div className="relative w-[148px] h-[148px] p-2.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center">
                          <span className="w-3 h-3 border-t-2 border-l-2 border-[#0F2BFF] rounded-tl absolute top-1.5 left-1.5" />
                          <span className="w-3 h-3 border-t-2 border-r-2 border-[#0F2BFF] rounded-tr absolute top-1.5 right-1.5" />
                          <span className="w-3 h-3 border-b-2 border-l-2 border-[#0F2BFF] rounded-bl absolute bottom-1.5 left-1.5" />
                          <span className="w-3 h-3 border-b-2 border-r-2 border-[#0F2BFF] rounded-br absolute bottom-1.5 right-1.5" />
                          {upiQrValue ? (
                            <QRCode
                              value={upiQrValue}
                              size={124}
                              style={{ height: '100%', width: '100%' }}
                              fgColor="#0F172A"
                              bgColor="#F8FAFC"
                            />
                          ) : null}
                        </div>
                        <span className="text-[11px] font-medium text-[#64748B]">
                          Scan from another device &bull; &#8377;{formattedAmount} locked
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* MOBILE METHOD B: DIRECT BANK TRANSFER */}
                {method === 'bank' && hasBankTransfer && (
                  <DirectBankPanel
                    bankName={bankName}
                    bankBranch={bankBranch}
                    bankAcc={bankAcc}
                    bankIfsc={bankIfsc}
                    isMobile
                    onCopy={onCopy}
                  />
                )}

                {/* MOBILE METHOD C: CRYPTO CURRENCY */}
                {method === 'crypto' && (
                  <CryptoPaymentPanel
                    numAmt={displayAmt || 0}
                    cryptoWallet={cryptoWallet}
                    cryptoToken={cryptoToken}
                    setCryptoToken={setCryptoToken}
                    txHash={txHash}
                    setTxHash={setTxHash}
                    submitTx={submitTx}
                    txBusy={txBusy}
                    txMsg={txMsg}
                    isMobile
                    onCopy={onCopy}
                  />
                )}

                {/* Link Payment Customer Info (only shown for Payment Links) */}
                {isLinkPayment && (
                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Customer Receipt Details
                    </div>
                    <input
                      type="text"
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="Full Name *"
                      className="w-full h-11 px-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-base font-medium text-[#0F172A]"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-Digit Mobile *"
                      className="w-full h-11 px-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-base font-medium text-[#0F172A]"
                    />
                    {custDetailsErr && (
                      <p className="text-[11px] font-semibold text-red-600">{custDetailsErr}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Sticky Bottom Safe-Area Dock */}
              <div className="sticky bottom-0 z-20 -mx-4 mt-4 bg-white border-t border-[#E2E8F0] px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={onStartVerifying}
                  className="w-full h-12 px-5 rounded-xl mmp-btn-cobalt text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>I Have Completed Payment</span>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {checkoutStage === 'verifying' && (
            <VerificationStagePanel
              formattedAmount={formattedAmount}
              timerStr={timerStr}
              timeLeft={timeLeft}
              sessionSecs={sessionSecs}
              verifySeconds={verifySeconds}
              utr={utr}
              setUtr={setUtr}
              submitUtr={submitUtr}
              utrBusy={utrBusy}
              utrMsg={utrMsg}
              checkMsg={checkMsg}
              isChecking={isChecking}
              triggerChecking={triggerChecking}
              orderMode={orderMode}
              onBack={onBackToPay}
              isMobile
            />
          )}

          {checkoutStage === 'confirmed' && (
            <ConfirmedStagePanel
              activeId={activeId}
              orderNote={itemLabel}
              numAmt={displayAmt || 0}
              utrValue={verifiedUtr}
              methodLabel={methodLabel}
              confirmedTime={confirmedTime}
              bizName={bizName}
              hasReturnTarget={hasReturnTarget}
              onReturn={handleReturn}
              onReplayCelebration={onReplayCelebration}
              onCopy={onCopy}
              isMobile
            />
          )}
        </div>
      </div>
    </div>
  );
}
