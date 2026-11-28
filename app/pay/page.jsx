'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { CONFIG } from '@/lib/config';
import { supabase } from '@/lib/supabase';
import { formatRefId, generateOrderId } from '@/lib/orderId';
import { isSubscriptionOrder } from '@/lib/subscriptionOrders';
import {
  MyMobPayFlatMark,
  CelebrationCanvas,
  playConfirmationChime,
} from '@/components/CheckoutShared';

const DesktopCheckoutView = dynamic(() => import('@/components/DesktopCheckoutView'), {
  ssr: false,
});
const MobileCheckoutView = dynamic(() => import('@/components/MobileCheckoutView'), {
  ssr: false,
});

/* ── Legacy MyMobPay Logo for Auth/Status Card States ───────── */
const MyMobPayLogo = ({ textColor = '#0f172a', size = 22 }) => (
  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 9, lineHeight: 1, userSelect: 'none' }}>
    <MyMobPayFlatMark className="w-8 h-8" />
    <span
      style={{
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        fontWeight: 800,
        fontSize: size,
        color: textColor || '#0f172a',
        letterSpacing: '-0.02em',
        display: 'inline-block',
      }}
    >
      MyMob<span style={{ color: '#0F2BFF' }}>Pay</span>
    </span>
  </div>
);

/* ── Robust UPI VPA Resolver (Safeguard against 'pending@upi' or empty VPA) ── */
function getValidUpiId(merchant) {
  const vpa = merchant?.upi_id?.trim();
  if (vpa && vpa !== 'pending@upi' && vpa.includes('@') && !vpa.startsWith('pending@')) {
    return vpa;
  }
  return CONFIG.upiId || '';
}

/* ── UPI deep-link builder ──────────────────────────────────── */
function buildUpiLink(appId, amount, orderId, merchant, isMandate) {
  const pa = getValidUpiId(merchant);
  const rawPn =
    merchant?.business_name && merchant.business_name !== 'Demo Store'
      ? merchant.business_name
      : CONFIG.businessName && CONFIG.businessName !== 'Demo Store'
      ? CONFIG.businessName
      : 'MyMobPay';
  const pn = encodeURIComponent(rawPn);
  const upath = isMandate ? 'mandate' : 'pay';
  let qs = `pa=${pa}&pn=${pn}&am=${amount}&cu=INR&tn=${orderId}`;
  if (isMandate) {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    const ds = String(d.getDate()).padStart(2, '0') + String(d.getMonth() + 1).padStart(2, '0') + d.getFullYear();
    qs += `&validitystart=${ds}&recur=MONTHLY&amrule=EXACT&share=Y`;
  }
  const amap = {
    gpay: 'com.google.android.apps.nbu.paisa.user',
    phonepe: 'com.phonepe.app',
    paytm: 'net.one97.paytm',
    bhim: 'in.org.npci.upiapp',
  };
  const imap = {
    gpay: `gpay://upi/${upath}?${qs}`,
    phonepe: `phonepe://${upath}?${qs}`,
    paytm: `paytmmp://upi/${upath}?${qs}`,
    bhim: `upi://${upath}?${qs}`,
  };
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
    const pkg = amap[appId];
    return pkg
      ? `intent://upi/${upath}?${qs}#Intent;scheme=upi;package=${pkg};end;`
      : `intent://upi/${upath}?${qs}#Intent;scheme=upi;end;`;
  }
  return imap[appId] || `upi://${upath}?${qs}`;
}

/* ── UPI QR string — always upi:// (NOT device deep-link) ─── */
function buildUpiQrValue(amount, orderId, merchant, isMandate) {
  const pa = getValidUpiId(merchant);
  const rawPn =
    merchant?.business_name && merchant.business_name !== 'Demo Store'
      ? merchant.business_name
      : CONFIG.businessName && CONFIG.businessName !== 'Demo Store'
      ? CONFIG.businessName
      : 'MyMobPay';
  const pn = encodeURIComponent(rawPn);
  const upath = isMandate ? 'mandate' : 'pay';
  let qs = `pa=${pa}&pn=${pn}&am=${amount}&cu=INR&tn=${orderId}`;
  if (isMandate) {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    const ds = String(d.getDate()).padStart(2, '0') + String(d.getMonth() + 1).padStart(2, '0') + d.getFullYear();
    qs += `&validitystart=${ds}&recur=MONTHLY&amrule=EXACT&share=Y`;
  }
  return `upi://${upath}?${qs}`;
}

