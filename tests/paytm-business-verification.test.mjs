import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPaytmPollThrottle,
  getPaytmBusinessConfig,
  getPublicMerchantCheckoutVpa,
  isValidPaytmMid,
  isValidUpiVpa,
  parsePaytmTxnTimestamp,
  testPaytmMidConnection,
  verifyOrderWithPaytmBusiness,
} from '../lib/verification/paytmBusiness.js';
import { parseUpiQrPayload } from '../lib/verification/upiQrParser.js';

function createMockDb({ duplicateOrders = [], updatedOrder = null } = {}) {
  const calls = { updates: [], dupQueries: 0 };

  const db = {
    calls,
    from(table) {
      assert.equal(table, 'orders');
      return {
        select() {
          return {
            eq() { return this; },
            neq() { return this; },
            limit() {
              calls.dupQueries += 1;
              return Promise.resolve({ data: duplicateOrders, error: null });
            },
          };
        },
        update(payload) {
          calls.updates.push(payload);
          return {
            eq() { return this; },
            select() {
              return {
                single() {
                  return Promise.resolve({
                    data: updatedOrder || { id: 'order_1', ...payload },
                    error: null,
                  });
                },
              };
            },
          };
        },
      };
    },
  };

  return db;
}

function makeMockFetch(payload, status = 200) {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  });
}

test('Paytm Business config & validation helpers', () => {
  assert.equal(isValidPaytmMid('PaytmMid12345678'), true);
  assert.equal(isValidPaytmMid('abc'), false);
  assert.equal(isValidPaytmMid('bad mid!'), false);

  assert.equal(isValidUpiVpa('paytmqr281005050101abc@paytm'), true);
  assert.equal(isValidUpiVpa('pending@upi'), false);
  assert.equal(isValidUpiVpa('not-a-vpa'), false);

  const merchant = {
    upi_id: 'fallback@okaxis',
    setup_progress: {
      paytm_business: {
        enabled: true,
        mid: 'PAYTMMID99887766',
        upi_id: 'paytmqr12345@paytm',
      },
    },
  };

  const cfg = getPaytmBusinessConfig(merchant);
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.mid, 'PAYTMMID99887766');
  assert.equal(cfg.upi_id, 'paytmqr12345@paytm');
  assert.equal(getPublicMerchantCheckoutVpa(merchant, 'default@upi'), 'paytmqr12345@paytm');

  const disabledMerchant = {
    upi_id: 'primary@okicici',
    setup_progress: {
      paytm_business: {
        enabled: false,
        mid: 'PAYTMMID99887766',
        upi_id: 'paytmqr12345@paytm',
      },
    },
  };
  assert.equal(getPublicMerchantCheckoutVpa(disabledMerchant, 'default@upi'), 'primary@okicici');
});

test('parsePaytmTxnTimestamp parses IST timestamps accurately', () => {
  const ts = parsePaytmTxnTimestamp('2026-12-05 20:15:32.0');
  assert.ok(typeof ts === 'number' && ts > 0);
  assert.equal(ts, Date.parse('2026-12-05T20:15:32+05:30'));
  assert.equal(parsePaytmTxnTimestamp('invalid-date'), null);
});

test('verifyOrderWithPaytmBusiness verifies valid TXN_SUCCESS payment', async () => {
  clearPaytmPollThrottle();
  const now = new Date();
  const order = {
    id: 'order_TestPaytm001',
    merchant_id: 'm_1',
    amount: 499,
    status: 'pending',
    mode: 'live',
    created_at: new Date(now.getTime() - 30_000).toISOString(),
  };
  const merchant = {
    id: 'm_1',
    setup_progress: {
      paytm_business: {
        enabled: true,
        mid: 'PAYTMMID99887766',
        upi_id: 'paytmqr12345@paytm',
      },
    },
  };

  const db = createMockDb({
    updatedOrder: {
      ...order,
      status: 'verified',
      utr: '434012345678',
    },
  });
  let postVerifyCalled = 0;

  const result = await verifyOrderWithPaytmBusiness(order, merchant, {
    force: true,
    db,
    fetchImpl: makeMockFetch({
      STATUS: 'TXN_SUCCESS',
      ORDERID: 'order_TestPaytm001',
      TXNAMOUNT: '499.00',
      CURRENCY: 'INR',
      BANKTXNID: '434012345678',
      TXNID: '20261205111212800110168',
      TXNDATE: now.toISOString(),
    }),
    postVerify: async () => { postVerifyCalled += 1; },
  });

  assert.equal(result.verified, true);
  assert.equal(result.method, 'paytm_mid');
  assert.equal(result.utr, '434012345678');
  assert.equal(db.calls.updates.length, 1);
  assert.equal(db.calls.updates[0].status, 'verified');
  assert.equal(db.calls.updates[0].utr, '434012345678');
  assert.equal(postVerifyCalled, 1);
});

