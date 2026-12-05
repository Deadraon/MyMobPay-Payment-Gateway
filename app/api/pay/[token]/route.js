export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { CONFIG } from '@/lib/config';
import { generateOrderId } from '@/lib/orderId';
import {
  isLinkUsable,
  paiseToRupees,
  transitionLinkToProcessing,
  transitionLinkToPaid
} from '@/lib/paymentLinks';
import { getPaytmBusinessConfig, getPublicMerchantCheckoutVpa } from '@/lib/verification/paytmBusiness';

/**
 * GET /api/pay/[token]
 * Resolves a public payment link using the central isLinkUsable check.
 * Zero information leak on invalid tokens.
 * Returns 410 on expired/cancelled, 200 on paid, 200 on active.
 */
export async function GET(request, { params }) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`pay_token_view_${clientIp}`, 100, 60 * 1000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': rateLimit.resetInSeconds.toString() } }
      );
    }

    const token = params?.token?.trim();
    // Validate token format (hex string >= 48 chars)
    if (!token || !/^[0-9a-fA-F]{48,}$/.test(token)) {
      return NextResponse.json({ error: 'Payment link not found.' }, { status: 404 });
    }

    // 1. Fetch link from database
    const { data: link, error: linkErr } = await supabaseAdmin
      .from('payment_links')
      .select('*')
      .eq('token', token)
      .maybeSingle();

    if (linkErr || !link) {
      // 404 with no information leak
      return NextResponse.json({ error: 'Payment link not found.' }, { status: 404 });
    }

    // 2. Fetch public-safe merchant profile
    const { data: merchant } = await supabaseAdmin
      .from('merchants')
      .select('business_name, upi_id, theme_color, enable_bank_transfer, bank_account_name, bank_name, bank_account_number, bank_ifsc, setup_progress')
      .eq('id', link.merchant_id)
      .single();

    const safeMerchantName = merchant?.business_name || 'Verified Merchant';
    const paytmCfg = getPaytmBusinessConfig(merchant);
    const safeUpiId = getPublicMerchantCheckoutVpa(merchant, CONFIG.upiId || '');

    // 3. Real-time Server-Side Verification: Check if order in orders table has ALREADY been paid
    // Prevents checkout page from ever flashing or asking for payment when order is already settled.
    let verifiedOrder = null;
    if (link.order_id) {
      const { data: ordDirect } = await supabaseAdmin
        .from('orders')
        .select('id, status, utr, verified_at, amount, callback_url')
        .eq('id', link.order_id)
        .maybeSingle();

      if (ordDirect && (ordDirect.status === 'verified' || ordDirect.status === 'completed' || ordDirect.status === 'paid')) {
        verifiedOrder = ordDirect;
      }
    }

    if (!verifiedOrder) {
      const tokenPrefix = link.token.slice(0, 12);
      const { data: ordByRef } = await supabaseAdmin
        .from('orders')
        .select('id, status, utr, verified_at, amount, callback_url')
        .eq('merchant_id', link.merchant_id)
        .ilike('external_ref', `pl_${tokenPrefix}%`)
        .in('status', ['verified', 'completed', 'paid'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (ordByRef) {
        verifiedOrder = ordByRef;
      }
    }

    if (verifiedOrder) {
      // Reconcile database state idempotently
      transitionLinkToPaid(link.token, { orderId: verifiedOrder.id, utr: verifiedOrder.utr }).catch(() => {});

      return NextResponse.json(
        {
          error: 'This payment order has already been verified and settled.',
          code: 'PAID',
          merchant_name: safeMerchantName,
          status: 'paid',
          order_id: verifiedOrder.id,
          paid_at: verifiedOrder.verified_at || new Date().toISOString(),
          amount: Number(link.amount),
          amount_in_rupees: paiseToRupees(link.amount),
          title: link.title,
          callback_url: verifiedOrder.callback_url
        },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            'Pragma': 'no-cache'
          }
        }
      );
    }

    // 4. Run central usability check
    const usability = isLinkUsable(link);

    // 4. Handle Unusable Cases (Expired, Cancelled, Already Paid, Not Found)
    if (!usability.usable) {
      if (usability.code === 'EXPIRED' || usability.code === 'CANCELLED') {
        return NextResponse.json(
          {
            error: usability.message,
            code: usability.code,
            merchant_name: safeMerchantName,
            status: link.status,
            expires_at: link.expires_at,
            expired_at: link.expired_at || link.expires_at
          },
          { status: 410 } // HTTP 410 Gone
        );
      }

      if (usability.code === 'PAID') {
        return NextResponse.json(
          {
            error: usability.message,
            code: 'PAID',
            merchant_name: safeMerchantName,
            status: 'paid',
            paid_at: link.paid_at,
            amount: Number(link.amount),
            amount_in_rupees: paiseToRupees(link.amount),
            title: link.title
          },
          { status: 200 }
        );
      }

      if (usability.code === 'PROCESSING') {
        const now = Date.now();
        const expiresAtMs = new Date(link.expires_at).getTime();
        const remainingSeconds = Math.max(0, Math.floor((expiresAtMs - now) / 1000));

        return NextResponse.json(
          {
            success: true,
            token: link.token,
            order_id: link.order_id,
            amount: Number(link.amount),
            amount_in_rupees: paiseToRupees(link.amount),
            currency: link.currency || 'INR',
            title: link.title || 'Direct Payment',
            description: link.description || '',
            customer_name: link.customer_name || '',
            customer_phone: link.customer_phone || '',
            link_type: link.link_type,
            status: 'processing',
            expires_at: link.expires_at,
            remaining_seconds: remainingSeconds,
            merchant: {
              business_name: safeMerchantName,
              upi_id: safeUpiId,
              paytm_tr_enabled: paytmCfg.enabled,
              theme_color: merchant?.theme_color || '#2563EB',
              bank_account_number: merchant?.bank_account_number ? `...${String(merchant.bank_account_number).slice(-4)}` : null,
              bank_name: merchant?.bank_name || null,
              bank_ifsc: merchant?.bank_ifsc || null
            }
          },
          {
            status: 200,
            headers: {
              'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
            }
          }
        );
      }

      return NextResponse.json({ error: usability.message }, { status: usability.httpStatus || 404 });
    }

    // 5. Active Link — Return sanitized public checkout information
    const now = Date.now();
    const expiresAtMs = new Date(link.expires_at).getTime();
    const remainingSeconds = Math.max(0, Math.floor((expiresAtMs - now) / 1000));

    return NextResponse.json(
      {
        success: true,
        token: link.token,
        amount: Number(link.amount),
        amount_in_rupees: paiseToRupees(link.amount),
        currency: link.currency || 'INR',
        title: link.title || 'Direct Payment',
        description: link.description || '',
        customer_name: link.customer_name || '',
        customer_phone: link.customer_phone || '',
        link_type: link.link_type,
        status: 'active',
        expires_at: link.expires_at,
        remaining_seconds: remainingSeconds,
        merchant: {
          business_name: safeMerchantName,
          upi_id: safeUpiId,
          paytm_tr_enabled: paytmCfg.enabled,
          theme_color: merchant?.theme_color || '#2563EB',
          bank_account_number: merchant?.bank_account_number ? `...${String(merchant.bank_account_number).slice(-4)}` : null,
          bank_name: merchant?.bank_name || null,
          bank_ifsc: merchant?.bank_ifsc || null
        }
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
        }
      }
    );
  } catch (err) {
    console.error('[API Pay Token GET Error]:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * POST /api/pay/[token]
 * Starts payment execution:
 * Atomically transitions link to 'processing' so cron cannot expire it mid-payment.
 * Creates an order record if not already created.
 */
export async function POST(request, { params }) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`pay_token_start_${clientIp}`, 30, 60 * 1000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many payment requests. Please wait a moment.' },
        { status: 429 }
      );
    }

    const token = params?.token?.trim();
    if (!token || !/^[0-9a-fA-F]{48,}$/.test(token)) {
      return NextResponse.json({ error: 'Payment link not found.' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const clientCustName = (body.customer_name || body.name || '').trim();
    const clientCustPhone = (body.customer_phone || body.phone || '').trim();
    const clientCustEmail = (body.customer_email || body.email || '').trim().toLowerCase();

    // 1. Fetch link
    const { data: link, error: linkErr } = await supabaseAdmin
      .from('payment_links')
      .select('*')
      .eq('token', token)
      .single();

    if (linkErr || !link) {
      return NextResponse.json({ error: 'Payment link not found.' }, { status: 404 });
    }

    const finalCustName = clientCustName || link.customer_name || '';
    const finalCustPhone = clientCustPhone || link.customer_phone || '';
    const finalCustEmail = clientCustEmail || link.metadata?.customer_email || '';

    // 2. Central usability check
    const usability = isLinkUsable(link);
    if (!usability.usable) {
      return NextResponse.json(
        { error: usability.message, code: usability.code },
        { status: usability.httpStatus || 400 }
      );
    }

    // 3. Generate Order ID
    const orderId = link.order_id || generateOrderId();
    const amountInRupees = parseFloat(paiseToRupees(link.amount));

    // 4. Create or sync order record in public.orders FIRST
    // (Must exist in orders table first to satisfy foreign key constraint payment_links_order_id_fkey)
    const { data: existingOrder } = await supabaseAdmin
      .from('orders')
      .select('id, status, utr, verified_at, amount')
      .eq('id', orderId)
      .maybeSingle();

    if (existingOrder && (existingOrder.status === 'verified' || existingOrder.status === 'completed' || existingOrder.status === 'paid')) {
      transitionLinkToPaid(link.token, { orderId: existingOrder.id, utr: existingOrder.utr }).catch(() => {});
      return NextResponse.json(
        {
          error: 'This payment order has already been completed and settled.',
          code: 'PAID',
          status: 'paid',
          order_id: existingOrder.id,
          paid_at: existingOrder.verified_at || new Date().toISOString()
        },
        { status: 200 }
      );
    }

    if (existingOrder && !existingOrder.customer_email && finalCustEmail) {
      await supabaseAdmin
        .from('orders')
        .update({
          customer_name: finalCustName || existingOrder.customer_name,
          customer_phone: finalCustPhone || existingOrder.customer_phone,
          customer_email: finalCustEmail,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingOrder.id);
    }

    if (!existingOrder) {
      const { error: insertErr } = await supabaseAdmin
        .from('orders')
        .insert([
          {
            id: orderId,
            merchant_id: link.merchant_id,
            amount: amountInRupees,
            method: 'UPI',
            note: link.title || 'Payment Link Checkout',
            customer_name: finalCustName,
            customer_phone: finalCustPhone,
            customer_email: finalCustEmail || null,
            external_ref: `pl_${link.token.slice(0, 12)}`,
            status: 'pending',
            mode: 'live'
          }
        ]);

      if (insertErr) {
        console.error('[API Pay Token POST] Failed to insert order:', insertErr);
        return NextResponse.json({ error: 'Failed to initialize order.' }, { status: 500 });
      }
    }

    // 5. Update payment link record
    if (link.link_type !== 'shared') {
      const transitionResult = await transitionLinkToProcessing(token, orderId);
      if (!transitionResult.success) {
        return NextResponse.json(
          {
            error: transitionResult.error || 'Payment link expired or is no longer active.',
            code: 'TRANSITION_FAILED'
          },
          { status: 410 }
        );
      }
    } else {
      // Shared links stay active for multi-use, but bind current order_id
      await supabaseAdmin
        .from('payment_links')
        .update({
          order_id: orderId,
          customer_name: finalCustName || link.customer_name,
          customer_phone: finalCustPhone || link.customer_phone,
          metadata: {
            ...(link.metadata || {}),
            ...(finalCustEmail ? { customer_email: finalCustEmail } : {})
          },
          updated_at: new Date().toISOString()
        })
        .eq('token', token);
    }

    // 6. Fetch merchant VPA
    const { data: merchant } = await supabaseAdmin
      .from('merchants')
      .select('business_name, upi_id, theme_color, setup_progress')
      .eq('id', link.merchant_id)
      .single();

    const paytmCfg = getPaytmBusinessConfig(merchant);
    const safeUpiId = getPublicMerchantCheckoutVpa(merchant, CONFIG.upiId || '');

    return NextResponse.json({
      success: true,
      order_id: orderId,
      amount: Number(link.amount),
      amount_in_rupees: amountInRupees.toFixed(2),
      status: 'processing',
      merchant_upi: safeUpiId,
      paytm_tr_enabled: paytmCfg.enabled,
      merchant_name: merchant?.business_name || 'MyMobPay Merchant'
    });

  } catch (err) {
    console.error('[API Pay Token POST Error]:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
