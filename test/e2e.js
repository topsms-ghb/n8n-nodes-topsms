'use strict';
// Opt-in end-to-end check against a running TopSMS API using a TEST API key (sends nothing, charges nothing).
// Not part of `npm test`. Usage:
//   TOPSMS_BASE_URL=http://localhost:3000 TOPSMS_TEST_CLIENT_ID=... TOPSMS_TEST_SECRET=... node --test test/e2e.js
// Optional: TOPSMS_LIVE_CLIENT_ID/SECRET of a live key on an account WITHOUT credit (expects 402, nothing is sent),
//           TOPSMS_READONLY_CLIENT_ID/SECRET of a key with only the "read" scope (expects 403).
const test = require('node:test');
const assert = require('node:assert/strict');
const { runNode } = require('./harness');

const base = process.env.TOPSMS_BASE_URL;
const key = (label) => {
	const clientId = process.env[`TOPSMS_${label}_CLIENT_ID`];
	const secret = process.env[`TOPSMS_${label}_SECRET`];
	return clientId && secret ? { region: 'custom', customUrl: base, clientId, secret } : null;
};
const testKey = key('TEST');
const skip = !base || !testKey ? 'set TOPSMS_BASE_URL, TOPSMS_TEST_CLIENT_ID and TOPSMS_TEST_SECRET' : false;
const phone = '+420601000123';

test('credential test endpoint and Get Credit', { skip }, async () => {
	const [out] = await runNode({ parameters: { resource: 'account', operation: 'getCredit' }, credentials: testKey });
	assert.equal(out.ok, true);
	assert.equal(typeof out.credit, 'number');
	assert.ok(['EUR', 'CZK'].includes(out.currency));
});

test('Send (test key) then Get Status reaches a final state', { skip }, async () => {
	const [sent] = await runNode({ parameters: { resource: 'message', operation: 'send', to: phone, text: 'n8n e2e test' }, credentials: testKey });
	assert.equal(sent.ok, true);
	assert.equal(sent.test, true);
	assert.equal(sent.status, 'sent');
	let status;
	for (let i = 0; i < 10; i++) {
		await new Promise((r) => setTimeout(r, 1000));
		[status] = await runNode({ parameters: { resource: 'message', operation: 'getStatus', messageId: sent.id }, credentials: testKey });
		if (status.status !== 'sent') break;
	}
	assert.equal(status.id, sent.id);
	assert.equal(status.status, 'delivered');
});

test('Send with Send At and Idempotency Key (test key)', { skip }, async () => {
	const at = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 19); // local wall-clock time, no zone
	const params = { resource: 'message', operation: 'send', to: phone, text: 'scheduled', additionalFields: { sendAt: at, idempotencyKey: 'n8n-e2e-' + Date.now() } };
	const [first] = await runNode({ parameters: params, credentials: testKey, timezone: 'Europe/Prague' });
	const [second] = await runNode({ parameters: params, credentials: testKey, timezone: 'Europe/Prague' });
	assert.equal(first.scheduled, true);
	assert.equal(second.id, first.id, 'idempotent replay returns the same message');
});

test('Send Bulk (test key)', { skip }, async () => {
	const [out] = await runNode({ parameters: { resource: 'message', operation: 'sendBulk', recipients: '+420601000124, +420601000125, not-a-number', text: 'bulk' }, credentials: testKey });
	assert.equal(out.total, 3);
	assert.equal(out.accepted, 2);
	assert.equal(out.rejected, 1);
});

test('Verification: Send Code then Check Code (wrong, then right)', { skip }, async () => {
	const [sent] = await runNode({ parameters: { resource: 'verification', operation: 'send', to: '+420601000126', additionalFields: { brand: 'n8n', locale: 'en', length: 6 } }, credentials: testKey });
	assert.equal(sent.status, 'pending');
	assert.match(sent.testCode, /^\d{6}$/);
	const wrong = sent.testCode === '000000' ? '111111' : '000000';
	const [bad] = await runNode({ parameters: { resource: 'verification', operation: 'check', verificationId: sent.id, code: wrong }, credentials: testKey });
	assert.equal(bad.valid, false);
	assert.equal(bad.attemptsLeft, 4);
	const [good] = await runNode({ parameters: { resource: 'verification', operation: 'check', lookupBy: 'phone', phoneNumber: '+420601000126', code: sent.testCode }, credentials: testKey });
	assert.equal(good.valid, true);
	assert.equal(good.status, 'approved');
});

test('Errors: unknown job (404), bad secret (401), invalid number (400)', { skip }, async () => {
	await assert.rejects(runNode({ parameters: { resource: 'job', operation: 'get', jobId: 'does-not-exist' }, credentials: testKey }), /Not found: Job not found/);
	await assert.rejects(runNode({ parameters: { resource: 'account', operation: 'getCredit' }, credentials: { ...testKey, secret: 'wrong' } }), /Authentication failed/);
	await assert.rejects(runNode({ parameters: { resource: 'message', operation: 'send', to: '123', text: 'x' }, credentials: testKey }), /Invalid request: Invalid phone number/);
});

test('Errors: live key without credit → 402', { skip: skip || (!key('LIVE') && 'no TOPSMS_LIVE_* key') }, async () => {
	await assert.rejects(
		runNode({ parameters: { resource: 'message', operation: 'send', to: phone, text: 'x' }, credentials: key('LIVE') }),
		(err) => /Insufficient credit: top up/.test(err.message) && err.httpCode === '402',
	);
});

test('Errors: read-only key cannot send → 403 scope', { skip: skip || (!key('READONLY') && 'no TOPSMS_READONLY_* key') }, async () => {
	await assert.rejects(
		runNode({ parameters: { resource: 'message', operation: 'send', to: phone, text: 'x' }, credentials: key('READONLY') }),
		/missing the required permission \(scope\)/,
	);
});