function formatReceiptStamp(dateObj) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(dateObj || new Date());
  } catch {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

/* ──────────────────────────────────────────────────────────────
   Main Checkout Component (Unified PC Split Card + Mobile UI)
────────────────────────────────────────────────────────────── */
function PayPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const params = useParams();

  const rawParamApiKey = searchParams.get('api_key') || searchParams.get('key') || '';
  const paramApiKey = rawParamApiKey === 'undefined' || rawParamApiKey === 'null' ? '' : rawParamApiKey;
  const paramAmount = searchParams.get('amount') || '';
  const paramProject =
    searchParams.get('project') ||
    searchParams.get('merchant') ||
    searchParams.get('biz') ||
    searchParams.get('business_name') ||
    searchParams.get('store') ||
    '';
  const rawParamCallback =
    searchParams.get('callback') ||
    searchParams.get('callback_url') ||
    searchParams.get('redirect_url') ||
    searchParams.get('return_url') ||
    searchParams.get('redirect') ||
    '';
  const paramCallback =
    rawParamCallback && !rawParamCallback.includes('/webhook') && !rawParamCallback.includes('webhook_url')
      ? rawParamCallback
      : '';
  const paramName = searchParams.get('name') || '';
  const paramPhone = searchParams.get('phone') || '';
  const paramEmail = searchParams.get('email') || searchParams.get('customer_email') || '';
  const paramRef = searchParams.get('ref') || '';
  const paramNote = searchParams.get('note') || '';
  const paramLid = searchParams.get('lid') || '';
  const paramToken = searchParams.get('token') || '';
  const paramOrderId = searchParams.get('order_id') || searchParams.get('id') || '';
  const cleanParamOrderId = (paramOrderId || '').trim().replace(/^[-#]+/, '');
  const paramMethod = searchParams.get('method') || searchParams.get('payment_method') || '';
  const initialMethod = ['upi', 'bank', 'crypto'].includes((paramMethod || '').toLowerCase())
    ? paramMethod.toLowerCase()
    : 'upi';

  const routeToken = (params?.token || paramToken || '').trim();
  const hasToken = Boolean(routeToken && /^[0-9a-fA-F]{24,}$/.test(routeToken));
  const [tokenExpiredData, setTokenExpiredData] = useState(null);
  const [tokenError, setTokenError] = useState(null);

  /* Core state */
  const [merchant, setMerchant] = useState(null);
  const [orderId, setOrderId] = useState(cleanParamOrderId || null);
  const [orderAmount, setOrderAmount] = useState(paramAmount ? parseFloat(paramAmount) : null);
  const [orderMode, setOrderMode] = useState('live');
  const [orderNote, setOrderNote] = useState(paramNote);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  /* Entry form state (when visiting without pre-set amount) */
  const [amount, setAmount] = useState(paramAmount);
  const [custName, setCustName] = useState(paramName);
  const [custPhone, setCustPhone] = useState(paramPhone);
  const [custEmail, setCustEmail] = useState(paramEmail);

  /* Active payment method ('upi' | 'bank' | 'crypto') & crypto network */
  const [activeMethod, setActiveMethod] = useState(initialMethod);
  const [cryptoToken, setCryptoToken] = useState('USDT');

  /* Checkout flow stage inside vPay ('pay' | 'verifying' | 'confirmed') */
  const [checkoutStage, setCheckoutStage] = useState('pay');
  const [verifySeconds, setVerifySeconds] = useState(20);
  const [celebrationKey, setCelebrationKey] = useState(0);
  const [verifiedUtr, setVerifiedUtr] = useState('');
  const [okTime, setOkTime] = useState('');

  /* Track whether this session is a direct payment link */
  const [isLinkPayment, setIsLinkPayment] = useState(Boolean(hasToken || paramLid));
  const [custDetailsErr, setCustDetailsErr] = useState('');

  /* View navigation: 'vChecking' | 'vPaidExpired' | 'vPay' | 'vExp' | 'vNotFound' | 'vTokenExpired' */
  const [curView, setCurView] = useState(cleanParamOrderId || hasToken || paramRef ? 'vChecking' : 'vPay');
  const [paidOrderData, setPaidOrderData] = useState(null);
  const [checkMsg, setCheckMsg] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  /* Session Countdown Timer — 5 minutes (300s) persisted via sessionStorage */
  const SESSION_SECS = 300;
  const TIMER_KEY = `mmp_timer_${cleanParamOrderId || 'sess'}`;
  const [timeLeft, setTimeLeft] = useState(() => {
    if (typeof window === 'undefined') return SESSION_SECS;
    try {
      const stored = sessionStorage.getItem(TIMER_KEY);
      if (stored) {
        const { startedAt } = JSON.parse(stored);
        if (startedAt && typeof startedAt === 'number') {
          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          const remaining = SESSION_SECS - elapsed;
          if (remaining > 0) return remaining;
          sessionStorage.removeItem(TIMER_KEY);
        }
      }
    } catch {}
    return SESSION_SECS;
  });

  /* UTR, Promo, Crypto & Toast state */
  const [utr, setUtr] = useState('');
  const [utrBusy, setUtrBusy] = useState(false);
  const [utrMsg, setUtrMsg] = useState('');

  const [showPromo, setShowPromo] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoMsg, setPromoMsg] = useState('');

  const [txHash, setTxHash] = useState('');
  const [txBusy, setTxBusy] = useState(false);
  const [txMsg, setTxMsg] = useState('');

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  const autoCreated = useRef(false);
  const [tempId, setTempId] = useState(cleanParamOrderId || '');

  useEffect(() => {
    if (!cleanParamOrderId) {
      setTempId(generateOrderId('order'));
    }
  }, [cleanParamOrderId]);

  const showToast = (msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2600);
  };

  const handleCopyText = (text, message) => {
    if (!text) return;
    try {
      navigator.clipboard?.writeText(String(text).trim());
      navigator.vibrate?.(20);
    } catch {}
    showToast(message || 'Copied to clipboard');
  };

  const validateCustomerDetails = () => {
    if (!isLinkPayment) return true;
    const name = (custName || '').trim();
    const phone = (custPhone || '').trim();
    if (!name) {
      setCustDetailsErr('Please enter your full name');
      return false;
    }
    if (!phone || phone.length < 10) {
      setCustDetailsErr('Please enter a valid 10-digit mobile number');
      return false;
    }
    setCustDetailsErr('');
    return true;
  };

  /* Derived values */
  const isMandate = false;
  const displayAmt = orderAmount ?? (amount ? parseFloat(amount) : null);
  const activeId = (orderId || cleanParamOrderId || tempId).replace(/^[-#]+/, '');
  const isPlatformKey = (paramApiKey || '').replace(/^(test_|live_)/, '') === CONFIG.platformApiKey;
  const isSetupOrSubscription = Boolean(orderNote && orderNote.includes('Subscription'));

  const upiId = getValidUpiId(merchant);
  const rawBizName =
    isPlatformKey || isSetupOrSubscription
      ? 'MyMobPay'
      : merchant?.business_name && merchant.business_name !== 'Demo Store'
      ? merchant.business_name
      : paramProject || (CONFIG.businessName && CONFIG.businessName !== 'Demo Store' ? CONFIG.businessName : 'Merchant');
  const bizName = rawBizName === 'Demo Store' ? (isPlatformKey || isSetupOrSubscription ? 'MyMobPay' : 'Merchant') : rawBizName;
  const bizInitial = (bizName || 'M').charAt(0).toUpperCase();
  const bankAcc = (merchant?.bank_account_number || '').trim();
  const bankIfsc = (merchant?.bank_ifsc || '').trim();
  const bankName = merchant?.bank_account_name || bizName;
  const bankBranch = merchant?.bank_name || '';
  const hasBankTransfer = Boolean(merchant?.enable_bank_transfer !== false && bankAcc && bankIfsc);
  const cryptoWallet = merchant?.crypto_wallet_address || CONFIG.defaultCryptoWallet;
  const upiQrValue = displayAmt ? buildUpiQrValue(displayAmt, activeId, merchant, isMandate) : '';

  const formattedAmount = (typeof displayAmt === 'number' && !isNaN(displayAmt) ? displayAmt : parseFloat(displayAmt) || 0).toLocaleString(
    'en-IN',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );

  /* ── Load merchant branding ── */
  useEffect(() => {
    if (hasToken) return;
    const key = (paramApiKey || CONFIG.platformApiKey || '').replace(/^(test_|live_)/, '');
    if (!key) return;

    fetch(`/api/merchant?key=${encodeURIComponent(key)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.business_name) {
          if (data.business_name === 'Demo Store') {
            data.business_name = key === CONFIG.platformApiKey ? 'MyMobPay' : 'Merchant';
          }
          setMerchant((prev) => ({ ...prev, ...data }));
        } else {
          supabase
            .from('merchants')
            .select(
              'id, business_name, upi_id, theme_color, sandbox_mode, bank_account_number, bank_ifsc, bank_account_name, bank_name, enable_bank_transfer, crypto_wallet_address, crypto_network'
            )
            .eq('api_key', key)
            .single()
            .then(({ data: sbData }) => {
              if (sbData) {
                if (sbData.business_name === 'Demo Store') {
                  sbData.business_name = key === CONFIG.platformApiKey ? 'MyMobPay' : 'Merchant';
                }
                setMerchant(sbData);
              }
            });
        }
      })
      .catch(() => {
        supabase
          .from('merchants')
          .select(
            'id, business_name, upi_id, theme_color, sandbox_mode, bank_account_number, bank_ifsc, bank_account_name, bank_name, enable_bank_transfer, crypto_wallet_address, crypto_network'
          )
          .eq('api_key', key)
          .single()
          .then(({ data: sbData }) => {
            if (sbData) {
              if (sbData.business_name === 'Demo Store') {
                sbData.business_name = key === CONFIG.platformApiKey ? 'MyMobPay' : 'Merchant';
              }
              setMerchant(sbData);
            }
          });
      });
  }, [paramApiKey, hasToken]);

  /* ── Fallback away from Bank if unconfigured ── */
  useEffect(() => {
    if (merchant && !hasBankTransfer && activeMethod === 'bank') {
      setActiveMethod('upi');
    }
  }, [hasBankTransfer, merchant, activeMethod]);

  /* ── Resolve whether a merchant return/callback URL exists ── */
  const resolveReturnUrl = (explicitId, explicitCallback) => {
    const targetId = explicitId || orderId || activeId;
    const cleanId = (targetId || '').trim().replace(/^[-#]+/, '');
    let cb =
      explicitCallback ||
      (typeof window !== 'undefined'
        ? localStorage.getItem(`callback_${cleanId}`) || localStorage.getItem(`callback_${targetId}`) || paramCallback
        : '') ||
      paramCallback;
    if (cb && (cb.includes('/webhook') || cb.includes('webhook_url') || cb.includes('/api/'))) {
      cb = '';
    }
    if (!cb && isSetupOrSubscription) {
      cb = typeof window !== 'undefined' ? `${window.location.origin}/dashboard` : '/dashboard';
    }
    return { cb, cleanId };
  };

  const hasReturnTarget = Boolean(
    paramCallback ||
      isSetupOrSubscription ||
      (typeof window !== 'undefined' && activeId && localStorage.getItem(`callback_${activeId}`))
  );

  /* ── Return / Navigation Handler ── */
  const handleReturn = (explicitId, explicitCallback) => {
    const { cb, cleanId } = resolveReturnUrl(explicitId, explicitCallback);

    if (cb) {
      let resolved = cb.trim();
      if (!/^https?:\/\//i.test(resolved) && !resolved.startsWith('/')) {
        resolved = `https://${resolved}`;
      }
      try {
        const url = new URL(resolved, window.location.origin);
        url.searchParams.set('status', confirmed || checkoutStage === 'confirmed' ? 'verified' : 'cancelled');
        if (cleanId) url.searchParams.set('order_id', cleanId);
        if (verifiedUtr) url.searchParams.set('utr', verifiedUtr);
        window.location.href = url.toString();
        return;
      } catch {
        window.location.href = cb;
        return;
      }
    }

    if (confirmed || checkoutStage === 'confirmed') {
      if (cleanId) {
        router.replace(`/status/${cleanId}`);
        return;
      }
    }

    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }

    router.replace(cleanId ? `/status/${cleanId}` : '/');
  };

  /* ── Success Handler (Transitions in-place to Stage 3 'confirmed' with Celebration) ── */
  function handleSuccess(verifiedId, verifiedCallback, incomingUtr) {
    if (confirmed) return;
    setConfirmed(true);
    setOkTime(formatReceiptStamp(new Date()));
    const finalUtr = incomingUtr || utr || (orderMode === 'test' ? `TEST_${Math.floor(100000000000 + Math.random() * 900000000000)}` : 'VERIFIED');
    setVerifiedUtr(finalUtr);
    setCheckoutStage('confirmed');
    setCurView('vPay');
    setCelebrationKey((k) => k + 1);
    playConfirmationChime();

    const targetId = verifiedId || orderId || activeId;
    const cleanId = (targetId || '').trim().replace(/^[-#]+/, '');
    const cb =
      verifiedCallback ||
      (typeof window !== 'undefined'
        ? localStorage.getItem(`callback_${cleanId}`) || localStorage.getItem(`callback_${targetId}`) || paramCallback
        : '');
    if (cb && cleanId && typeof window !== 'undefined' && !cb.includes('/webhook') && !cb.includes('webhook_url')) {
      try {
        localStorage.setItem(`callback_${cleanId}`, cb);
      } catch {}
    }
    try {
      navigator.vibrate?.(40);
    } catch {}
  }

  /* ── Scrub sensitive API keys from browser address bar ── */
  useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.search.includes('key=') || window.location.search.includes('api_key='))) {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('key');
        cleanUrl.searchParams.delete('api_key');
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
      } catch {}
    }
  }, []);

  /* ── Auto-create / Hydrate order ── */
  useEffect(() => {
    if (autoCreated.current || hasToken || cleanParamOrderId || paramRef) return;
    if (paramAmount && parseFloat(paramAmount) > 0) {
      autoCreated.current = true;
      createOrder(parseFloat(paramAmount), paramName, paramPhone, paramRef, paramNote, paramCallback, paramProject, paramLid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanParamOrderId, paramAmount, paramRef, hasToken]);

  /* ── Token-based Payment Link Loader ── */
  useEffect(() => {
    if (!hasToken) return;
    let isMounted = true;
    setCurView('vChecking');

    async function loadTokenLink() {
      try {
        const res = await fetch(`/api/pay/${encodeURIComponent(routeToken)}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' },
        });
        const data = await res.json();
        if (!isMounted) return;

        if (res.status === 404) {
          setTokenError(data.error || 'Payment link not found or invalid.');
          setCurView('vNotFound');
          return;
        }
        if (res.status === 410 || data.code === 'EXPIRED' || data.code === 'CANCELLED') {
          setTokenExpiredData(data);
          setCurView('vTokenExpired');
          return;
        }
        if (data.code === 'PAID' || data.status === 'paid') {
          const paidTime = new Date(data.paid_at || data.created_at).getTime();
          const isPost24h = data.isPostPaymentExpired || (!isNaN(paidTime) && Date.now() - paidTime > 24 * 60 * 60 * 1000);
          if (isPost24h) {
            setCurView('vNotFound');
            return;
          }
          setPaidOrderData({
            amount: data.amount_in_rupees || (Number(data.amount) / 100).toFixed(2),
            orderId: data.order_id || routeToken,
            verified_at: data.paid_at,
            title: data.title,
            merchant_name: data.merchant_name,
          });
          setCurView('vPaidExpired');
          return;
        }

        if (res.ok && (data.status === 'active' || data.status === 'processing' || data.success)) {
          let finalOrderId = data.order_id || null;
          let finalAmount = parseFloat(data.amount_in_rupees || (Number(data.amount) / 100).toFixed(2));
          try {
            const startRes = await fetch(`/api/pay/${encodeURIComponent(routeToken)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            });
            const startData = await startRes.json();
            if (startData?.code === 'PAID' || startData?.status === 'paid') {
              setPaidOrderData({
                amount: startData.amount_in_rupees || (Number(startData.amount) / 100).toFixed(2) || finalAmount,
                orderId: startData.order_id || finalOrderId || routeToken,
                verified_at: startData.paid_at,
                title: data.title,
                merchant_name: data.merchant_name,
              });
              setCurView('vPaidExpired');
              return;
            }
            if (startRes.ok && startData.order_id) {
              finalOrderId = startData.order_id;
              if (startData.amount_in_rupees) finalAmount = parseFloat(startData.amount_in_rupees);
            }
          } catch {}

          if (!isMounted) return;
          setOrderId(finalOrderId || routeToken);
          setOrderAmount(finalAmount);
          if (data.title) setOrderNote(data.title);
          if (data.customer_name) setCustName(data.customer_name);
          if (data.customer_phone) setCustPhone(data.customer_phone);
          if (data.customer_email || data.metadata?.customer_email) setCustEmail(data.customer_email || data.metadata?.customer_email);
          setIsLinkPayment(true);

          if (data.merchant) {
            setMerchant((prev) => ({ ...prev, ...data.merchant, id: data.merchant_id || prev?.id }));
          }
          if (data.remaining_seconds && data.remaining_seconds > 0) {
            setTimeLeft(data.remaining_seconds);
          }
          setCurView('vPay');
        } else {
          setTokenError(data.error || 'Unable to load payment link.');
          setCurView('vNotFound');
        }
      } catch {
        if (!isMounted) return;
        setTokenError('Failed to connect to gateway server.');
        setCurView('vNotFound');
      }
    }

    loadTokenLink();
    return () => {
      isMounted = false;
    };
  }, [hasToken, routeToken]);

  /* ── Existing Order / Ref Status Hydration ── */
  useEffect(() => {
    if (hasToken) return;
    const lookupTarget = cleanParamOrderId || paramRef;
    if (!lookupTarget) return;

    let isMounted = true;
    setCurView('vChecking');

    fetch(`/api/orders?id=${encodeURIComponent(lookupTarget)}&_t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache' },
    })
      .then(async (res) => {
        if (!isMounted) return;
        if (!res.ok) {
          if (res.status === 410) {
            setCurView('vExp');
            return;
          }
          if (cleanParamOrderId) {
            setCurView('vNotFound');
            return;
          }
          if (paramAmount && parseFloat(paramAmount) > 0 && !autoCreated.current) {
            autoCreated.current = true;
            createOrder(parseFloat(paramAmount), paramName, paramPhone, paramRef, paramNote, paramCallback, paramProject, paramLid);
            setCurView('vPay');
            return;
          }
          setCurView('vNotFound');
          return;
        }

        const data = await res.json();
        if (!isMounted) return;

        if (data.status === 'verified' || data.status === 'completed' || data.status === 'paid') {
          const paidTime = new Date(data.verified_at || data.created_at).getTime();
          const isPost24h = data.isPostPaymentExpired || (!isNaN(paidTime) && Date.now() - paidTime > 24 * 60 * 60 * 1000);
          if (isPost24h) {
            setCurView('vNotFound');
            return;
          }
          setPaidOrderData(data);
          setCurView('vPaidExpired');
          return;
        }
        if (data.status === 'expired' || data.status === 'cancelled') {
          setCurView('vExp');
          return;
        }
        if (data.created_at && data.status === 'pending') {
          const ageMs = Date.now() - new Date(data.created_at).getTime();
          if (!isNaN(ageMs) && ageMs > 15 * 60 * 1000) {
            setCurView('vExp');
            return;
          }
        }
        autoCreated.current = true;
        if (data.orderId) setOrderId(data.orderId);
        if (data.amount != null) setOrderAmount(parseFloat(data.amount));
        if (data.note) setOrderNote(data.note);
        const isSub = isSubscriptionOrder({ note: data.note, project: data.project });
        setOrderMode(isSub ? 'live' : data.mode || 'live');
        if (data.payment_link_id || data.is_payment_link || data.token || paramLid) setIsLinkPayment(true);
        if (data.merchant) setMerchant((prev) => ({ ...prev, ...data.merchant }));
        setCurView('vPay');
      })
      .catch(() => {
        if (isMounted) {
          setCurView(cleanParamOrderId ? 'vNotFound' : 'vPay');
        }
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasToken, cleanParamOrderId, paramRef, paramAmount]);

  /* ── Real-time order verification polling + Supabase Realtime ── */
  useEffect(() => {
    const activeTarget = orderId || cleanParamOrderId;
    if (!activeTarget || confirmed) return;

    let isMounted = true;

    const checkOrderStatus = async () => {
      try {
        const res = await fetch(`/api/orders?id=${encodeURIComponent(activeTarget)}&_t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Pragma': 'no-cache' },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted && data && (data.status === 'verified' || data.status === 'completed' || data.status === 'paid')) {
          handleSuccess(data.orderId || activeTarget, data.callback_url, data.utr || data.customer_utr);
        }
      } catch {}
    };

    const interval = setInterval(checkOrderStatus, 1000);
    const onVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkOrderStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    let channel = null;
    try {
      channel = supabase
        .channel(`order-status-${activeTarget}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${activeTarget}` },
          (payload) => {
            const newRow = payload?.new;
            if (isMounted && newRow && (newRow.status === 'verified' || newRow.status === 'completed' || newRow.status === 'paid')) {
              handleSuccess(newRow.id || activeTarget, newRow.callback_url, newRow.utr || newRow.customer_utr);
            }
          }
        )
        .subscribe();
    } catch {}

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, cleanParamOrderId, confirmed]);

  /* ── Global 05:00 Expiry Timer ── */
  useEffect(() => {
    if (curView !== 'vPay' || checkoutStage === 'confirmed') return;

    try {
      const stored = sessionStorage.getItem(TIMER_KEY);
      let isValidStored = false;
      if (stored) {
        const { startedAt } = JSON.parse(stored);
        if (startedAt && typeof startedAt === 'number') {
          const remaining = SESSION_SECS - Math.floor((Date.now() - startedAt) / 1000);
          if (remaining > 0) {
            isValidStored = true;
            setTimeLeft(remaining);
          }
        }
      }
      if (!isValidStored && !hasToken) {
        sessionStorage.setItem(TIMER_KEY, JSON.stringify({ startedAt: Date.now() }));
      }
    } catch {}

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          try {
            sessionStorage.removeItem(TIMER_KEY);
          } catch {}
          setCurView('vExp');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curView, checkoutStage, hasToken]);

  /* ── Stage 2: 20-Second Auto-Verification Window Timer & Live Re-Query ── */
  useEffect(() => {
    if (curView !== 'vPay' || checkoutStage !== 'verifying' || confirmed) return;
    setVerifySeconds(20);
    setCheckMsg('');

    const secTimer = setInterval(() => {
      setVerifySeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    // For live orders, also probe /api/orders/check-status periodically during the 20s window
    let checkTimer = null;
    if (orderMode !== 'test') {
      const probeBackend = async () => {
        const targetId = orderId || activeId;
        if (!targetId) return;
        try {
          const res = await fetch('/api/orders/check-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ order_id: targetId }),
          });
          const data = await res.json();
          if (res.ok && data?.verified) {
            handleSuccess(targetId, data?.order?.callback_url, data?.order?.utr || data?.order?.customer_utr);
          }
        } catch {}
      };
      probeBackend();
      checkTimer = setInterval(probeBackend, 4000);
    }

    return () => {
      clearInterval(secTimer);
      if (checkTimer) clearInterval(checkTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curView, checkoutStage, confirmed, orderMode, orderId]);

  /* ── Stage Transitions ── */
  const handleStartVerifying = () => {
    if (!validateCustomerDetails()) return;
    setUtrMsg('');
    setCheckMsg('');
    setCheckoutStage('verifying');
  };

  const handleBackToPay = () => {
    setCheckoutStage('pay');
  };

  /* ── Manual Status Check / Test Simulation Trigger ── */
  async function triggerChecking() {
    if (isChecking) return;
    setIsChecking(true);
    setCheckMsg('Checking bank settlement...');
    const targetId = orderId || activeId;
    if (!targetId) {
      setIsChecking(false);
      setCheckMsg('Payment session initializing. Please wait.');
      return;
    }

    try {
      const res = await fetch('/api/orders/check-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: targetId }),
      });
      const data = await res.json();
      if (res.ok && data?.verified) {
        setCheckMsg('✓ Payment verified!');
        handleSuccess(targetId, data?.order?.callback_url, data?.order?.utr || data?.order?.customer_utr);
        return;
      }
      setCheckMsg(data?.message || 'Payment pending bank confirmation. Enter your 12-digit UTR below.');
    } catch {
      setCheckMsg('Payment pending bank confirmation. Enter your 12-digit UTR below.');
    } finally {
      setIsChecking(false);
    }
  }

  /* ── Order Creation API ── */
  async function createOrder(amt, name, phone, ref, note, callback, project, lid) {
    setLoading(true);
    setError('');
    const preOrderId = tempId || generateOrderId('order');
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: preOrderId,
          api_key: paramApiKey || CONFIG.platformApiKey,
          amount: amt,
          customer_name: name,
          customer_phone: phone,
          customer_email: (custEmail || '').trim().toLowerCase() || undefined,
          external_ref: ref,
          note,
          callback_url: callback,
          project,
          lid,
          is_mandate: false,
        }),
      });
      const data = await res.json();
      if (res.ok && data) {
        const id = data.order_id || data.orderId || preOrderId;
        const am = data.amount ?? data.orderAmount;
        if (id) {
          setOrderId(id);
          try {
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              const u = new URL(window.location.href);
              u.searchParams.set('order_id', id);
              window.history.replaceState(null, '', u.toString());
            }
          } catch {}
        }
        if (am != null) setOrderAmount(am);
        const isSubFallback = isSubscriptionOrder({ note: data.note, project: data.project });
        setOrderMode(isSubFallback ? 'live' : data.mode || 'live');
        if (data.note) setOrderNote(data.note);
        if (callback && id) localStorage.setItem(`callback_${id}`, callback);
      } else {
        setOrderAmount(amt);
      }
    } catch {
      setOrderAmount(amt);
    } finally {
      setLoading(false);
    }
  }

  /* ── Submit 12-Digit UTR ── */
  const submitUtr = async (e) => {
    if (e) e.preventDefault();
    const clean = utr.replace(/\D/g, '').trim();
    if (clean.length !== 12) {
      showToast('Please enter a valid 12-digit UTR number');
      return;
    }
    setUtrBusy(true);
    setUtrMsg('');
    try {
      const targetId = activeId || orderId || routeToken || cleanParamOrderId || paramRef;
      const r = await fetch('/api/orders/verify-utr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: targetId,
          utr: clean,
          customer_name: (custName || '').trim() || undefined,
          customer_phone: (custPhone || '').trim() || undefined,
          customer_email: (custEmail || '').trim().toLowerCase() || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to submit UTR');
      if (d.verified) {
        setUtrMsg('✓ Payment verified!');
        handleSuccess(targetId, paramCallback, clean);
      } else {
        setUtrMsg(d.message || '✓ UTR saved! Waiting for merchant/bank confirmation.');
        showToast('UTR submitted for verification');
      }
    } catch (err) {
      setUtrMsg(err.message);
      showToast(err.message);
    } finally {
      setUtrBusy(false);
    }
  };

  /* ── Submit Promo Code ── */
  const submitPromo = async (e) => {
    if (e) e.preventDefault();
    if (!promoCode.trim()) return;
    setPromoLoading(true);
    setPromoMsg('');
    try {
      const r = await fetch('/api/coupons/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: activeId, code: promoCode.trim().toUpperCase() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Invalid code');
      setPromoApplied(d.coupon);
      setOrderAmount(d.new_amount);
      setPromoMsg(`✓ Saved \u20B9${d.discount}!`);
    } catch (err) {
      setPromoMsg(err.message);
    } finally {
      setPromoLoading(false);
    }
  };

  /* ── Submit Crypto TX Hash ── */
  const submitTx = async (e) => {
    if (e) e.preventDefault();
    if (!txHash.trim()) return;
    setTxBusy(true);
    setTxMsg('');
    try {
      const r = await fetch('/api/orders/verify-crypto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: activeId, tx_hash: txHash.trim() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      setTxMsg('✓ Transaction submitted!');
      handleSuccess(activeId, paramCallback, txHash.trim());
    } catch (err) {
      setTxMsg(err.message);
    } finally {
      setTxBusy(false);
    }
  };

  /* ── Status Card Views (Checking / Paid / Expired / NotFound) ── */
  if (curView === 'vChecking') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-5">
        <div className="bg-white rounded-2xl p-8 max-w-[400px] w-full text-center border border-[#E2E8F0]">
          <div className="flex justify-center mb-5">
            <MyMobPayLogo />
          </div>
          <div className="w-11 h-11 mx-auto mb-4 border-[3px] border-[#E2E8F0] border-t-[#0F2BFF] rounded-full animate-spin" />
          <h3 className="text-base font-bold text-[#0F172A] mb-1">Verifying payment session...</h3>
          <p className="text-xs text-[#64748B]">Checking order status and security credentials</p>
        </div>
      </div>
    );
  }

  if (curView === 'vPaidExpired') {
    const paidAmt = paidOrderData?.amount ? parseFloat(paidOrderData.amount).toFixed(2) : formattedAmount;
    const paidDt = paidOrderData?.verified_at || paidOrderData?.created_at;
    const formattedPaidTime = paidDt ? formatReceiptStamp(new Date(paidDt)) : 'Settled';
    const activeOrderId = paidOrderData?.orderId || cleanParamOrderId;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-4">
        <div className="bg-white rounded-2xl p-7 max-w-[440px] w-full text-center border border-[#E2E8F0] space-y-5">
          <div className="flex justify-center">
            <MyMobPayLogo />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mx-auto text-[#059669]">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              Already Settled
            </span>
            <h2 className="text-xl font-bold text-[#0F172A]">Payment Already Completed</h2>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              This payment order has already been verified and settled.
            </p>
          </div>

          <dl className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] text-xs text-left">
            <div className="px-4 py-3 flex justify-between">
              <dt className="text-[#64748B]">Order ID</dt>
              <dd className="font-mono-code font-bold text-[#0F172A]">{formatRefId(activeOrderId)}</dd>
            </div>
            <div className="px-4 py-3 flex justify-between">
              <dt className="text-[#64748B]">Amount Settled</dt>
              <dd className="font-extrabold text-[#059669] tabular-nums">&#8377;{paidAmt}</dd>
            </div>
            <div className="px-4 py-3 flex justify-between">
              <dt className="text-[#64748B]">Settled On</dt>
              <dd className="font-medium text-[#0F172A]">{formattedPaidTime}</dd>
            </div>
            {paidOrderData?.utr && (
              <div className="px-4 py-3 flex justify-between">
                <dt className="text-[#64748B]">UTR / Bank Ref</dt>
                <dd className="font-mono-code font-bold text-[#0F172A]">{paidOrderData.utr}</dd>
              </div>
            )}
          </dl>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => window.print?.()}
              className="w-full h-11 rounded-xl mmp-btn-cobalt text-xs font-semibold cursor-pointer"
            >
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                const cb = paidOrderData?.callback_url || paramCallback;
                if (cb) {
                  window.location.href = cb;
                  return;
                }
                if (window.history.length > 1) window.history.back();
                else window.location.href = '/';
              }}
              className="w-full h-11 rounded-xl mmp-btn-outline text-xs font-semibold cursor-pointer"
            >
              {paidOrderData?.callback_url ? 'Return to Merchant' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (curView === 'vExp' || curView === 'vTokenExpired' || curView === 'vNotFound') {
    const isNotFound = curView === 'vNotFound';
    const isCancelled = curView === 'vTokenExpired' && tokenExpiredData?.code === 'CANCELLED';
    const badgeText = isNotFound ? 'Invalid Session' : isCancelled ? 'Link Cancelled' : 'Session Expired';
    const heading = isNotFound
      ? 'Transaction Not Found'
      : isCancelled
      ? 'Payment Link Cancelled'
      : 'Payment Session Expired';
    const desc = isNotFound
      ? tokenError || 'The payment session or link could not be found.'
      : isCancelled
      ? 'This payment link was cancelled by the merchant.'
      : 'This checkout session has expired and can no longer accept payments.';

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-4">
        <div className="bg-white rounded-2xl p-7 max-w-[440px] w-full text-center border border-[#E2E8F0] space-y-5">
          <div className="flex justify-center">
            <MyMobPayLogo />
          </div>
          <div className="w-16 h-16 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center mx-auto text-[#EA580C]">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#64748B] text-[11px] font-semibold mb-2">
              {badgeText}
            </span>
            <h2 className="text-xl font-bold text-[#0F172A]">{heading}</h2>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{desc}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = tokenExpiredData?.redirect_url || paramCallback;
              if (target) {
                window.location.href = target;
                return;
              }
              if (window.history.length > 1) window.history.back();
              else window.location.href = '/';
            }}
            className="w-full h-11 rounded-xl mmp-btn-cobalt text-xs font-semibold cursor-pointer"
          >
            {tokenExpiredData?.redirect_url || paramCallback ? 'Return to Merchant' : 'Close'}
          </button>
        </div>
      </div>
    );
  }

  /* ── Entry Form (when loaded directly with no amount / order ID) ── */
  if (!orderId && !displayAmt) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="sticky top-0 z-40 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-2.5">
          <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-2.5">
            <Link href="/" className="inline-flex items-center gap-2">
              <MyMobPayFlatMark className="w-8 h-8" />
              <span className="font-bold text-base tracking-tight text-[#0F172A]">
                MyMob<span className="text-[#0F2BFF]">Pay</span>
              </span>
            </Link>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              <span>0% MDR &bull; Direct T+0</span>
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 max-w-[460px] w-full space-y-5">
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">Enter payment amount</h1>
              <p className="text-xs text-[#64748B] mt-1">Generate a direct-to-bank UPI checkout session.</p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!amount || parseFloat(amount) <= 0) {
                  setError('Please enter a valid amount.');
                  return;
                }
                createOrder(parseFloat(amount), custName, custPhone, paramRef, paramNote, paramCallback, paramProject, paramLid);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Amount (INR)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-code text-lg font-bold text-[#64748B]">&#8377;</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    autoFocus
                    value={amount}
                    placeholder="299.00"
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setError('');
                    }}
                    className="w-full h-12 pl-9 pr-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-xl font-bold text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[299, 499, 999, 1999].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setAmount(String(q))}
                    className="h-9 rounded-lg border border-[#E2E8F0] bg-white hover:border-[#0F2BFF] font-mono-code text-xs font-semibold text-[#0F172A] cursor-pointer"
                  >
                    &#8377;{q}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Your name (optional)"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-xs font-medium text-[#0F172A]"
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] font-mono-code text-xs font-medium text-[#0F172A]"
                />
              </div>

              {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

              <button type="submit" disabled={loading} className="w-full h-12 rounded-xl mmp-btn-cobalt text-sm font-semibold cursor-pointer">
                {loading ? 'Creating session...' : 'Generate Payment QR'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  /* ── Timer Formatting ── */
  const formatCountdown = (secs) => {
    const safe = Math.max(0, secs || 0);
    if (safe >= 3600) {
      const h = Math.floor(safe / 3600);
      const m = Math.floor((safe % 3600) / 60);
      const s = safe % 60;
      return `${h}h ${m}m ${String(s).padStart(2, '0')}s`;
    }
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const timerStr = formatCountdown(timeLeft);

  const sharedProps = {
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
    sessionSecs: SESSION_SECS,
    checkoutStage,
    onStartVerifying: handleStartVerifying,
    onBackToPay: handleBackToPay,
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
    confirmedTime: okTime || formatReceiptStamp(new Date()),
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
    onCopy: handleCopyText,
    onReplayCelebration: () => {
      setCelebrationKey((k) => k + 1);
      playConfirmationChime();
    },
    onShowToast: showToast,
  };

  return (
    <div className="bg-[#F8FAFC] text-[#0F172A] min-h-screen w-full max-w-[100vw] overflow-x-hidden flex flex-col">
      {/* Full-Viewport Confetti Celebration Canvas */}
      <CelebrationCanvas triggerKey={celebrationKey} />

      {/* ── MINIMAL TOP BAR (LIGHT MODE ONLY) ── */}
      <header className="sticky top-0 z-40 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-2.5">
        <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link href="/" className="inline-flex items-center gap-2 focus:outline-none">
              <MyMobPayFlatMark className="w-8 h-8" />
              <span className="font-bold text-base tracking-tight text-[#0F172A]">
                MyMob<span className="text-[#0F2BFF]">Pay</span>
              </span>
            </Link>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              <span>0% MDR &bull; Direct T+0</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {orderMode === 'test' && (
              <span className="px-2.5 py-1 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#EA580C] text-[11px] font-semibold">
                Sandbox Mode
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#64748B] text-[11px] font-semibold">
              <svg className="w-3.5 h-3.5 text-[#059669]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>256-Bit SSL Secure</span>
            </span>
          </div>
        </div>
      </header>

      {/* ── MAIN CHECKOUT WORKSPACE ── */}
      <main className="flex-1 w-full flex flex-col justify-start md:justify-center px-0 py-0 md:px-6 md:py-8">
        <DesktopCheckoutView {...sharedProps} activeOpt={activeMethod} setActiveOpt={setActiveMethod} />
        <MobileCheckoutView
          {...sharedProps}
          selectedMethod={activeMethod}
          setSelectedMethod={setActiveMethod}
          buildUpiLink={buildUpiLink}
        />
      </main>

      {/* ── FLAT NOTIFICATION TOAST ── */}
      {toastMsg && (
        <div
          className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#0F172A] text-white border border-slate-700 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold"
          role="status"
          aria-live="polite"
        >
          <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────
   Page Wrapper with Flat-Solid Checkout Tokens & Animations
────────────────────────────────────────────────────────────── */
export default function PayPage() {
  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

        body {
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
          background-color: #F8FAFC;
          color: #0F172A;
        }
        .font-mono-code { font-family: 'JetBrains Mono', monospace; }
        .tabular-nums { font-variant-numeric: tabular-nums; }

        .mmp-btn-cobalt {
          background-color: #0F2BFF;
          color: #FFFFFF;
          border: 1px solid #0F2BFF;
          transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
        }
        .mmp-btn-cobalt:hover { background-color: #0A21CC; border-color: #0A21CC; }
        .mmp-btn-cobalt:active { transform: scale(0.99); }

        .mmp-btn-emerald {
          background-color: #10B981;
          color: #FFFFFF;
          border: 1px solid #10B981;
          transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
        }
        .mmp-btn-emerald:hover { background-color: #059669; border-color: #059669; }
        .mmp-btn-emerald:active { transform: scale(0.99); }

        .mmp-btn-outline {
          background-color: #FFFFFF;
          color: #0F172A;
          border: 1px solid #E2E8F0;
          transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.1s ease;
        }
        .mmp-btn-outline:hover { border-color: #0F2BFF; background-color: #F8FAFC; }
        .mmp-btn-outline:active { transform: scale(0.99); }

        .mmp-pc-method-card {
          background-color: #FFFFFF;
          border: 1.5px solid #E2E8F0;
          border-radius: 14px;
          padding: 12px;
          text-align: left;
          transition: border-color 0.15s ease, background-color 0.15s ease;
          cursor: pointer;
        }
        .mmp-pc-method-card:hover { border-color: #CBD5E1; background-color: #F8FAFC; }
        .mmp-pc-method-card.active { background-color: #EFF4FF; border-color: #0F2BFF; }

        .mmp-mob-upi-tile {
          background-color: #FFFFFF;
          border: 1px solid #E2E8F0;
          border-radius: 12px;
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.1s ease;
          cursor: pointer;
        }
        .mmp-mob-upi-tile:hover { border-color: #0F2BFF; background-color: #F8FAFC; }
        .mmp-mob-upi-tile:active { transform: scale(0.98); }

        .mmp-crypto-net-btn {
          background-color: #FFFFFF;
          border: 1.5px solid #E2E8F0;
          border-radius: 12px;
          padding: 10px 12px;
          text-align: left;
          transition: border-color 0.15s ease, background-color 0.15s ease;
          cursor: pointer;
        }
        .mmp-crypto-net-btn:hover { border-color: #CBD5E1; }
        .mmp-crypto-net-btn.active { background-color: #FFF7ED; border-color: #EA580C; }

        .mmp-seg-cell {
          height: 10px;
          border-radius: 3px;
          background-color: #F1F5F9;
          border: 1px solid #E2E8F0;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .mmp-seg-cell.filled { background-color: #0F2BFF; border-color: #0F2BFF; }
        .mmp-seg-cell.tip { background-color: #10B981; border-color: #10B981; }

        @keyframes mmpQrScanLine {
          0%, 100% { top: 10%; }
          50% { top: 86%; }
        }
        .mmp-qr-scan-bar {
          position: absolute;
          left: 10%;
          right: 10%;
          height: 2px;
          background-color: #0F2BFF;
          animation: mmpQrScanLine 2.6s ease-in-out infinite;
          pointer-events: none;
        }

        @keyframes mmpPanelEnter {
          0% { opacity: 0; transform: translateY(6px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .mmp-animate-panel-in { animation: mmpPanelEnter 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards; }

        @keyframes mmpBadgeSpring {
          0% { transform: scale(0.45); opacity: 0.3; }
          55% { transform: scale(1.12); opacity: 1; }
          78% { transform: scale(0.96); }
          100% { transform: scale(1); opacity: 1; }
        }
        .mmp-animate-badge-spring { animation: mmpBadgeSpring 0.56s cubic-bezier(0.22, 1, 0.36, 1) forwards; }

        @keyframes mmpCheckStroke {
          0% { stroke-dashoffset: 36; }
          100% { stroke-dashoffset: 0; }
        }
        .mmp-animate-check-stroke {
          stroke-dasharray: 36;
          stroke-dashoffset: 36;
          animation: mmpCheckStroke 0.44s cubic-bezier(0.16, 1, 0.3, 1) 0.16s forwards;
        }

        @keyframes mmpRingExpandOne {
          0% { transform: scale(0.92); opacity: 0.9; }
          100% { transform: scale(1.75); opacity: 0; }
        }
        @keyframes mmpRingExpandTwo {
          0% { transform: scale(0.92); opacity: 0.75; }
          100% { transform: scale(2.05); opacity: 0; }
        }
        .mmp-animate-ring-1 { animation: mmpRingExpandOne 1.15s cubic-bezier(0.16, 1, 0.3, 1) 0.1s forwards; }
        .mmp-animate-ring-2 { animation: mmpRingExpandTwo 1.35s cubic-bezier(0.16, 1, 0.3, 1) 0.28s forwards; }

        @keyframes mmpHeadlinePop {
          0% { transform: scale(0.94); opacity: 0.7; }
          60% { transform: scale(1.03); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        .mmp-animate-headline-pop {
          transform-origin: center center;
          animation: mmpHeadlinePop 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.1s forwards;
        }
      `,
        }}
      />
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center flex-col gap-3 text-[#64748B] text-sm font-semibold">
            <div className="w-9 h-9 border-[3px] border-[#E2E8F0] border-t-[#0F2BFF] rounded-full animate-spin" />
            <span>Loading checkout...</span>
          </div>
        }
      >
        <PayPageContent />
      </Suspense>
    </>
  );
}
