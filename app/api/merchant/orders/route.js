export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { authenticateMerchant } from '@/lib/merchantAuth';

/**
 * GET /api/merchant/orders
 * Authenticated merchant endpoint for fetching the merchant's own orders
 * or their platform subscription orders (where external_ref = merchant.id).
 *
 * Query params:
 * - scope: 'merchant' (default) | 'subscription'
 * - status: optional exact status filter (e.g. 'verified')
 * - since: optional ISO timestamp lower bound for created_at
 * - limit: optional max rows (1..500)
 */
export async function GET(request) {
  try {
    const { merchant, error: authErr, status: authStatus } = await authenticateMerchant(request);
    if (authErr || !merchant) {
      return NextResponse.json({ error: authErr || 'Unauthorized' }, { status: authStatus || 401 });
    }

    const { searchParams } = new URL(request.url);
    const scope = (searchParams.get('scope') || 'merchant').toLowerCase();
    const statusFilter = searchParams.get('status')?.trim();
    const since = searchParams.get('since')?.trim();
    const rawLimit = parseInt(searchParams.get('limit') || '', 10);

    let query = supabaseAdmin
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (scope === 'subscription') {
      query = query.eq('external_ref', merchant.id);
    } else {
      query = query.eq('merchant_id', merchant.id);
    }

    if (statusFilter) {
      query = query.eq('status', statusFilter);
    }

    if (since && !Number.isNaN(Date.parse(since))) {
      query = query.gte('created_at', since);
    }

    if (!Number.isNaN(rawLimit) && rawLimit > 0) {
      query = query.limit(Math.min(500, rawLimit));
    }

    const { data, error } = await query;

    if (error) {
      console.error('[GET /api/merchant/orders Error]:', error);
      return NextResponse.json({ error: 'Failed to retrieve orders.' }, { status: 500 });
    }

    return NextResponse.json(
      { orders: data || [] },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (err) {
    console.error('GET /api/merchant/orders error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
