export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getAdminSettings, isAuthorizedAdminUser } from '@/lib/adminSettings';

/**
 * GET /api/auth/admin-check
 * Verifies server-side whether the currently authenticated Supabase user
 * is an authorized platform administrator, without shipping admin email lists
 * or user IDs to client JS bundles.
 */
export async function GET(request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ isAdmin: false }, { status: 200 });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    if (!token) {
      return NextResponse.json({ isAdmin: false }, { status: 200 });
    }

    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) {
      return NextResponse.json({ isAdmin: false }, { status: 200 });
    }

    const settings = await getAdminSettings();
    const isAdmin = isAuthorizedAdminUser(user, settings?.admin_email);

    return NextResponse.json({ isAdmin: Boolean(isAdmin) }, { status: 200 });
  } catch (err) {
    console.error('admin-check error:', err);
    return NextResponse.json({ isAdmin: false }, { status: 200 });
  }
}
