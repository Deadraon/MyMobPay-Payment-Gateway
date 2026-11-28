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

export default function DesktopCheckoutView({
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
  activeOpt,
  setActiveOpt,
  checkoutStage,
  onStartVerifying,
  onBackToPay,
  verifySeconds,
  isChecking,
  triggerChecking,
  checkMsg,
  hasReturnTarget,
  handleReturn,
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
  custEmail,
  setCustEmail,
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
}) {
  const [acCopyFeedback, setAcCopyFeedback] = useState(false);

  const isConfirmed = checkoutStage === 'confirmed';
  const method = activeOpt || 'upi';
  const itemLabel = orderNote || paramProject || 'Direct Checkout';

  const methodLabel =
    method === 'bank'
      ? 'IMPS / NEFT Direct'
      : method === 'crypto'
      ? `Crypto Direct (${cryptoToken})`
      : 'UPI / QR Direct';

  const handleCopyOrder = () => {
    onCopy(activeId, 'Order ID copied');
    setAcCopyFeedback(true);
    setTimeout(() => setAcCopyFeedback(false), 1400);
  };

  return (
    <div className="hidden md:grid md:grid-cols-10 w-full max-w-[960px] mx-auto bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
      {/* ── LEFT SECTION (md:col-span-4): PERSISTENT ORDER & INVOICE LEDGER ── */}
      <aside className="md:col-span-4 bg-[#F8FAFC] border-r border-[#E2E8F0] p-6 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          {/* Merchant Header & Dynamic Status Pill */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#0F172A] text-white font-bold text-base flex items-center justify-center shrink-0">
                {bizInitial}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[15px] text-[#0F172A] truncate">{bizName}</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[10px] font-semibold shrink-0">
                    NPCI Direct
                  </span>
                </div>
                <div className="text-xs text-[#64748B] truncate mt-0.5">
                  {orderMode === 'test' ? 'Sandbox Test Mode' : 'Direct-to-Bank Settlement'}
                </div>
              </div>
            </div>

            <div
              className={
                isConfirmed
                  ? 'px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#059669] inline-flex items-center gap-1.5 shrink-0'
                  : 'px-2.5 py-1 rounded-full bg-white border border-[#E2E8F0] font-mono-code text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 shrink-0 tabular-nums'
              }
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              <span>{isConfirmed ? 'Paid • Verified' : timerStr}</span>
            </div>
          </div>

          {/* Amount Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <div>
              <div className="font-mono-code text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                {isConfirmed ? 'AMOUNT PAID (INR)' : 'AMOUNT DUE (INR)'}
              </div>
              <div className="text-[38px] font-extrabold tracking-tight text-[#0F172A] leading-none mt-1.5 tabular-nums">
                &#8377;{formattedAmount}
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
              <span className="font-mono-code text-xs font-medium text-[#64748B] truncate" title={activeId}>
                {activeId}
              </span>
              <button
                type="button"
                onClick={handleCopyOrder}
                className="px-2.5 py-1 rounded-lg bg-[#F8FAFC] hover:border-[#0F2BFF] border border-[#E2E8F0] font-mono-code text-[11px] font-semibold text-[#0F2BFF] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <CopyIcon className="w-3 h-3" />
                <span>{acCopyFeedback ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* 5-Row Structured Invoice Breakdown */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748B]">Item</dt>
                <dd className="font-mono-code font-semibold text-[#0F172A] truncate max-w-[175px]" title={itemLabel}>
                  {itemLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748B]">Order ID</dt>
                <dd className="font-mono-code font-medium text-[#0F172A] truncate max-w-[165px]" title={activeId}>
                  {activeId}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748B]">Settlement Rail</dt>
                <dd className="font-semibold text-[#0F172A]">Direct-to-Bank (T+0)</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748B]">Platform Fee</dt>
                <dd className="font-mono-code font-semibold text-[#059669]">&#8377;0.00 (0%)</dd>
              </div>
              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2 text-sm">
                <dt className="font-bold text-[#0F172A]">{isConfirmed ? 'Total Paid' : 'Total Payable'}</dt>
                <dd className="font-extrabold text-[#0F172A] tabular-nums">&#8377;{formattedAmount}</dd>
              </div>
            </dl>

            {/* Optional Promo Code Drawer (Stage 1 only) */}
            {!isConfirmed && !promoApplied && typeof submitPromo === 'function' && (
              <div className="pt-2 border-t border-[#E2E8F0]">
                {!showPromo ? (
                  <button
                    type="button"
                    onClick={() => setShowPromo(true)}
                    className="text-[11px] font-semibold text-[#0F2BFF] hover:underline cursor-pointer"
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
                      className="w-full h-8 px-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-[11px] uppercase text-[#0F172A]"
                    />
                    <button
                      type="submit"
                      disabled={promoLoading}
                      className="h-8 px-2.5 rounded-lg mmp-btn-cobalt text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      {promoLoading ? '...' : 'Apply'}
                    </button>
                  </form>
                )}
                {promoMsg && <p className="text-[11px] font-semibold text-[#059669] mt-1">{promoMsg}</p>}
              </div>
            )}
          </div>
        </div>

        {/* Bottom 2-Column Trust Cards */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
            </span>
            <div className="leading-tight min-w-0">
              <div className="text-xs font-bold text-[#0F172A] truncate">NPCI Verified</div>
              <div className="text-[11px] text-[#64748B] truncate mt-0.5">Direct UPI Rail</div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#EFF4FF] text-[#0F2BFF] flex items-center justify-center shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </span>
            <div className="leading-tight min-w-0">
              <div className="text-xs font-bold text-[#0F172A] truncate">Zero Escrow</div>
              <div className="text-[11px] text-[#64748B] truncate mt-0.5">T+0 Bank Credit</div>
            </div>
          </div>
        </div>
      </aside>

      {/* ── RIGHT SECTION (md:col-span-6): IN-PLACE 3-STAGE PAYMENT STUDIO ── */}
      <section className="md:col-span-6 bg-white p-7 flex flex-col justify-between min-h-[540px]">
        {checkoutStage === 'pay' && (
          <div className="flex-1 flex flex-col justify-between space-y-5 mmp-animate-panel-in">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold tracking-tight text-[#0F172A]">Select Payment Method</h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  <span>0% Gateway Fee</span>
                </span>
              </div>

              {/* Payment Method Switcher Cards */}
              <div
                className={`grid gap-2.5 ${hasBankTransfer ? 'grid-cols-3' : 'grid-cols-2'}`}
                role="tablist"
                aria-label="PC Payment Methods"
              >
                <button
                  type="button"
                  onClick={() => setActiveOpt('upi')}
                  className={`mmp-pc-method-card ${method === 'upi' ? 'active' : ''} flex items-start gap-2.5`}
                >
                  <span className="w-8 h-8 rounded-lg bg-[#EFF4FF] text-[#0F2BFF] border border-[#BFDBFE] flex items-center justify-center shrink-0 mt-0.5">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                      <path d="M14 14h3v3h-3z" />
                      <path d="M20 14v3h-3" />
                      <path d="M14 20h7" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[#0F172A] truncate">UPI / QR code</span>
                    <span className="block text-[11px] text-[#64748B] truncate mt-0.5">Scan &amp; Pay T+0</span>
                  </span>
                </button>

                {hasBankTransfer && (
                  <button
                    type="button"
                    onClick={() => setActiveOpt('bank')}
                    className={`mmp-pc-method-card ${method === 'bank' ? 'active' : ''} flex items-start gap-2.5`}
                  >
                    <span className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center shrink-0 mt-0.5">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="3" y1="22" x2="21" y2="22" />
                        <line x1="6" y1="18" x2="6" y2="11" />
                        <line x1="10" y1="18" x2="10" y2="11" />
                        <line x1="14" y1="18" x2="14" y2="11" />
                        <line x1="18" y1="18" x2="18" y2="11" />
                        <polygon points="12 2 20 7 4 7" />
                      </svg>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-[#0F172A] truncate">Direct bank</span>
                      <span className="block text-[11px] text-[#64748B] truncate mt-0.5">IMPS / NEFT</span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveOpt('crypto')}
                  className={`mmp-pc-method-card ${method === 'crypto' ? 'active' : ''} flex items-start gap-2.5`}
                >
                  <span className="w-8 h-8 rounded-lg bg-[#FFF7ED] text-[#EA580C] border border-[#FED7AA] flex items-center justify-center shrink-0 mt-0.5">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M9.5 8h4a2 2 0 0 1 0 4h-4h4.5a2 2 0 0 1 0 4h-4.5" />
                      <line x1="11" y1="6.5" x2="11" y2="17.5" />
                      <line x1="13" y1="6.5" x2="13" y2="17.5" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[#0F172A] truncate">Crypto</span>
                    <span className="block text-[11px] text-[#64748B] truncate mt-0.5">USDT, BTC, ETH</span>
                  </span>
                </button>
              </div>

              {/* METHOD A: UPI / QR CODE */}
              {method === 'upi' && (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-5">
                    {/* Live Scannable QR Box with Cobalt Corner Reticles */}
                    <div className="relative w-40 h-40 p-3 rounded-2xl bg-white border border-[#E2E8F0] shrink-0 flex items-center justify-center">
                      <span className="w-3 h-3 border-t-2 border-l-2 border-[#0F2BFF] rounded-tl absolute top-1.5 left-1.5" />
                      <span className="w-3 h-3 border-t-2 border-r-2 border-[#0F2BFF] rounded-tr absolute top-1.5 right-1.5" />
                      <span className="w-3 h-3 border-b-2 border-l-2 border-[#0F2BFF] rounded-bl absolute bottom-1.5 left-1.5" />
                      <span className="w-3 h-3 border-b-2 border-r-2 border-[#0F2BFF] rounded-br absolute bottom-1.5 right-1.5" />
                      <div className="mmp-qr-scan-bar" />
                      {upiQrValue ? (
                        <QRCode
                          value={upiQrValue}
                          size={132}
                          style={{ height: '100%', width: '100%' }}
                          fgColor="#0F172A"
                          bgColor="#FFFFFF"
                        />
                      ) : (
                        <span className="text-[11px] text-[#64748B]">Loading QR...</span>
                      )}
                    </div>

                    {/* 3-Step Scan Guide */}
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="text-[11px] font-mono-code font-semibold uppercase tracking-wider text-[#64748B]">
                        How to pay via UPI QR
                      </div>
                      <ol className="space-y-2 text-xs text-[#0F172A]">
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#EFF4FF] border border-[#BFDBFE] text-[#0F2BFF] font-mono-code text-[11px] font-bold flex items-center justify-center shrink-0">
                            1
                          </span>
                          <span className="leading-relaxed">
                            Open any UPI app on your phone and tap <strong>Scan QR</strong>.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#EFF4FF] border border-[#BFDBFE] text-[#0F2BFF] font-mono-code text-[11px] font-bold flex items-center justify-center shrink-0">
                            2
                          </span>
                          <span className="leading-relaxed">
                            Point camera at QR &mdash; <strong>&#8377;{formattedAmount}</strong> is auto-locked.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] font-mono-code text-[11px] font-bold flex items-center justify-center shrink-0">
                            3
                          </span>
                          <span className="leading-relaxed">
                            Authorize with UPI PIN for instant <strong>T+0 settlement</strong>.
                          </span>
                        </li>
                      </ol>
                    </div>
                  </div>

                  {/* 1-Click Copy Merchant VPA Bar */}
                  <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Direct Merchant VPA
                      </div>
                      <div className="font-mono-code text-xs font-semibold text-[#0F172A] truncate">
                        {upiId || 'Loading...'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCopy(upiId, 'Merchant VPA copied')}
                      className="px-3 py-1.5 rounded-lg bg-[#EFF4FF] hover:bg-[#DBEAFE] text-[#0F2BFF] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                      <span>Copy VPA</span>
                    </button>
                  </div>
                </div>
              )}

              {/* METHOD B: DIRECT BANK TRANSFER */}
              {method === 'bank' && hasBankTransfer && (
                <DirectBankPanel
                  bankName={bankName}
                  bankBranch={bankBranch}
                  bankAcc={bankAcc}
                  bankIfsc={bankIfsc}
                  onCopy={onCopy}
                />
              )}

              {/* METHOD C: CRYPTO CURRENCY */}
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
                  onCopy={onCopy}
                />
              )}

              {/* Link Payment Customer Info (only shown for Payment Links) */}
              {isLinkPayment && (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Customer Receipt Details
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="Full Name *"
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#CBD5E1] text-xs font-medium text-[#0F172A]"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-Digit Mobile *"
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#CBD5E1] font-mono-code text-xs font-medium text-[#0F172A]"
                    />
                  </div>
                  {custDetailsErr && (
                    <p className="text-[11px] font-semibold text-red-600">{custDetailsErr}</p>
                  )}
                </div>
              )}
            </div>

            {/* PC Primary CTA */}
            <div className="pt-2">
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
          />
        )}
      </section>
    </div>
  );
}
