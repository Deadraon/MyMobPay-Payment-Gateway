export const dynamic = 'force-dynamic';
export const revalidate = 0;

import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { authenticateMerchant, hashApiKey } from '@/lib/merchantAuth';
import { detectSubscriptionTier } from '@/lib/subscriptionOrders';

/**
 * POST /api/merchant/profile/sync
 * Server-side synchronization of merchant API key, subscription status,
 * expiry enforcement, and sandbox mode gating.
 * Prevents clients from modifying billing/subscription fields directly.
 */
export async function POST(request) {
  try {
    const { merchant, error: authErr, status: authStatus } = await authenticateMerchant(request);
    if (authErr || !merchant) {
      return NextResponse.json({ error: authErr || 'Unauthorized' }, { status: authStatus || 401 });
    }

    const updates = {};
    const data = { ...merchant };

    // 1. Ensure merchant has an API key & SHA-256 hash
    if (!data.api_key) {
      const newKey = crypto.randomUUID();
      updates.api_key = newKey;
      updates.api_key_hash = hashApiKey(newKey);
      data.api_key = newKey;
    } else if (!data.api_key_hash) {
      updates.api_key_hash = hashApiKey(data.api_key);
    }

    // 2. Auto-expire if subscription_expires_at has passed
    if (data.subscription_status === 'active' && data.subscription_expires_at) {
      if (new Date(data.subscription_expires_at) < new Date()) {
        data.subscription_status = 'expired';
        data.sandbox_mode = true;
        updates.subscription_status = 'expired';
        updates.sandbox_mode = true;
      }
    }

    // 3. Sync from latest verified live subscription order
    const { data: verifiedOrders } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('external_ref', data.id)
      .eq('status', 'verified')
      .order('created_at', { ascending: false })
      .limit(1);

    if (verifiedOrders && verifiedOrders.length > 0) {
      const ord = verifiedOrders[0];
      const isMockOrder = ord.utr && (ord.utr.startsWith('TS_MOCK_') || ord.utr.startsWith('TEST_'));
      if (!isMockOrder && ord.mode !== 'test') {
        const detectedTier = detectSubscriptionTier(ord);
        const planCode = detectedTier?.id || 'growth';
        const orderDate = new Date(ord.verified_at || ord.created_at);
        const durationDays = (ord.amount >= 900 || ord.note?.toLowerCase().includes('annual')) ? 365 : 30;
        const expiryDate = new Date(orderDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

        const currentPlanType = data.setup_progress?.plan_type;
        const needsPlanSync = !currentPlanType || currentPlanType === 'subscription' || currentPlanType === '1month';

        if (expiryDate > new Date()) {
          if (data.subscription_status !== 'active' || needsPlanSync) {
            const currProg = data.setup_progress || {};
            const updatedProg = {
              ...currProg,
              subscription_activated_at: currProg.subscription_activated_at || orderDate.toISOString(),
              plan_type: planCode,
              last_payment_at: orderDate.toISOString(),
              last_order_id: ord.id,
            };
            data.subscription_status = 'active';
            data.subscription_expires_at = expiryDate.toISOString();
            data.sandbox_mode = false;
            data.setup_progress = updatedProg;

            updates.subscription_status = 'active';
            updates.subscription_expires_at = expiryDate.toISOString();
            updates.sandbox_mode = false;
            updates.setup_progress = updatedProg;
          }
        } else if (data.subscription_status === 'active') {
          const currProg = data.setup_progress || {};
          const updatedProg = {
            ...currProg,
            plan_type: planCode,
            last_order_id: ord.id,
          };
          data.subscription_status = 'expired';
          data.subscription_expires_at = expiryDate.toISOString();
          data.sandbox_mode = true;
          data.setup_progress = updatedProg;

          updates.subscription_status = 'expired';
          updates.subscription_expires_at = expiryDate.toISOString();
          updates.sandbox_mode = true;
          updates.setup_progress = updatedProg;
        }
      }
    }

    // 4. Force sandbox_mode = true when subscription is not active
    const isSubExpiredCheck = Boolean(
      data.subscription_status !== 'active' ||
      (data.subscription_expires_at && new Date(data.subscription_expires_at).getTime() < Date.now())
    );
    if (isSubExpiredCheck && data.sandbox_mode === false) {
      data.sandbox_mode = true;
      updates.sandbox_mode = true;
    }

    if (Object.keys(updates).length > 0) {
      await supabaseAdmin
        .from('merchants')
        .update(updates)
        .eq('id', data.id);
    }

    return NextResponse.json({ profile: data }, { status: 200 });
  } catch (err) {
    console.error('POST /api/merchant/profile/sync error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
