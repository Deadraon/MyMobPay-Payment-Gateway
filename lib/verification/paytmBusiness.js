import { supabaseAdmin } from '../supabase.js';
import { syncOrderVerificationToPaymentLink } from '../paymentLinks.js';
import { triggerMerchantWebhook } from '../webhook.js';
import { checkAndProcessSubscription } from '../adminSettings.js';

const DEFAULT_PAYTM_STATUS_URL = 'https://securegw.paytm.in/merchant-status/getTxnStatus';
const POLL_CACHE_MAX = 5000;
const lastPollByOrderId = new Map();

export function isPaytmBusinessFeatureEnabled() {
  return process.env.ENABLE_PAYTM_BUSINESS !== 'false';
}

export function getPaytmStatusUrl() {
  return (process.env.PAYTM_STATUS_URL || DEFAULT_PAYTM_STATUS_URL).trim();
}

export function isValidPaytmMid(mid) {
  if (!mid || typeof mid !== 'string') return false;
  return /^[A-Za-z0-9_-]{8,40}$/.test(mid.trim());
}

export function isValidUpiVpa(vpa) {
  if (!vpa || typeof vpa !== 'string') return false;
  const clean = vpa.trim();
  if (clean === 'pending@upi' || clean.startsWith('pending@')) return false;
  return /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(clean);
}

/**
 * Extracts normalized Paytm Business verification settings from merchant.setup_progress.
 */
export function getPaytmBusinessConfig(merchant) {
  const raw = merchant?.setup_progress?.paytm_business;
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      mid: '',
      upi_id: '',
      last_tested_at: null,
      last_test_status: null,
    };
  }
  const mid = typeof raw.mid === 'string' ? raw.mid.trim() : '';
  const upiId = typeof raw.upi_id === 'string' ? raw.upi_id.trim() : '';
  return {
    enabled: Boolean(raw.enabled && mid),
    mid,
    upi_id: upiId,
    last_tested_at: raw.last_tested_at || null,
    last_test_status: raw.last_test_status || null,
  };
}

/**
 * Resolves the checkout receiving VPA for a merchant.
 * Uses the configured Paytm Business UPI ID when Paytm MID verification is enabled,
 * otherwise falls back to the merchant's primary UPI ID or platform default.
 */
export function getPublicMerchantCheckoutVpa(merchant, fallbackUpi = '') {
  const pb = getPaytmBusinessConfig(merchant);
  if (pb.enabled && isValidUpiVpa(pb.upi_id)) {
    return pb.upi_id;
  }
  if (isValidUpiVpa(merchant?.upi_id)) {
    return merchant.upi_id.trim();
  }
  return fallbackUpi;
}