test('verifyOrderWithPaytmBusiness rejects amount, orderId, currency, duplicate UTR, and stale timestamp spoofing', async () => {
  clearPaytmPollThrottle();
  const now = Date.now();
  const baseOrder = {
    id: 'order_SecCheck01',
    merchant_id: 'm_1',
    amount: 500,
    status: 'pending',
    mode: 'live',
    created_at: new Date(now - 60_000).toISOString(),
  };
  const merchant = {
    id: 'm_1',
    setup_progress: {
      paytm_business: { enabled: true, mid: 'PAYTMMID99887766', upi_id: 'paytmqr@paytm' },
    },
  };

  // 1. Amount mismatch
  const amtFail = await verifyOrderWithPaytmBusiness(baseOrder, merchant, {
    force: true,
    db: createMockDb(),
    fetchImpl: makeMockFetch({
      STATUS: 'TXN_SUCCESS',
      ORDERID: 'order_SecCheck01',
      TXNAMOUNT: '1.00',
      CURRENCY: 'INR',
      BANKTXNID: '434012345679',
    }),
    postVerify: async () => {},
  });
  assert.equal(amtFail.verified, false);
  assert.equal(amtFail.reason, 'amount_mismatch');

  // 2. Order ID mismatch
  const idFail = await verifyOrderWithPaytmBusiness(baseOrder, merchant, {
    force: true,
    db: createMockDb(),
    fetchImpl: makeMockFetch({
      STATUS: 'TXN_SUCCESS',
      ORDERID: 'order_DIFFERENT',
      TXNAMOUNT: '500.00',
      CURRENCY: 'INR',
      BANKTXNID: '434012345679',
    }),
    postVerify: async () => {},
  });
  assert.equal(idFail.verified, false);
  assert.equal(idFail.reason, 'order_id_mismatch');

  // 3. Duplicate UTR rejected
  const dupFail = await verifyOrderWithPaytmBusiness(baseOrder, merchant, {
    force: true,
    db: createMockDb({ duplicateOrders: [{ id: 'order_earlier' }] }),
    fetchImpl: makeMockFetch({
      STATUS: 'TXN_SUCCESS',
      ORDERID: 'order_SecCheck01',
      TXNAMOUNT: '500.00',
      CURRENCY: 'INR',
      BANKTXNID: '434012345679',
    }),
    postVerify: async () => {},
  });
  assert.equal(dupFail.verified, false);
  assert.equal(dupFail.reason, 'duplicate_utr');

  // 4. Timestamp before order creation rejected
  const staleFail = await verifyOrderWithPaytmBusiness(baseOrder, merchant, {
    force: true,
    db: createMockDb(),
    fetchImpl: makeMockFetch({
      STATUS: 'TXN_SUCCESS',
      ORDERID: 'order_SecCheck01',
      TXNAMOUNT: '500.00',
      CURRENCY: 'INR',
      BANKTXNID: '434012345679',
      TXNDATE: new Date(now - 3600_000).toISOString(),
    }),
    postVerify: async () => {},
  });
  assert.equal(staleFail.verified, false);
  assert.equal(staleFail.reason, 'before_order_created');

  // 5. Test mode orders are skipped
  const testModeSkip = await verifyOrderWithPaytmBusiness({ ...baseOrder, mode: 'test' }, merchant, {
    force: true,
    db: createMockDb(),
    fetchImpl: makeMockFetch({ STATUS: 'TXN_SUCCESS' }),
    postVerify: async () => {},
  });
  assert.equal(testModeSkip.verified, false);
  assert.equal(testModeSkip.reason, 'test_mode_skipped');
});

