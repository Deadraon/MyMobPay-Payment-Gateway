import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { sendMonthlyStatementEmail } from '@/lib/mailer';
import { resolveMerchantIdToUuid, formatMerchantId } from '@/lib/merchantId';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { authenticateMerchant } from '@/lib/merchantAuth';
import { verifyAdminAuth } from '@/lib/adminSettings';

export async function POST(req) {
  try {
    const clientIp = getClientIp(req);
    const rateLimit = checkRateLimit(`statement_email_${clientIp}`, 10, 60 * 1000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many statement requests. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const isAdmin = await verifyAdminAuth(req);
    let authedMerchant = null;
    if (!isAdmin) {
      const authRes = await authenticateMerchant(req, body);
      if (authRes.error || !authRes.merchant) {
        return NextResponse.json({ error: authRes.error || 'Unauthorized' }, { status: authRes.status || 401 });
      }
      authedMerchant = authRes.merchant;
    }

    const {
      merchantId,
      month,
      year,
      toEmail
    } = body;

    const requestedId = merchantId || authedMerchant?.id;
    if (!requestedId) {
      return NextResponse.json({ error: 'Merchant ID is required.' }, { status: 400 });
    }

    const actualMerchantId = (await resolveMerchantIdToUuid(requestedId)) || requestedId;

    if (!isAdmin && authedMerchant && actualMerchantId !== authedMerchant.id) {
      return NextResponse.json({ error: 'Forbidden: You can only request statements for your own account.' }, { status: 403 });
    }

    // 1. Fetch merchant details
    const { data: merchant, error: fetchErr } = await supabaseAdmin
      .from('merchants')
      .select('id, business_name, upi_id')
      .eq('id', actualMerchantId)
      .single();

    if (fetchErr || !merchant) {
      return NextResponse.json({ error: 'Merchant account not found.' }, { status: 404 });
    }

    // 2. Resolve recipient email (non-admin callers can only send to their own verified Auth email)
    let recipientEmail = isAdmin ? (toEmail || '') : '';
    if (!recipientEmail) {
      try {
        const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(actualMerchantId);
        recipientEmail = authUser?.user?.email || '';
      } catch (e) {
        // fallback
      }
    }

    if (!recipientEmail) {
      return NextResponse.json(
        { error: 'No registered recipient email found for this merchant account.' },
        { status: 400 }
      );
    }

    // 3. Calculate target month and date boundaries
    const now = new Date();
    const targetYear = parseInt(year, 10) || now.getFullYear();
    const targetMonth = parseInt(month, 10) || (now.getMonth() + 1); // 1-12

    const startDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthName = monthNames[targetMonth - 1] || 'Current';
    const monthYear = `${monthName} ${targetYear}`;
    const statementPeriod = `01 ${monthName.slice(0, 3)} ${targetYear} – ${endDate.getUTCDate()} ${monthName.slice(0, 3)} ${targetYear}`;

    // 4. Query merchant orders for this month
    const { data: orders, error: ordersErr } = await supabaseAdmin
      .from('orders')
      .select('id, amount, status, utr, customer_utr, external_ref, customer_name, created_at, mode')
      .or(`merchant_id.eq.${actualMerchantId},project.eq.${actualMerchantId}`)
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: false });

    if (ordersErr) {
      console.error('[STATEMENT EMAIL API] Orders query error:', ordersErr);
      return NextResponse.json({ error: 'Failed to retrieve transactions for statement.' }, { status: 500 });
    }

    const orderList = orders || [];
    const settledOrders = orderList.filter(o => o.status === 'verified' || o.status === 'completed' || o.status === 'paid');
    const totalVolume = settledOrders.reduce((sum, o) => sum + (parseFloat(o.amount) || 0), 0);
    const successfulCount = settledOrders.length;
    const failedCount = orderList.filter(o => o.status === 'failed' || o.status === 'cancelled' || o.status === 'expired').length;
    const transactionCount = orderList.length;

    // 5. Send the statement via SendPulse
    const result = await sendMonthlyStatementEmail({
      to: recipientEmail,
      businessName: merchant.business_name || 'Merchant Partner',
      mid: formatMerchantId(actualMerchantId),
      monthYear,
      totalVolume,
      transactionCount,
      successfulCount,
      failedCount,
      settlementVpa: merchant.upi_id || merchant.settlement_vpa || 'Direct Bank Settlement (NPCI)',
      statementPeriod,
      recentOrders: orderList.slice(0, 20),
    });

    return NextResponse.json({
      success: true,
      message: `Monthly account statement for ${monthYear} successfully dispatched to ${recipientEmail} via SendPulse.`,
      recipientEmail,
      monthYear,
      totalVolume,
      transactionCount,
      provider: result.provider || 'sendpulse',
      messageId: result.id || null
    });

  } catch (err) {
    console.error('[STATEMENT EMAIL API] Unexpected error:', err);
    return NextResponse.json({ error: err.message || 'Failed to dispatch monthly statement' }, { status: 500 });
  }
}
