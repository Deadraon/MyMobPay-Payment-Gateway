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
});
