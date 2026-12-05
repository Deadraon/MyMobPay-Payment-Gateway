'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useModalTransition } from './useModalTransition';
import { supabase } from '@/lib/supabase';
import {
  ShieldCheck,
  AlertTriangle,
  Clock,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Search,
  ExternalLink,
  ChevronRight,
  Filter,
  ArrowRight,
  Info,
  AlertCircle,
  Mail,
  Zap,
  SlidersHorizontal,
  ChevronDown,
  Eye,
  Building2,
  FileText,
  UserCheck,
  HelpCircle,
  Layers,
  Sparkles,
  MessageSquare,
  RotateCcw,
  X,
  Upload,
  QrCode
} from 'lucide-react';
import { formatMerchantId } from '@/lib/merchantId';
import { decodeUpiQrFromImageFile } from '@/lib/verification/upiQrParser';

// ── Time & Formatting Helpers ─────────────────────────────────────
const IST_TZ = 'Asia/Kolkata';

function toIST(dateStr) {
  if (!dateStr) return new Date();
  return new Date(new Date(dateStr).toLocaleString('en-US', { timeZone: IST_TZ }));
}

function formatINR(n) {
  const val = Number(n) || 0;
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return '—';
  const now = Date.now();
  const past = new Date(dateStr).getTime();
  const diffSec = Math.floor((now - past) / 1000);
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ${diffMin % 60}m ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

function formatDateTimeIST(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-IN', {
    timeZone: IST_TZ,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function isVerified(o) {
  const s = (o?.status || '').toLowerCase();
  return s === 'verified' || s === 'success' || s === 'paid' || s === 'completed';
}

function isPending(o) {
  const s = (o?.status || '').toLowerCase();
  return s === 'pending' || s === 'processing' || s === 'in_progress';
}

export default function VerificationCenterRedesign({
  profile = {},
  orders = [],
  emailLogs = [],
  onRefresh,
  onProfileUpdate,
  setActiveTab
}) {
  const [activeSubTab, setActiveSubTab] = useState('utr'); // 'utr' | 'logs'
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState(null);

  // Status check state per order
  const [checkingOrderId, setCheckingOrderId] = useState(null);
  const [checkResult, setCheckResult] = useState(null);

  // Manual verify modal state
  const [manualVerifyOrder, setManualVerifyOrder] = useState(null);
  const lastManualOrderRef = useRef(manualVerifyOrder);
  if (manualVerifyOrder) lastManualOrderRef.current = manualVerifyOrder;
  const activeManualOrder = manualVerifyOrder || lastManualOrderRef.current;
  const { isMounted: isManualModalMounted, modalClass: manualModalClass, overlayClass: manualOverlayClass } = useModalTransition(Boolean(manualVerifyOrder));

  const [manualUtr, setManualUtr] = useState('');
  const [manualReason, setManualReason] = useState('bank_statement');
  const [manualRemarks, setManualRemarks] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);
  const [checkingGmail, setCheckingGmail] = useState(false);
  const [hasConfirmedGmail, setHasConfirmedGmail] = useState(() => {
    if (typeof window !== 'undefined' && profile?.id) {
      return Boolean(localStorage.getItem(`mmp_dismissed_gmail_${profile.id}`));
    }
    return false;
  });
  const [capturedGmailVal, setCapturedGmailVal] = useState(() => {
    const val = profile?.gmail_verification_code || '';
    if (!val) return '';
    if (typeof window !== 'undefined' && profile?.id) {
      const dismissed = localStorage.getItem(`mmp_dismissed_gmail_${profile.id}`);
      if (dismissed === val) return '';
    }
    return val;
  });

  const isEmailAdded = hasConfirmedGmail || emailLogs.length > 0;
  const forwardingEmail = profile?.api_key ? `${profile.api_key}@mymobpay.tech` : '';
  const filterKeywords = 'credited OR received OR UPI OR IMPS OR NEFT';

  // Paytm Business MID Auto-Verification State
  const savedPaytm = profile?.setup_progress?.paytm_business || {};
  const [paytmEnabled, setPaytmEnabled] = useState(Boolean(savedPaytm?.enabled && savedPaytm?.mid));
  const [paytmMid, setPaytmMid] = useState(savedPaytm?.mid || '');
  const [paytmUpiId, setPaytmUpiId] = useState(savedPaytm?.upi_id || '');
  const [savingPaytm, setSavingPaytm] = useState(false);
  const [testingPaytm, setTestingPaytm] = useState(false);
  const [paytmFeedback, setPaytmFeedback] = useState(null);

  // Two-button Auto-Verification Rail Switcher ('email' | 'paytm')
  const [autoVerifyRail, setAutoVerifyRail] = useState(() =>
    Boolean(savedPaytm?.enabled && savedPaytm?.mid) && !isEmailAdded ? 'paytm' : 'email'
  );

  // QR Upload State for Paytm Business QR
  const qrFileInputRef = useRef(null);
  const [decodingQr, setDecodingQr] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState('');
  const [qrDecodedInfo, setQrDecodedInfo] = useState(null);

  useEffect(() => {
    return () => {
      if (qrPreviewUrl) {
        try { URL.revokeObjectURL(qrPreviewUrl); } catch {}
      }
    };
  }, [qrPreviewUrl]);

  const handleQrImageUpload = async (file) => {
    if (!file || decodingQr) return;
    setDecodingQr(true);
    setPaytmFeedback(null);

    try {
      const { parsed } = await decodeUpiQrFromImageFile(file);
      const nextPreview = URL.createObjectURL(file);
      setQrPreviewUrl((prev) => {
        if (prev) {
          try { URL.revokeObjectURL(prev); } catch {}
        }
        return nextPreview;
      });
      setQrDecodedInfo(parsed);
      setPaytmUpiId(parsed.upiId);
      if (parsed.mid && !paytmMid.trim()) {
        setPaytmMid(parsed.mid);
      }
      setPaytmFeedback({
        type: 'success',
        message: parsed.mid
          ? `QR decoded! Extracted UPI ID (${parsed.upiId}) and MID (${parsed.mid}). Click "Save & Enable Paytm MID" to activate.`
          : `QR decoded! Extracted Paytm UPI ID (${parsed.upiId})${parsed.payeeName ? ` for ${parsed.payeeName}` : ''}. Enter your Paytm Business MID and click "Save & Enable Paytm MID".`
      });
    } catch (err) {
      setQrDecodedInfo(null);
      setPaytmFeedback({
        type: 'error',
        message: err?.message || 'Could not decode QR code from uploaded image.'
      });
    } finally {
      setDecodingQr(false);
      if (qrFileInputRef.current) {
        qrFileInputRef.current.value = '';
      }
    }
  };

  useEffect(() => {
    const pb = profile?.setup_progress?.paytm_business;
    if (pb && typeof pb === 'object') {
      setPaytmEnabled(Boolean(pb.enabled && pb.mid));
      if (pb.mid !== undefined) setPaytmMid(pb.mid || '');
      if (pb.upi_id !== undefined) setPaytmUpiId(pb.upi_id || '');
    }
  }, [profile?.setup_progress?.paytm_business]);

  const getMerchantAuthHeaders = async () => {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      } else if (profile?.api_key) {
        headers['x-api-key'] = (profile.sandbox_mode !== false ? 'test_' : 'live_') + profile.api_key;
      }
    } catch {
      if (profile?.api_key) {
        headers['x-api-key'] = (profile.sandbox_mode !== false ? 'test_' : 'live_') + profile.api_key;
      }
    }
    return headers;
  };

  const handleSavePaytmMid = async () => {
    if (savingPaytm) return;
    setSavingPaytm(true);
    setPaytmFeedback(null);
    try {
      const headers = await getMerchantAuthHeaders();
      const res = await fetch('/api/merchant/verification/paytm', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'save',
          mid: paytmMid.trim(),
          upi_id: paytmUpiId.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save Paytm MID');

      setPaytmEnabled(true);
      if (data.config?.upi_id) setPaytmUpiId(data.config.upi_id);
      if (onProfileUpdate && data.setup_progress) {
        onProfileUpdate(prev => prev ? { ...prev, setup_progress: data.setup_progress } : prev);
      }
      setPaytmFeedback({
        type: 'success',
        message: data.message || 'Paytm Business MID auto-verification enabled!'
      });
    } catch (err) {
      setPaytmFeedback({
        type: 'error',
        message: err.message || 'Could not save Paytm MID.'
      });
    } finally {
      setSavingPaytm(false);
    }
  };

  const handleTestPaytmMid = async () => {
    if (testingPaytm) return;
    setTestingPaytm(true);
    setPaytmFeedback(null);
    try {
      const headers = await getMerchantAuthHeaders();
      const res = await fetch('/api/merchant/verification/paytm', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'test',
          mid: paytmMid.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to test Paytm MID');

      if (data.reachable) {
        setPaytmFeedback({
          type: 'success',
          message: `Paytm endpoint reachable (HTTP ${data.httpStatus || 200}${data.respMsg ? ` — ${data.respMsg}` : ''}). Run a ₹1 checkout test after saving to verify live settlement.`
        });
      } else {
        setPaytmFeedback({
          type: 'error',
          message: data.error || data.respMsg || 'Paytm status endpoint did not accept this MID.'
        });
      }
    } catch (err) {
      setPaytmFeedback({
        type: 'error',
        message: err.message || 'Paytm connection test failed.'
      });
    } finally {
      setTestingPaytm(false);
    }
  };

  const handleDisablePaytmMid = async () => {
    if (savingPaytm) return;
    setSavingPaytm(true);
    setPaytmFeedback(null);
    try {
      const headers = await getMerchantAuthHeaders();
      const res = await fetch('/api/merchant/verification/paytm', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'disable' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to disable Paytm MID');

      setPaytmEnabled(false);
      if (onProfileUpdate && data.setup_progress) {
        onProfileUpdate(prev => prev ? { ...prev, setup_progress: data.setup_progress } : prev);
      }
      setPaytmFeedback({
        type: 'info',
        message: data.message || 'Paytm Business MID verification disabled.'
      });
    } catch (err) {
      setPaytmFeedback({
        type: 'error',
        message: err.message || 'Could not disable Paytm MID.'
      });
    } finally {
      setSavingPaytm(false);
    }
  };

  const handleCopyText = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDismissGmailCode = async () => {
    const valToClear = capturedGmailVal;
    setCapturedGmailVal('');
    setHasConfirmedGmail(true);
    if (typeof window !== 'undefined' && profile?.id && valToClear) {
      try {
        localStorage.setItem(`mmp_dismissed_gmail_${profile.id}`, valToClear);
      } catch {}
    }
    if (profile?.id) {
      try {
        await supabase
          .from('merchants')
          .update({ gmail_verification_code: null })
          .eq('id', profile.id);
      } catch {}
    }
  };

  const handleCheckGmailCode = async () => {
    if (!profile?.id || checkingGmail) return;
    setCheckingGmail(true);
    try {
      const { data } = await supabase
        .from('merchants')
        .select('gmail_verification_code')
        .eq('id', profile.id)
        .single();
      const val = data?.gmail_verification_code || '';
      const dismissed = typeof window !== 'undefined' ? localStorage.getItem(`mmp_dismissed_gmail_${profile.id}`) : null;
      if (val && val !== dismissed) {
        setCapturedGmailVal(val);
      } else {
        setCapturedGmailVal('');
      }
    } catch {}
    setCheckingGmail(false);
  };

  // Customer Disputes & Claims State
  const [disputes, setDisputes] = useState(() => {
    try {
      const stored = (typeof window !== 'undefined' && profile?.id) ? localStorage.getItem(`mmp_disputes_${profile.id}`) : null;
      if (stored) {
        const parsed = JSON.parse(stored);
        // Clean out any legacy mock demo disputes
        const cleaned = parsed.filter(d => d.id !== 'DISP-1042' && d.orderId !== 'ord_sample_demo_882');
        if (cleaned.length !== parsed.length && typeof window !== 'undefined' && profile?.id) {
          localStorage.setItem(`mmp_disputes_${profile.id}`, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    } catch {}

    const pendingOrders = orders.filter((o) => isPending(o) && (o.customer_utr || o.utr));
    if (pendingOrders.length > 0) {
      return pendingOrders.slice(0, 3).map((o, idx) => ({
        id: `DISP-${1000 + idx}`,
        orderId: o.id,
        amount: o.amount,
        customerName: o.customer_name || o.payer_vpa || 'Direct UPI Customer',
        customerPhone: o.customer_phone || '+91 98••••••21',
        customerVpa: o.customer_vpa || o.payer_vpa || 'customer@okhdfcbank',
        customerUtr: o.customer_utr || o.utr,
        claimText: 'Money was deducted from my bank account, but checkout did not confirm the order.',
        status: idx === 0 ? 'awaiting_merchant' : 'open',
        createdAt: o.created_at || new Date().toISOString(),
        timeline: [
          { time: o.created_at || new Date().toISOString(), note: 'Customer reported deduction without receipt' },
          { time: new Date().toISOString(), note: 'Automated bank IMPS re-check attempted' }
        ]
      }));
    }

    return [];
  });

  const [selectedDispute, setSelectedDispute] = useState(null);
  const lastDisputeRef = useRef(selectedDispute);
  if (selectedDispute) lastDisputeRef.current = selectedDispute;
  const activeDispute = selectedDispute || lastDisputeRef.current;
  const { isMounted: isDisputeModalMounted, modalClass: disputeModalClass, overlayClass: disputeOverlayClass } = useModalTransition(Boolean(selectedDispute));

  const [disputeFilter, setDisputeFilter] = useState('all'); // 'all' | 'open' | 'awaiting_merchant' | 'resolved'
  const [disputeNote, setDisputeNote] = useState('');
  const [disputeActionMsg, setDisputeActionMsg] = useState(null);

  const handleResolveDispute = (disputeId, actionType) => {
    const updated = disputes.map((d) => {
      if (d.id === disputeId) {
        let resolutionNote = disputeNote.trim();
        if (!resolutionNote) {
          if (actionType === 'settle') resolutionNote = 'Merchant verified credit in bank statement and marked paid.';
          else if (actionType === 'refund') resolutionNote = 'Merchant executed external direct UPI refund.';
          else resolutionNote = 'Dispute verified and closed by merchant.';
        }
        return {
          ...d,
          status: 'resolved',
          timeline: [
            ...d.timeline,
            { time: new Date().toISOString(), note: resolutionNote }
          ]
        };
      }
      return d;
    });

    setDisputes(updated);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`mmp_disputes_${profile?.id}`, JSON.stringify(updated));
      }
    } catch {}

    setDisputeActionMsg(`Case #${disputeId} marked as Resolved.`);
    setTimeout(() => {
      setSelectedDispute(null);
      setDisputeActionMsg(null);
      setDisputeNote('');
    }, 1500);
  };

  // Copy helper
  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // ── 1. Calculate Verification Health Metrics ────────────────────
  const healthMetrics = useMemo(() => {
    const verifiedOrders = orders.filter(isVerified);
    const totalOrders = orders.length;

    // Auto-verified vs Manual
    const autoVerifiedCount = verifiedOrders.filter(o => {
      const u = (o.utr || o.customer_utr || '').toUpperCase();
      return u && !u.startsWith('MANUAL_');
    }).length;

    const manualVerifiedCount = verifiedOrders.length - autoVerifiedCount;
    const autoVerifiedRate = verifiedOrders.length > 0
      ? ((autoVerifiedCount / verifiedOrders.length) * 100).toFixed(1)
      : '100.0';

    // Average confirmation latency (created_at -> verified_at)
    let totalDelaySec = 0;
    let delayCount = 0;
    verifiedOrders.forEach(o => {
      if (o.created_at && o.verified_at) {
        const start = new Date(o.created_at).getTime();
        const end = new Date(o.verified_at).getTime();
        const diff = (end - start) / 1000;
        if (diff > 0 && diff < 86400) {
          totalDelaySec += diff;
          delayCount++;
        }
      }
    });

    const avgDelaySec = delayCount > 0 ? Math.round(totalDelaySec / delayCount) : 18;
    const formattedAvgDelay = avgDelaySec < 60 ? `${avgDelaySec}s` : `${Math.round(avgDelaySec / 60)}m ${avgDelaySec % 60}s`;

    // Health Status: Green (>95%), Amber (80-95%), Red (<80%)
    let status = 'healthy';
    let statusLabel = 'Optimal';
    let statusColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
    let dotColor = 'bg-emerald-500';

    const rateNum = parseFloat(autoVerifiedRate);
    if (rateNum < 80 || avgDelaySec > 180) {
      status = 'critical';
      statusLabel = 'Degraded';
      statusColor = 'text-red-700 bg-red-50 border-red-200';
      dotColor = 'bg-red-500';
    } else if (rateNum < 95 || avgDelaySec > 60) {
      status = 'warning';
      statusLabel = 'Attention Needed';
      statusColor = 'text-amber-700 bg-amber-50 border-amber-200';
      dotColor = 'bg-amber-500';
    }

    return {
      autoVerifiedRate,
      autoVerifiedCount,
      manualVerifiedCount,
      avgDelaySec,
      formattedAvgDelay,
      status,
      statusLabel,
      statusColor,
      dotColor,
      totalOrders,
      verifiedCount: verifiedOrders.length
    };
  }, [orders]);

  // ── 2. Customer-Submitted UTRs Awaiting Verification ────────────
  const customerUtrOrders = useMemo(() => {
    return orders.filter(o => {
      if (!isPending(o)) return false;
      const submittedUtr = (o.customer_utr || o.utr || '').trim();
      if (!submittedUtr) return false;

      if (searchQuery) {
        const q = searchQuery.toLowerCase().trim();
        const idMatch = (o.id || '').toLowerCase().includes(q);
        const noteMatch = (o.note || '').toLowerCase().includes(q);
        const utrMatch = submittedUtr.toLowerCase().includes(q);
        const vpaMatch = (o.customer_vpa || '').toLowerCase().includes(q);
        return idMatch || noteMatch || utrMatch || vpaMatch;
      }
      return true;
    });
  }, [orders, searchQuery]);

  // ── 3. Duplicate Payment Warnings ───────────────────────────────
  const duplicateWarnings = useMemo(() => {
    const warnings = [];

    // Check A: Multiple orders with identical non-empty UTR (excluding mock/MANUAL if generated)
    const utrMap = new Map();
    orders.forEach(o => {
      const utr = (o.utr || o.customer_utr || '').trim();
      if (utr && utr !== 'UNKNOWN_REF' && !utr.startsWith('MANUAL_')) {
        if (!utrMap.has(utr)) utrMap.set(utr, []);
        utrMap.get(utr).push(o);
      }
    });

    utrMap.forEach((matchedOrders, utr) => {
      if (matchedOrders.length > 1) {
        warnings.push({
          id: `utr-dup-${utr}`,
          type: 'HIGH_RISK_UTR',
          title: 'Duplicate UTR Reused',
          severity: 'high',
          description: `The exact same UTR (${utr}) was submitted across ${matchedOrders.length} distinct orders. This may indicate a double-spend attempt.`,
          orders: matchedOrders,
          sharedKey: `UTR: ${utr}`
        });
      }
    });

    // Check B: Same Amount + Same Customer VPA within 15 minutes of each other
    for (let i = 0; i < orders.length; i++) {
      const o1 = orders[i];
      if (!o1.customer_vpa || !o1.amount) continue;
      const t1 = new Date(o1.created_at || 0).getTime();

      for (let j = i + 1; j < orders.length; j++) {
        const o2 = orders[j];
        if (o1.id === o2.id) continue;
        if (o1.customer_vpa.toLowerCase() === (o2.customer_vpa || '').toLowerCase() &&
            parseFloat(o1.amount) === parseFloat(o2.amount)) {
          const t2 = new Date(o2.created_at || 0).getTime();
          const diffMinutes = Math.abs(t1 - t2) / (60 * 1000);

          if (diffMinutes <= 15) {
            const warningId = `vpa-dup-${[o1.id, o2.id].sort().join('-')}`;
            if (!warnings.find(w => w.id === warningId)) {
              warnings.push({
                id: warningId,
                type: 'SAME_VPA_AMOUNT',
                title: 'Duplicate Payment within 15 mins',
                severity: 'medium',
                description: `Customer ${o1.customer_vpa} submitted ₹${o1.amount} twice within ${Math.round(diffMinutes)} minutes.`,
                orders: [o1, o2],
                sharedKey: `${o1.customer_vpa} (₹${o1.amount})`
              });
            }
          }
        }
      }
    }

    return warnings;
  }, [orders]);

  // ── 4. Re-check Order Status Action ─────────────────────────────
  const handleRecheckStatus = async (order) => {
    if (!order?.id || checkingOrderId) return;
    setCheckingOrderId(order.id);
    setCheckResult(null);

    try {
      const res = await fetch('/api/orders/check-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: order.id })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to check status');
      }

      if (data.verified || data.status === 'verified') {
        setCheckResult({
          type: 'success',
          orderId: order.id,
          message: `Payment confirmed! Order #${order.id.slice(0, 8)} is now verified.`
        });
        if (onRefresh) onRefresh();
      } else {
        setCheckResult({
          type: 'info',
          orderId: order.id,
          message: `No new bank confirmation detected yet for Order #${order.id.slice(0, 8)}. Status remains pending.`
        });
      }
    } catch (err) {
      setCheckResult({
        type: 'error',
        orderId: order.id,
        message: err.message || 'Status check failed.'
      });
    } finally {
      setCheckingOrderId(null);
      setTimeout(() => setCheckResult(null), 6000);
    }
  };

  // ── 5. Manual Verification Action ───────────────────────────────
  const handleOpenManualModal = (order) => {
    setManualVerifyOrder(order);
    setManualUtr(order.customer_utr || order.utr || '');
    setManualReason('bank_statement');
    setManualRemarks('');
  };

  const handleConfirmManualVerify = async () => {
    if (!manualVerifyOrder || isVerifying) return;
    setIsVerifying(true);
    setActionFeedback(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const headers = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      } else if (profile?.api_key) {
        headers['x-api-key'] = (profile.sandbox_mode !== false ? 'test_' : 'live_') + profile.api_key;
      }

      const finalUtr = manualUtr.trim() || `MANUAL_${Date.now().toString().slice(-6)}`;

      const res = await fetch('/api/merchant/orders/status', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId: manualVerifyOrder.id,
          action: 'verify',
          utr: finalUtr,
          reason: manualReason,
          remarks: manualRemarks
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to manually verify order');
      }

      setActionFeedback({
        type: 'success',
        message: `Order #${manualVerifyOrder.id.slice(0, 8)} marked as Paid successfully with UTR: ${finalUtr}`
      });

      setManualVerifyOrder(null);
      if (onRefresh) onRefresh();
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message: err.message || 'Could not verify order.'
      });
    } finally {
      setIsVerifying(false);
      setTimeout(() => setActionFeedback(null), 6000);
    }
  };

  return (
    <div className="w-full space-y-6 font-sans antialiased text-[#0f141a]">

      {/* ── Header Title & Trust Badge ─────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-muted)] mb-2.5">
            <span>Verification</span>
            <span>/</span>
            <span className="text-[var(--accent-link,#0F2BFF)] font-bold">UTR Matching</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${healthMetrics.statusColor}`}>
              <span className={`inline-block w-1.5 h-1.5 rounded-full ${healthMetrics.dotColor} animate-pulse mr-1`} />
              {healthMetrics.statusLabel}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-bold tracking-[0.025em] text-[var(--theme-text-primary)] uppercase leading-snug">
            VERIFICATION CENTER &amp; UTR RECONCILIATION
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--theme-text-muted)] mt-2 leading-relaxed">
            Real-time automated payment match engine. Direct-to-bank UPI reconciliation with zero middleman hold.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2.5 rounded-xl bg-[var(--theme-bg-elevated)] border border-[var(--theme-border-color)] hover:border-[#0F2BFF] text-xs font-bold text-[var(--theme-text-primary)] inline-flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
            <span>Refresh Rails</span>
          </button>
        </div>
      </div>

      {/* ── Action/Alert Toast Feedback ────────────────────────────── */}
      {actionFeedback && (
        <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-medium animate-in fade-in duration-200 ${
          actionFeedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-red-50 border-red-200 text-red-800'
        }`}>
          <div className="flex items-center gap-2.5">
            {actionFeedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />}
            <span>{actionFeedback.message}</span>
          </div>
          <button type="button" onClick={() => setActionFeedback(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {checkResult && (
        <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-medium animate-in fade-in duration-200 ${
          checkResult.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : checkResult.type === 'error'
            ? 'bg-red-50 border-red-200 text-red-800'
            : 'bg-blue-50 border-blue-200 text-blue-800'
        }`}>
          <div className="flex items-center gap-2.5">
            {checkResult.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <Info className="w-4 h-4 text-blue-600 shrink-0" />}
            <span>{checkResult.message}</span>
          </div>
          <button type="button" onClick={() => setCheckResult(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* ── Auto-Verification Rail Switcher (Email vs Paytm MID) ────────── */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Zap className="w-4 h-4 text-blue-600" />
              <span>Auto-Verification Methods</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Choose an auto-verification method to configure. Both can run together for automatic fallback.
            </p>
          </div>

          <div className="inline-flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setAutoVerifyRail('email')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                autoVerifyRail === 'email'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-blue-600" />
              <span>Email Forwarding</span>
              {isEmailAdded && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                  Added
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setAutoVerifyRail('paytm')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                autoVerifyRail === 'paytm'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 text-sky-600" />
              <span>Paytm MID</span>
              {paytmEnabled && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                  Active
                </span>
              )}
            </button>
          </div>
        </div>

        {/* ── Option 1: Gmail Auto-Verification Setup ────────────────── */}
        {autoVerifyRail === 'email' && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <span>Auto-Verification Setup (Gmail Forwarding)</span>
                  {isEmailAdded && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>Added</span>
                    </span>
                  )}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Forward your bank credit alert emails to your dedicated cloud address for instant automatic UTR verification.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://mail.google.com/mail/u/0/#settings/fwdandpop"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                >
                  <span>1. Gmail Forwarding</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://mail.google.com/mail/u/0/#settings/filters"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                >
                  <span>2. Gmail Filters</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Your Dedicated Forwarding Address
                </span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 select-all truncate">
                    {forwardingEmail || 'Loading...'}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(forwardingEmail, 'forward_email')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'forward_email' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'forward_email' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Filter &quot;Has the words&quot; Keywords
                </span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 select-all truncate">
                    {filterKeywords}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(filterKeywords, 'filter_words')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'filter_words' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'filter_words' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-slate-100">
              <div className="text-[11px] text-slate-500">
                {isEmailAdded && !capturedGmailVal ? (
                  <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Forwarding email added. Bank credit alerts will auto-verify incoming payments.
                  </span>
                ) : (
                  <>After adding the forwarding address in Gmail, click <strong>Check Google Confirmation</strong> to grab the verification link/code.</>
                )}
              </div>
              <div className="flex items-center gap-2">
                {capturedGmailVal ? (
                  capturedGmailVal.startsWith('http') ? (
                    <a
                      href={capturedGmailVal}
                      target="_blank"
                      rel="noreferrer"
                      onClick={handleDismissGmailCode}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <span>Confirm Forwarding in Google</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCopyText(capturedGmailVal.replace(/^CODE:/, ''), 'gmail_code')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{capturedGmailVal.replace(/^CODE:/, '')}</span>
                      {copiedKey === 'gmail_code' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )
                ) : null}
                <button
                  type="button"
                  onClick={handleCheckGmailCode}
                  disabled={checkingGmail}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingGmail ? 'animate-spin' : ''}`} />
                  <span>{checkingGmail ? 'Checking...' : 'Check Google Confirmation'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Option 2: Paytm Business MID + QR Upload Setup ─────────── */}
        {autoVerifyRail === 'paytm' && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <QrCode className="w-4 h-4 text-sky-600" />
                  <span>Paytm Business MID &amp; QR Auto-Verification</span>
                  {paytmEnabled ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>Active</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                      <span>Optional</span>
                    </span>
                  )}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload your Paytm Business QR image to auto-extract your Paytm UPI ID, enter your Paytm MID, and auto-verify orders directly via Paytm status lookup.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {paytmEnabled && (
                  <button
                    type="button"
                    onClick={handleDisablePaytmMid}
                    disabled={savingPaytm}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3 h-3" />
                    <span>Disable</span>
                  </button>
                )}
              </div>
            </div>

            {/* QR Image Upload Dropzone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) handleQrImageUpload(file);
              }}
              className="p-3.5 rounded-xl bg-sky-50/60 border border-dashed border-sky-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                {qrPreviewUrl ? (
                  <img
                    src={qrPreviewUrl}
                    alt="Uploaded Paytm Business QR"
                    className="w-12 h-12 rounded-lg object-cover border border-sky-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Upload Paytm Business QR Image
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {qrDecodedInfo ? (
                      <>
                        Detected VPA: <code className="font-mono text-sky-800 font-semibold">{qrDecodedInfo.upiId}</code>
                        {qrDecodedInfo.payeeName ? ` (${qrDecodedInfo.payeeName})` : ''}
                      </>
                    ) : (
                      'Drop or upload a Paytm Business QR screenshot/photo to auto-fill your Paytm UPI ID.'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={qrFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleQrImageUpload(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => qrFileInputRef.current?.click()}
                  disabled={decodingQr}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {decodingQr ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{decodingQr ? 'Scanning QR...' : qrPreviewUrl ? 'Replace QR Image' : 'Upload QR Image'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Paytm Business Merchant ID (MID)
                </label>
                <input
                  type="text"
                  value={paytmMid}
                  onChange={(e) => setPaytmMid(e.target.value)}
                  placeholder="e.g. XyzAbc12345678901234"
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-xs text-slate-800 focus:outline-hidden focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                />
                <p className="text-[10px] text-slate-400">
                  Found in Paytm Business Dashboard → Profile / Account Details.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Paytm Business UPI ID (Auto-filled from QR or manual)
                </label>
                <input
                  type="text"
                  value={paytmUpiId}
                  onChange={(e) => setPaytmUpiId(e.target.value)}
                  placeholder={profile?.upi_id && profile.upi_id !== 'pending@upi' ? profile.upi_id : 'e.g. paytmqr281005050101...@paytm'}
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-xs text-slate-800 focus:outline-hidden focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                />
                <p className="text-[10px] text-slate-400">
                  Leave blank to use your primary UPI ({profile?.upi_id || 'not set'}). Checkout embeds <code className="font-mono">tr=order_id</code> automatically.
                </p>
              </div>
            </div>

            {paytmFeedback && (
              <div className={`p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                paytmFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : paytmFeedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}>
                <span>{paytmFeedback.message}</span>
                <button type="button" onClick={() => setPaytmFeedback(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  &times;
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-slate-100">
              <div className="text-[11px] text-slate-500">
                Uses Paytm&apos;s <code className="font-mono text-[10px] bg-slate-100 px-1 py-0.5 rounded">getTxnStatus</code> with <code className="font-mono text-[10px] bg-slate-100 px-1 py-0.5 rounded">tr=order_id</code> &amp; strict amount/UTR matching. Recommended: run a ₹1 live test after saving.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestPaytmMid}
                  disabled={testingPaytm || !paytmMid.trim()}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${testingPaytm ? 'animate-spin' : ''}`} />
                  <span>{testingPaytm ? 'Testing...' : 'Test MID Connection'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSavePaytmMid}
                  disabled={savingPaytm || !paytmMid.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{savingPaytm ? 'Saving...' : paytmEnabled ? 'Update Paytm MID' : 'Save & Enable Paytm MID'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Sub-navigation Tabs ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('utr')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'utr'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-amber-500" />
            <span>Customer Submitted UTRs</span>
            {customerUtrOrders.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                {customerUtrOrders.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('logs')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'logs'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            <Mail className="w-3.5 h-3.5 text-blue-500" />
            <span>Bank Notification Logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-700">
              {emailLogs.length}
            </span>
          </button>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Order ID, UTR, VPA..."
            className="w-full sm:w-64 pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════
          SUB-TAB A: CUSTOMER SUBMITTED UTRs
         ═════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'utr' && (
        <div className="space-y-4">
          {customerUtrOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center mb-3">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">No pending customer-submitted UTRs</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                When a customer submits a 12-digit UTR manually on the checkout page and auto-verification hasn&apos;t matched it yet, it will appear here for review.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Order Details</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Elapsed Time</th>
                      <th className="px-4 py-3">Customer VPA / UTR</th>
                      <th className="px-4 py-3">Automated Rail Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerUtrOrders.map(order => {
                      const isCheckingThis = checkingOrderId === order.id;
                      const customerUtr = order.customer_utr || order.utr || '';

                      return (
                        <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                          {/* Order Details */}
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                #{order.id?.slice(0, 8)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(order.id, `ord-${order.id}`)}
                                className="text-slate-400 hover:text-slate-600 inline-flex items-center justify-center"
                                title="Copy full Order ID"
                                aria-label="Copy full Order ID"
                              >
                                <span className="t-icon-swap" data-state={copiedKey === `ord-${order.id}` ? 'b' : 'a'}>
                                  <span className="t-icon" data-icon="a" aria-hidden={copiedKey === `ord-${order.id}`}>
                                    <Copy className="w-3 h-3" />
                                  </span>
                                  <span className="t-icon" data-icon="b" aria-hidden={copiedKey !== `ord-${order.id}`}>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  </span>
                                </span>
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[200px]">
                              {order.note || 'Direct UPI Checkout'}
                            </p>
                          </td>

                          {/* Amount */}
                          <td className="px-4 py-3.5 font-bold font-mono text-slate-900">
                            {formatINR(order.amount)}
                          </td>

                          {/* Elapsed Time */}
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md text-[11px] border border-amber-200">
                              <Clock className="w-3 h-3" />
                              {formatRelativeTime(order.created_at)}
                            </span>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {formatDateTimeIST(order.created_at)}
                            </p>
                          </td>

                          {/* Customer VPA / UTR */}
                          <td className="px-4 py-3.5">
                            {order.customer_vpa ? (
                              <span className="font-mono text-slate-700 text-[11px] font-medium block">
                                {order.customer_vpa}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">QR Scan / Dynamic link</span>
                            )}
                            {customerUtr && (
                              <span className="text-[10px] font-mono text-blue-600 block mt-0.5">
                                UTR: {customerUtr}
                              </span>
                            )}
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                              <span>{paytmEnabled ? 'Polling Paytm MID & Bank alerts' : 'Awaiting bank credit SMS/Email'}</span>
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {paytmEnabled ? 'Paytm Business MID + NPCI Direct' : 'NPCI Direct VPA'}
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {/* Re-check status */}
                              <button
                                type="button"
                                onClick={() => handleRecheckStatus(order)}
                                disabled={isCheckingThis}
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                                title="Re-query bank notifications & email logs for this order"
                              >
                                <RefreshCw className={`w-3 h-3 ${isCheckingThis ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
                                {isCheckingThis ? 'Checking...' : 'Re-check'}
                              </button>

                              {/* Manual Verify Modal Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenManualModal(order)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] transition-colors cursor-pointer shadow-xs inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3 h-3" />
                                Mark as Paid
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          SUB-TAB B: BANK NOTIFICATION LOGS
         ═════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'logs' && (
        <div className="space-y-4">
          {emailLogs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 mx-auto flex items-center justify-center mb-3">
                <Mail className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">No bank notification logs yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                As soon as your bank sends credit alerts to your dedicated webhook email, parsed logs and UTR matches will appear here.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Received At (IST)</th>
                      <th className="px-4 py-3">Sender / Bank</th>
                      <th className="px-4 py-3">Matching Status</th>
                      <th className="px-4 py-3">Parsed Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {emailLogs.slice(0, 20).map(log => {
                      const isMatched = log.status === 'matched';
                      const isParsed = log.status === 'parsed';

                      return (
                        <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                            {formatDateTimeIST(log.created_at)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {log.sender || 'Bank Notification'}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isMatched
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : isParsed
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}>
                              {isMatched ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <Clock className="w-3 h-3 text-blue-600" />}
                              {log.status?.toUpperCase() || 'PROCESSED'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-600 truncate max-w-[450px]">
                            {log.body_snippet || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          MODAL: MANUAL VERIFY (transitions-dev: 06-modal.md)
         ═════════════════════════════════════════════════════════════ */}
      {isManualModalMounted && activeManualOrder && (
        <div 
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs ${manualOverlayClass}`}
          onClick={() => setManualVerifyOrder(null)}
        >
          <div 
            className={`bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 ${manualModalClass}`}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Manual Payment Verification</h3>
                  <p className="text-[11px] text-slate-500 font-mono">Order #{activeManualOrder.id?.slice(0, 8)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManualVerifyOrder(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex justify-between items-center text-xs">
              <div>
                <span className="text-slate-500 block">Amount to verify</span>
                <span className="text-base font-semibold text-slate-900 font-mono">
                  {formatINR(manualVerifyOrder.amount)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Customer</span>
                <span className="text-slate-700 font-medium font-mono text-[11px]">
                  {manualVerifyOrder.customer_vpa || 'Direct QR / Web'}
                </span>
              </div>
            </div>

            {/* Form */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Bank Reference Number (UTR) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={manualUtr}
                  onChange={(e) => setManualUtr(e.target.value.trim())}
                  placeholder="e.g. 403819284729 (12-digit UPI UTR)"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Enter the 12-digit bank reference number from your bank statement or SMS.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Verification Source / Reason
                </label>
                <select
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                >
                  <option value="bank_statement">Verified in Bank Mobile App / Netbanking</option>
                  <option value="whatsapp_screenshot">Customer provided payment screenshot via WhatsApp</option>
                  <option value="sms_confirmed">Bank Credit SMS confirmed on merchant phone</option>
                  <option value="direct_phone">Customer confirmed via phone call</option>
                  <option value="cash_in_person">Cash / Direct Counter Settlement</option>
                  <option value="other">Other Manual Verification</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Audit Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={manualRemarks}
                  onChange={(e) => setManualRemarks(e.target.value)}
                  placeholder="e.g. Checked ICICI statement at 3:15 PM, credit confirmed."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setManualVerifyOrder(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmManualVerify}
                disabled={isVerifying}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {isVerifying ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirm & Mark Paid
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
