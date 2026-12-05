export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { authenticateMerchant } from '@/lib/merchantAuth';
import {
  getPaytmBusinessConfig,
  isPaytmBusinessFeatureEnabled,
  isValidPaytmMid,
  isValidUpiVpa,
  testPaytmMidConnection,
} from '@/lib/verification/paytmBusiness';

/**
 * GET /api/merchant/verification/paytm
 * Returns the authenticated merchant's Paytm Business MID auto-verification config.
 */
export async function GET(request) {
  try {
    const { merchant, error, status } = await authenticateMerchant(request);
    if (error || !merchant) {
      return NextResponse.json({ error: error || 'Unauthorized' }, { status: status || 401 });
    }

    return NextResponse.json({
      success: true,
      feature_enabled: isPaytmBusinessFeatureEnabled(),
      config: getPaytmBusinessConfig(merchant),
    });
  } catch (err) {
    console.error('[API Paytm Config GET Error]:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/merchant/verification/paytm
 * Save, enable, disable, or test Paytm Business MID auto-verification.
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { merchant, error, status } = await authenticateMerchant(request, body);
    if (error || !merchant) {
      return NextResponse.json({ error: error || 'Unauthorized' }, { status: status || 401 });
    }

    const action = String(body.action || 'save').toLowerCase();
    const currentProgress = merchant.setup_progress && typeof merchant.setup_progress === 'object'
      ? merchant.setup_progress
      : {};
    const existingPaytm = currentProgress.paytm_business && typeof currentProgress.paytm_business === 'object'
      ? currentProgress.paytm_business
      : {};

    if (action === 'disable') {
      const clearCreds = Boolean(body.clear);
      const updatedPaytm = clearCreds
        ? { enabled: false, mid: '', upi_id: '', updated_at: new Date().toISOString() }
        : { ...existingPaytm, enabled: false, updated_at: new Date().toISOString() };

      const updatedProgress = {
        ...currentProgress,
        paytm_business: updatedPaytm,
      };

      const { error: updateErr } = await supabaseAdmin
        .from('merchants')
        .update({ setup_progress: updatedProgress })
        .eq('id', merchant.id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: 'Paytm Business MID auto-verification disabled. Gmail & SMS forwarding remain active.',
        config: getPaytmBusinessConfig({ setup_progress: updatedProgress }),
        setup_progress: updatedProgress,
      });
    }

    if (action === 'test') {
      if (!isPaytmBusinessFeatureEnabled()) {
        return NextResponse.json(
          { success: false, error: 'Paytm Business verification is disabled by server configuration.' },
          { status: 403 }
        );
      }

      const targetMid = String(body.mid || existingPaytm.mid || '').trim();
      if (!isValidPaytmMid(targetMid)) {
        return NextResponse.json(
          { success: false, error: 'Enter a valid Paytm Business MID (8–40 alphanumeric characters).' },
          { status: 400 }
        );
      }

      const probe = await testPaytmMidConnection(targetMid);

      if (existingPaytm.mid === targetMid) {
        const updatedProgress = {
          ...currentProgress,
          paytm_business: {
            ...existingPaytm,
            last_tested_at: new Date().toISOString(),
            last_test_status: probe.reachable ? 'reachable' : 'error',
          },
        };
        try {
          await supabaseAdmin
            .from('merchants')
            .update({ setup_progress: updatedProgress })
            .eq('id', merchant.id);
        } catch {}
      }

      return NextResponse.json({
        success: probe.reachable,
        ...probe,
      });
    }

    if (action === 'save') {
      if (!isPaytmBusinessFeatureEnabled()) {
        return NextResponse.json(
          { error: 'Paytm Business verification is disabled by server configuration.' },
          { status: 403 }
        );
      }

      const cleanMid = String(body.mid || '').trim();
      if (!isValidPaytmMid(cleanMid)) {
        return NextResponse.json(
          { error: 'Invalid Paytm Business MID. Expected 8–40 alphanumeric characters (letters, numbers, _ or -).' },
          { status: 400 }
        );
      }

      const rawUpi = String(body.upi_id || '').trim();
      let cleanUpi = '';
      if (rawUpi) {
        if (!isValidUpiVpa(rawUpi)) {
          return NextResponse.json(
            { error: 'Invalid Paytm Business UPI ID format (e.g. paytmqr281005050101...@paytm).' },
            { status: 400 }
          );
        }
        cleanUpi = rawUpi;
      } else if (isValidUpiVpa(merchant.upi_id)) {
        cleanUpi = merchant.upi_id.trim();
      } else {
        return NextResponse.json(
          { error: 'Please enter your Paytm Business UPI ID (or configure a primary UPI ID first).' },
          { status: 400 }
        );
      }

      const updatedPaytm = {
        ...existingPaytm,
        enabled: true,
        mid: cleanMid,
        upi_id: cleanUpi,
        updated_at: new Date().toISOString(),
      };

      const updatedProgress = {
        ...currentProgress,
        paytm_business: updatedPaytm,
      };

      const { error: updateErr } = await supabaseAdmin
        .from('merchants')
        .update({ setup_progress: updatedProgress })
        .eq('id', merchant.id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: 'Paytm Business MID auto-verification enabled! Checkout QRs will include your order reference for automatic status matching.',
        config: getPaytmBusinessConfig({ setup_progress: updatedProgress }),
        setup_progress: updatedProgress,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err) {
    console.error('[API Paytm Config POST Error]:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