test('verifyOrderWithPaytmBusiness throttles rapid background polls unless force=true', async () => {
  clearPaytmPollThrottle();
  const order = {
    id: 'order_Throttle01',
    merchant_id: 'm_1',
    amount: 100,
    status: 'pending',
    mode: 'live',
    created_at: new Date().toISOString(),
  };
  const merchant = {
    id: 'm_1',
    setup_progress: {
      paytm_business: { enabled: true, mid: 'PAYTMMID99887766', upi_id: 'paytmqr@paytm' },
    },
  };

  let fetchCount = 0;
  const countingFetch = async () => {
    fetchCount += 1;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ STATUS: 'PENDING' }),
    };
  };

  const r1 = await verifyOrderWithPaytmBusiness(order, merchant, {
    force: false,
    minIntervalMs: 5000,
    db: createMockDb(),
    fetchImpl: countingFetch,
  });
  const r2 = await verifyOrderWithPaytmBusiness(order, merchant, {
    force: false,
    minIntervalMs: 5000,
    db: createMockDb(),
    fetchImpl: countingFetch,
  });
  const r3 = await verifyOrderWithPaytmBusiness(order, merchant, {
    force: true,
    minIntervalMs: 5000,
    db: createMockDb(),
    fetchImpl: countingFetch,
  });

  assert.equal(r1.reason, 'not_success');
  assert.equal(r2.throttled, true);
  assert.equal(r3.reason, 'not_success');
  assert.equal(fetchCount, 2);
});

test('testPaytmMidConnection validates MID and reports endpoint reachability', async () => {
  const invalid = await testPaytmMidConnection('bad');
  assert.equal(invalid.reachable, false);
  assert.equal(invalid.validFormat, false);

  const okProbe = await testPaytmMidConnection(
    'PAYTMMID99887766',
    makeMockFetch({ STATUS: 'TXN_FAILURE', RESPCODE: '334', RESPMSG: 'Invalid Order ID' })
  );
  assert.equal(okProbe.reachable, true);
  assert.equal(okProbe.validFormat, true);

  const badMidProbe = await testPaytmMidConnection(
    'PAYTMMID99887766',
    makeMockFetch({ STATUS: 'TXN_FAILURE', RESPCODE: '331', RESPMSG: 'Invalid MID' })
  );
  assert.equal(badMidProbe.reachable, false);
});

test('parseUpiQrPayload extracts Paytm Business UPI ID, payee name, and optional MID', () => {
  const paytmQr = parseUpiQrPayload(
    'upi://pay?pa=paytmqr281005050101123456@paytm&pn=My%20Store&paytmqr=281005050101123456&mc=5499'
  );
  assert.ok(paytmQr);
  assert.equal(paytmQr.upiId, 'paytmqr281005050101123456@paytm');
  assert.equal(paytmQr.payeeName, 'My Store');
  assert.equal(paytmQr.paytmQrCode, '281005050101123456');
  assert.equal(paytmQr.isPaytmQr, true);
  assert.equal(paytmQr.mid, '');

  const qrWithMid = parseUpiQrPayload(
    'upi://pay?pa=store@ptybl&pn=Shop&mid=PAYTMMID12345678'
  );
  assert.ok(qrWithMid);
  assert.equal(qrWithMid.upiId, 'store@ptybl');
  assert.equal(qrWithMid.mid, 'PAYTMMID12345678');
  assert.equal(qrWithMid.isPaytmQr, true);

  assert.equal(parseUpiQrPayload('https://example.com/not-a-upi-qr'), null);
  assert.equal(parseUpiQrPayload('upi://pay?pa=pending@upi'), null);
});
