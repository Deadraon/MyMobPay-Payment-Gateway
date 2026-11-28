import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  escapeIlike,
  sanitizePostgrestValue,
  sanitizeOrIlikeTerm,
  isValidUtrFormat,
} from '../lib/querySanitize.js';

const ROOT = process.cwd();

test('--- PostgREST Filter & ILIKE Wildcard Injection Protection Suite ---', async (t) => {
  await t.test('1. escapeIlike neutralizes %, _, and \\ SQL LIKE wildcards', () => {
    assert.strictEqual(escapeIlike('%%%%%%%%'), '\\%\\%\\%\\%\\%\\%\\%\\%');
    assert.strictEqual(escapeIlike('________'), '\\_\\_\\_\\_\\_\\_\\_\\_');
    assert.strictEqual(escapeIlike('TEST_12345678'), 'TEST\\_12345678');
    assert.strictEqual(escapeIlike('100%\\discount_test'), '100\\%\\\\discount\\_test');
    assert.strictEqual(escapeIlike('412345678901'), '412345678901');
    assert.strictEqual(escapeIlike(null), '');
  });

  await t.test('2. sanitizePostgrestValue strips PostgREST .or() operators and control chars', () => {
    // Attempt to inject an extra OR condition like `,id.neq.0`
    const injectedOr = sanitizePostgrestValue('abc,id.neq.0');
    assert.strictEqual(injectedOr.includes(','), false, 'Commas must be stripped');

    // Attempt to break grouping parentheses or wildcards
    const grouped = sanitizePostgrestValue('foo),status.eq.paid,(bar*');
    assert.strictEqual(/[(),*\\"]/.test(grouped), false, 'PostgREST operators must be stripped');

    // Null bytes and control characters
    const withControl = sanitizePostgrestValue('ref\x00\r\n123');
    assert.strictEqual(withControl, 'ref123');
  });

  await t.test('3. sanitizeOrIlikeTerm strips PostgREST operators and escapes LIKE wildcards', () => {
    const payload = 'test%_,id.neq.0)';
    const sanitized = sanitizeOrIlikeTerm(payload);
    assert.strictEqual(sanitized, 'test\\%\\_id.neq.0');
    assert.strictEqual(sanitized.includes(','), false);
    assert.strictEqual(sanitized.includes(')'), false);
  });

  await t.test('4. isValidUtrFormat rejects wildcard/injection payloads and accepts genuine UTRs', () => {
    // Valid UTR / reference formats
    assert.strictEqual(isValidUtrFormat('412345678901'), true);
    assert.strictEqual(isValidUtrFormat('TEST_123456789012'), true);
    assert.strictEqual(isValidUtrFormat('MANUAL-123456'), true);

    // Wildcard and SQL/filter injection payloads
    assert.strictEqual(isValidUtrFormat('%%%%%%%%'), false, 'All-% wildcard UTR must be rejected');
    assert.strictEqual(isValidUtrFormat('123456%7890'), false, 'UTR containing % must be rejected');
    assert.strictEqual(isValidUtrFormat("123456' OR 1=1"), false, 'SQL quote injection must be rejected');
    assert.strictEqual(isValidUtrFormat('12345,id.neq.0'), false, 'PostgREST operator injection must be rejected');
    assert.strictEqual(isValidUtrFormat('1234567'), false, 'Too-short UTR must be rejected');
  });

  await t.test('5. Critical API routes and libs use querySanitize helpers', () => {
    const targets = [
      'app/api/payment-links/route.js',
      'app/api/orders/route.js',
      'app/api/orders/verify-utr/route.js',
      'app/api/orders/check-status/route.js',
      'app/api/payments/utr/route.js',
      'lib/adminAccountDeletion.js',
      'lib/paymentLinks.js',
      'lib/resolveIdentifier.js',
    ];

    for (const relPath of targets) {
      const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      assert.ok(
        content.includes('querySanitize'),
        `${relPath} must import querySanitize helpers`
      );
    }
  });

  await t.test('6. Browser components do not query orders table directly via anon client', () => {
    const browserTargets = [
      'app/status/[orderId]/page.jsx',
      'app/dashboard/page.jsx',
      'components/ConsoleActivationPaywall.jsx',
      'components/AdminConsole.jsx',
    ];

    for (const relPath of browserTargets) {
      const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      assert.strictEqual(
        /supabase\s*\.\s*from\(\s*['"`]orders['"`]\s*\)/.test(content),
        false,
        `${relPath} must not query orders table directly from the browser`
      );
    }

    const merchantOrdersRoute = fs.readFileSync(path.join(ROOT, 'app/api/merchant/orders/route.js'), 'utf8');
    assert.ok(merchantOrdersRoute.includes('authenticateMerchant'), 'GET /api/merchant/orders must authenticate merchant');

    const adminOrdersRoute = fs.readFileSync(path.join(ROOT, 'app/api/admin/orders/route.js'), 'utf8');
    assert.ok(adminOrdersRoute.includes('export async function GET') && adminOrdersRoute.includes('verifyAdminAuth'), 'GET /api/admin/orders must verify admin auth');
  });

  await t.test('7. Public platformApiKey cannot bypass merchant/admin auth and admin IDs are not in dashboard client JS', async () => {
    const { authenticateMerchant } = await import('../lib/merchantAuth.js');
    const { CONFIG } = await import('../lib/config.js');
    const fakeReq = new Request('https://example.com/api/payment-links', {
      headers: { 'x-api-key': CONFIG.platformApiKey },
    });
    const authRes = await authenticateMerchant(fakeReq);
    assert.strictEqual(authRes.merchant, null, 'authenticateMerchant must reject public platformApiKey');
    assert.strictEqual(authRes.status, 401);

    const statusRoute = fs.readFileSync(path.join(ROOT, 'app/api/merchant/orders/status/route.js'), 'utf8');
    assert.ok(statusRoute.includes('verifyAdminAuth(request)'), 'orders/status must use verifyAdminAuth');
    assert.strictEqual(statusRoute.includes('merchant.api_key === CONFIG.platformApiKey'), false, 'orders/status must not grant admin via CONFIG.platformApiKey');

    const devConsole = fs.readFileSync(path.join(ROOT, 'components/DeveloperConsoleRedesign.jsx'), 'utf8');
    assert.strictEqual(devConsole.includes('677d9312-a53f-4b96-815f-53e0eee1b292'), false, 'DeveloperConsole must not fall back to platform key');

    const dashboard = fs.readFileSync(path.join(ROOT, 'app/dashboard/page.jsx'), 'utf8');
    assert.strictEqual(dashboard.includes('chauhankunal695@gmail.com'), false, 'dashboard must not hardcode admin emails');
    assert.strictEqual(dashboard.includes('dd45279e-7a2c-413c-9e24-24d88011b680'), false, 'dashboard must not hardcode admin UUID');
    assert.ok(dashboard.includes("dynamic(() => import('@/components/AdminConsole')"), 'AdminConsole must be lazy-loaded');
  });

  await t.test('8. Statement, coupon, cron, and notification endpoints enforce auth & fail-closed checks', () => {
    const stmtRoute = fs.readFileSync(path.join(ROOT, 'app/api/merchant/statement/email/route.js'), 'utf8');
    assert.ok(stmtRoute.includes('authenticateMerchant') && stmtRoute.includes('verifyAdminAuth'), 'statement/email must enforce auth');

    const couponRoute = fs.readFileSync(path.join(ROOT, 'app/api/coupons/apply/route.js'), 'utf8');
    assert.ok(couponRoute.includes('authenticateMerchant'), 'coupons/apply must check auth or verified pending order');

    for (const cronPath of ['app/api/cron/cancel-expired/route.js', 'app/api/cron/expire-links/route.js']) {
      const cronSrc = fs.readFileSync(path.join(ROOT, cronPath), 'utf8');
      assert.ok(cronSrc.includes('safeBearerMatch'), `${cronPath} must fail closed when CRON_SECRET is missing`);
    }

    const notifRoute = fs.readFileSync(path.join(ROOT, 'app/api/webhook/notification/route.js'), 'utf8');
    assert.ok(notifRoute.includes('timingSafeEqual') && notifRoute.includes('checkRateLimit'), 'webhook/notification must use timingSafeEqual and rate limiting');
  });
});