export function toPaise(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

/**
 * Parses Paytm TXNDATE strings (e.g. "2026-12-05 20:15:32.0") as IST (+05:30)
 * when no timezone offset is present.
 */
export function parsePaytmTxnTimestamp(rawDate) {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const clean = rawDate.trim().replace(/\.\d+$/, '');
  if (!clean) return null;

  if (/[Zz]|[+-]\d{2}:?\d{2}$/.test(clean)) {
    const ts = Date.parse(clean);
    return Number.isNaN(ts) ? null : ts;
  }

  const normalized = clean.includes('T') ? clean : clean.replace(' ', 'T');
  const ts = Date.parse(`${normalized}+05:30`);
  return Number.isNaN(ts) ? null : ts;
}

function recordPollTimestamp(orderId, nowMs) {
  if (lastPollByOrderId.size >= POLL_CACHE_MAX) {
    const oldestKey = lastPollByOrderId.keys().next().value;
    if (oldestKey) lastPollByOrderId.delete(oldestKey);
  }
  lastPollByOrderId.set(orderId, nowMs);
}

export function clearPaytmPollThrottle(orderId) {
  if (orderId) lastPollByOrderId.delete(orderId);
  else lastPollByOrderId.clear();
}

export async function fetchPaytmTransactionStatus(mid, orderId, fetchImpl = fetch) {
  const jsonData = JSON.stringify({ MID: mid, ORDERID: orderId });
  const url = `${getPaytmStatusUrl()}?JsonData=${encodeURIComponent(jsonData)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function defaultPostVerify(updatedOrder) {
  try {
    await syncOrderVerificationToPaymentLink(updatedOrder.id, updatedOrder.utr);
    await checkAndProcessSubscription(updatedOrder, '');
    await triggerMerchantWebhook(updatedOrder.id);
  } catch (err) {
    console.error('[Paytm Business] Post-verification hook error:', err);
  }
}

/**
 * Verifies a pending live order against Paytm's merchant-status endpoint
 * using the merchant's configured Paytm Business MID.
 */
export async function verifyOrderWithPaytmBusiness(order, merchant, options = {}) {
  const {
    force = false,
    minIntervalMs = 3000,
    fetchImpl = fetch,
    db = supabaseAdmin,
    postVerify = defaultPostVerify,
  } = options;

  if (!order || !order.id || order.status !== 'pending') {
    return { verified: false, reason: 'not_pending' };
  }

  if (order.mode === 'test') {
    return { verified: false, reason: 'test_mode_skipped' };
  }

  if (!isPaytmBusinessFeatureEnabled()) {
    return { verified: false, reason: 'feature_disabled' };
  }

  const cfg = getPaytmBusinessConfig(merchant);
  if (!cfg.enabled || !isValidPaytmMid(cfg.mid)) {
    return { verified: false, reason: 'not_configured' };
  }

  const nowMs = Date.now();
  if (!force && minIntervalMs > 0) {
    const lastPolled = lastPollByOrderId.get(order.id);
    if (lastPolled && nowMs - lastPolled < minIntervalMs) {
      return { verified: false, throttled: true, reason: 'throttled' };
    }
  }
  recordPollTimestamp(order.id, nowMs);

  let providerRes;
  try {
    providerRes = await fetchPaytmTransactionStatus(cfg.mid, order.id, fetchImpl);
  } catch (err) {
    console.warn(`[Paytm Business] Status check network error for order ${order.id}:`, err?.message || err);
    return { verified: false, reason: 'network_error' };
  }

  const data = providerRes?.data && typeof providerRes.data === 'object' ? providerRes.data : {};

  if (data.STATUS !== 'TXN_SUCCESS') {
    return {
      verified: false,
      reason: 'not_success',
      providerStatus: data.STATUS || null,
      respMsg: data.RESPMSG || null,
    };
  }

  if (String(data.ORDERID || '').trim() !== String(order.id).trim()) {
    console.warn(`[Paytm Business] ORDERID mismatch for order ${order.id}`);
    return { verified: false, reason: 'order_id_mismatch' };
  }

  const rawTxnAmount = String(data.TXNAMOUNT ?? '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(rawTxnAmount)) {
    return { verified: false, reason: 'invalid_amount' };
  }

  const expectedPaise = toPaise(order.amount);
  const actualPaise = toPaise(rawTxnAmount);
  if (expectedPaise === null || actualPaise === null || actualPaise !== expectedPaise) {
    console.warn(`[Paytm Business] Amount mismatch for ${order.id}: expected ${expectedPaise}p, got ${actualPaise}p`);
    return { verified: false, reason: 'amount_mismatch' };
  }

  const currency = String(data.CURRENCY || 'INR').trim().toUpperCase();
  if (currency !== 'INR') {
    return { verified: false, reason: 'currency_mismatch' };
  }

  const utr = String(data.BANKTXNID || data.TXNID || '').trim();
  if (!utr) {
    return { verified: false, reason: 'missing_utr' };
  }

  if (data.TXNDATE) {
    const txnMs = parsePaytmTxnTimestamp(String(data.TXNDATE));
    if (txnMs === null) {
      return { verified: false, reason: 'invalid_timestamp' };
    }
    const skewMs = 5 * 60 * 1000;
    const maxAgeMs = 24 * 60 * 60 * 1000;
    if (txnMs > nowMs + skewMs) {
      return { verified: false, reason: 'future_timestamp' };
    }
    if (txnMs < nowMs - maxAgeMs) {
      return { verified: false, reason: 'expired_evidence' };
    }
    if (order.created_at) {
      const createdMs = new Date(order.created_at).getTime();
      if (!Number.isNaN(createdMs) && txnMs < createdMs - skewMs) {
        console.warn(`[Paytm Business] Evidence timestamp predates order ${order.id}`);
        return { verified: false, reason: 'before_order_created' };
      }
    }
  }

  // Prevent duplicate UTR reuse across verified orders
  const { data: dupOrders, error: dupErr } = await db
    .from('orders')
    .select('id')
    .eq('utr', utr)
    .eq('status', 'verified')
    .neq('id', order.id)
    .limit(1);

  if (dupErr) {
    console.error('[Paytm Business] Duplicate UTR check error:', dupErr);
    return { verified: false, reason: 'db_error' };
  }

  if (dupOrders && dupOrders.length > 0) {
    console.warn(`[Paytm Business] Duplicate UTR ${utr} rejected for order ${order.id}`);
    return { verified: false, reason: 'duplicate_utr' };
  }

  // Atomically transition pending -> verified to prevent concurrent double-webhooks
  const { data: updatedOrder, error: updateErr } = await db
    .from('orders')
    .update({
      status: 'verified',
      utr,
      customer_utr: order.customer_utr || utr,
      verified_at: new Date().toISOString(),
    })
    .eq('id', order.id)
    .eq('status', 'pending')
    .select()
    .single();

  if (updateErr || !updatedOrder) {
    return { verified: false, reason: 'already_processed' };
  }

  await postVerify(updatedOrder);

  return {
    verified: true,
    method: 'paytm_mid',
    utr,
    order: updatedOrder,
  };
}

/**
 * Probes Paytm's status endpoint with a synthetic order ID to confirm
 * endpoint reachability and MID format acceptance.
 */
export async function testPaytmMidConnection(mid, fetchImpl = fetch) {
  if (!isValidPaytmMid(mid)) {
    return {
      reachable: false,
      validFormat: false,
      error: 'Invalid Paytm MID format. Expected 8-40 alphanumeric characters.',
    };
  }

  const probeOrderId = `MMP_PROBE_${Date.now()}`;
  try {
    const res = await fetchPaytmTransactionStatus(mid.trim(), probeOrderId, fetchImpl);
    const data = res?.data && typeof res.data === 'object' ? res.data : {};
    const respCode = String(data.RESPCODE || '');
    const respMsg = String(data.RESPMSG || '');
    const looksInvalidMid = /invalid\s*mid|merchant\s*id/i.test(respMsg);

    return {
      reachable: res.ok && Object.keys(data).length > 0 && !looksInvalidMid,
      validFormat: true,
      httpStatus: res.status,
      providerStatus: data.STATUS || null,
      respCode: respCode || null,
      respMsg: respMsg || (res.ok ? 'Endpoint responded' : `HTTP ${res.status}`),
    };
  } catch (err) {
    return {
      reachable: false,
      validFormat: true,
      error: err?.name === 'AbortError' ? 'Connection to Paytm timed out.' : (err?.message || 'Network error'),
    };
  }
}
