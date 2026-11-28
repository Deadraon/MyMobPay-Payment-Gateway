import { NextResponse } from 'next/server';
import { validateAndApplyGiftCode } from '@/lib/adminSettings.js';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit.js';
import { authenticateMerchant } from '@/lib/merchantAuth.js';
import { supabaseAdmin } from '@/lib/supabase.js';

export async function POST(request) {
  try {
    // Rate limit: 10 attempts per minute per IP to prevent brute-forcing gift codes
    const clientIp = getClientIp(request);
    const limit = checkRateLimit(`coupon_apply_${clientIp}`, 10, 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many code redemption attempts. Please wait ${limit.resetInSeconds} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { code } = body;
    const targetOrderId = body.orderId || body.order_id || null;

    if (!code || typeof code !== 'string') {
      return NextResponse.json({ error: 'Please enter a valid gift/promo code.' }, { status: 400 });
    }

    // Require either an authenticated merchant session OR a valid existing pending order
    const authRes = await authenticateMerchant(request, body);
    const authedMerchant = authRes?.merchant || null;

    let targetMerchantId = authedMerchant?.id || null;
    let originalAmount = null;

    if (targetOrderId) {
      const { data: order } = await supabaseAdmin
        .from('orders')
        .select('id, amount, status, external_ref, note, merchant_id')
        .eq('id', String(targetOrderId).trim())
        .maybeSingle();

      if (!order) {
        return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
      }
      if (order.status !== 'pending') {
        return NextResponse.json({ error: 'Promo code can only be applied to pending orders.' }, { status: 400 });
      }
      originalAmount = parseFloat(order.amount);
      if (!targetMerchantId && order.external_ref && /^[0-9a-f-]{36}$/i.test(order.external_ref)) {
        targetMerchantId = order.external_ref;
      }
    } else if (authedMerchant) {
      originalAmount = typeof body.amount === 'number' ? body.amount : parseFloat(body.amount || '499');
    } else {
      return NextResponse.json({ error: 'Authentication or a valid order ID is required.' }, { status: 401 });
    }

    if (!originalAmount || Number.isNaN(originalAmount) || originalAmount <= 0) {
      return NextResponse.json({ error: 'Invalid order amount.' }, { status: 400 });
    }

    const result = await validateAndApplyGiftCode(
      code,
      targetMerchantId,
      targetOrderId ? String(targetOrderId).trim() : null,
      originalAmount
    );

    if (!result.valid) {
      return NextResponse.json({ error: result.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      isFree: result.isFree,
      discountedAmount: result.discountedAmount,
      new_amount: result.discountedAmount,
      discount: result.discount,
      daysGranted: result.daysGranted,
      code: result.code?.code,
      coupon: result.code?.code,
      message: result.message
    });
  } catch (err) {
    console.error('POST /api/coupons/apply error:', err);
    return NextResponse.json({ error: err.message || 'Error applying code' }, { status: 500 });
  }
}
