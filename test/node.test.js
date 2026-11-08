'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runNode, startMockServer } = require('./harness');

const creds = (url) => ({ region: 'custom', customUrl: url + '/', clientId: 'client123', secret: 's3cret' });

async function withServer(responder, fn) {
	const server = await startMockServer(responder);
	try {
		await fn(server);
	} finally {
		await server.close();
	}
}

test('Account → Get Credit: GET /api/credit with Bearer clientId:secret', () =>
	withServer(
		() => ({ body: { ok: true, credit: 12.5, currency: 'EUR', smsPrice: 0.0392 } }),
		async (s) => {
			const out = await runNode({ parameters: { resource: 'account', operation: 'getCredit' }, credentials: creds(s.url) });
			assert.deepEqual(out, [{ ok: true, credit: 12.5, currency: 'EUR', smsPrice: 0.0392 }]);
			assert.equal(s.requests[0].method, 'GET');
			assert.equal(s.requests[0].url, '/api/credit');
			assert.equal(s.requests[0].headers.authorization, 'Bearer client123:s3cret');
		},
	));

test('Message → Send: body, optional fields, send_at in workflow time zone, Idempotency-Key header', () =>
	withServer(
		() => ({ status: 202, body: { ok: true, scheduled: true, id: 'm1', jobId: 'j1', status: 'scheduled' } }),
		async (s) => {
			const out = await runNode({
				parameters: {
					resource: 'message',
					operation: 'send',
					to: '+420601234567',
					text: 'Hello from n8n',
					additionalFields: { from: 'MyShop', sendAt: '2026-12-24T09:00:00', idempotencyKey: 'order-42' },
				},
				credentials: creds(s.url),
				timezone: 'Europe/Berlin',
			});
			assert.equal(out[0].jobId, 'j1');
			const r = s.requests[0];
			assert.equal(r.method, 'POST');
			assert.equal(r.url, '/api/sms/send');
			assert.equal(r.headers['idempotency-key'], 'order-42');
			assert.match(r.headers['content-type'], /application\/json/);
			assert.deepEqual(r.body, { to: '+420601234567', text: 'Hello from n8n', from: 'MyShop', send_at: '2026-12-24T09:00:00+01:00' });
		},
	));

test('Message → Send: minimal request has only to and text', () =>
	withServer(
		() => ({ body: { ok: true, id: 'm1', status: 'sent', test: true } }),
		async (s) => {
			await runNode({ parameters: { resource: 'message', operation: 'send', to: '+420601234567', text: 'Hi' }, credentials: creds(s.url) });
			assert.deepEqual(s.requests[0].body, { to: '+420601234567', text: 'Hi' });
			assert.equal(s.requests[0].headers['idempotency-key'], undefined);
		},
	));

test('Message → Send: one request per input item, using expressions', () =>
	withServer(
		(r) => ({ body: { ok: true, to: r.body.to } }),
		async (s) => {
			const out = await runNode({
				parameters: { resource: 'message', operation: 'send', to: '={{$json.phone}}', text: '=Hi {{$json.name}}' },
				credentials: creds(s.url),
				items: [{ json: { phone: '+420601111111', name: 'Anna' } }, { json: { phone: '+420602222222', name: 'Ben' } }],
			});
			assert.equal(out.length, 2);
			assert.deepEqual(s.requests.map((r) => r.body), [
				{ to: '+420601111111', text: 'Hi Anna' },
				{ to: '+420602222222', text: 'Hi Ben' },
			]);
		},
	));

test('Message → Send: 402 insufficient credit becomes a readable error', () =>
	withServer(
		() => ({ status: 402, body: { error: 'Insufficient credit. Need €0.04, have €0.00.', code: 'insufficient_credit' } }),
		async (s) => {
			await assert.rejects(
				runNode({ parameters: { resource: 'message', operation: 'send', to: '+420601234567', text: 'Hi' }, credentials: creds(s.url) }),
				(err) => {
					assert.match(err.message, /Insufficient credit: top up your TopSMS account/);
					assert.equal(err.description, 'Insufficient credit. Need €0.04, have €0.00.');
					assert.equal(err.httpCode, '402');
					return true;
				},
			);
		},
	));

test('Message → Send: 403 sender rule becomes a readable error', () =>
	withServer(
		() => ({ status: 403, body: { error: "Sender ID 'ACME' is not allowed for this account.", code: 'sender_not_allowed' } }),
		async (s) => {
			await assert.rejects(
				runNode({ parameters: { resource: 'message', operation: 'send', to: '+420601234567', text: 'Hi', additionalFields: { from: 'ACME' } }, credentials: creds(s.url) }),
				/Sender ID is not allowed for this account/,
			);
		},
	));

test('Message → Send Bulk: recipients become an array, async flag', () =>
	withServer(
		() => ({ body: { ok: true, total: 2, accepted: 2, rejected: 0, results: [] } }),
		async (s) => {
			await runNode({
				parameters: { resource: 'message', operation: 'sendBulk', recipients: '+420601111111,\n+421902222222', text: 'Sale!', additionalFields: { async: true } },
				credentials: creds(s.url),
			});
			assert.equal(s.requests[0].url, '/api/sms/send-bulk');
			assert.deepEqual(s.requests[0].body, { to: ['+420601111111', '+421902222222'], text: 'Sale!', async: true });
		},
	));

test('Message → Get Status: GET /api/sms/status/{id} (URL-encoded)', () =>
	withServer(
		() => ({ body: { id: 'abc', status: 'delivered' } }),
		async (s) => {
			const out = await runNode({ parameters: { resource: 'message', operation: 'getStatus', messageId: 'test-ab/cd' }, credentials: creds(s.url) });
			assert.equal(out[0].status, 'delivered');
			assert.equal(s.requests[0].method, 'GET');
			assert.equal(s.requests[0].url, '/api/sms/status/test-ab%2Fcd');
		},
	));

test('Scheduled Job → Get and Cancel', () =>
	withServer(
		(r) => ({ body: r.method === 'DELETE' ? { ok: true, status: 'cancelled', refunded: 0.04 } : { id: 'j1', status: 'scheduled' } }),
		async (s) => {
			await runNode({ parameters: { resource: 'job', operation: 'get', jobId: 'j1', includeResults: false }, credentials: creds(s.url) });
			await runNode({ parameters: { resource: 'job', operation: 'get', jobId: 'j1' }, credentials: creds(s.url) });
			const out = await runNode({ parameters: { resource: 'job', operation: 'cancel', jobId: 'j1' }, credentials: creds(s.url) });
			assert.equal(out[0].status, 'cancelled');
			assert.deepEqual(s.requests.map((r) => `${r.method} ${r.url}`), [
				'GET /api/sms/jobs/j1?results=0',
				'GET /api/sms/jobs/j1?results=1',
				'DELETE /api/sms/jobs/j1',
			]);
		},
	));

test('Scheduled Job → Cancel: 409 not cancellable', () =>
	withServer(
		() => ({ status: 409, body: { error: 'Job can no longer be cancelled (status: done).', code: 'not_cancellable' } }),
		async (s) => {
			await assert.rejects(
				runNode({ parameters: { resource: 'job', operation: 'cancel', jobId: 'j1' }, credentials: creds(s.url) }),
				/no longer be cancelled/,
			);
		},
	));

test('Verification → Send Code and Check Code (by ID and by phone)', () =>
	withServer(
		(r) => ({ body: r.url === '/api/verify/send' ? { ok: true, id: 'v1', status: 'pending' } : { valid: true, status: 'approved', id: 'v1' } }),
		async (s) => {
			await runNode({
				parameters: { resource: 'verification', operation: 'send', to: '+4915112345678', additionalFields: { brand: 'Shop', length: 6, ttl: 600, locale: 'de', idempotencyKey: 'signup-1' } },
				credentials: creds(s.url),
			});
			await runNode({ parameters: { resource: 'verification', operation: 'check', verificationId: 'v1', code: '123456' }, credentials: creds(s.url) });
			const out = await runNode({ parameters: { resource: 'verification', operation: 'check', lookupBy: 'phone', phoneNumber: '+4915112345678', code: '123456' }, credentials: creds(s.url) });
			assert.equal(out[0].valid, true);
			assert.deepEqual(s.requests[0].body, { to: '+4915112345678', brand: 'Shop', length: 6, ttl: 600, locale: 'de' });
			assert.equal(s.requests[0].headers['idempotency-key'], 'signup-1');
			assert.deepEqual(s.requests[1].body, { code: '123456', id: 'v1' });
			assert.deepEqual(s.requests[2].body, { code: '123456', to: '+4915112345678' });
		},
	));

test('Region option selects the production base URL', async () => {
	const { TopSms } = require('../dist/nodes/TopSms/TopSms.node.js');
	const { TopSmsApi } = require('../dist/credentials/TopSmsApi.credentials.js');
	const { Workflow } = require('n8n-workflow');
	const cred = new TopSmsApi();
	const region = cred.properties.find((p) => p.name === 'region');
	assert.equal(region.default, 'https://topsms.eu');
	assert.deepEqual(region.options.map((o) => o.value), ['https://topsms.eu', 'https://www.topsms.cz', 'custom']);
	assert.equal(cred.properties.find((p) => p.name === 'secret').typeOptions.password, true);
	assert.equal(cred.test.request.url, '/api/credit');
	assert.equal(cred.test.request.baseURL, new TopSms().description.requestDefaults.baseURL);
	// evaluate the baseURL expression the way n8n does
	const nodeType = new TopSms();
	const wf = new Workflow({ nodes: [{ id: '1', name: 'n', type: 't', typeVersion: 1, position: [0, 0], parameters: {} }], connections: {}, active: false, nodeTypes: { getByName: () => nodeType, getByNameAndVersion: () => nodeType, getKnownTypes: () => ({}) } });
	const evalBase = (c) => wf.expression.getSimpleParameterValue(wf.getNode('n'), cred.test.request.baseURL, 'manual', { $credentials: c });
	assert.equal(evalBase({ region: 'https://topsms.eu' }), 'https://topsms.eu');
	assert.equal(evalBase({ region: 'https://www.topsms.cz' }), 'https://www.topsms.cz');
	assert.equal(evalBase({ region: 'custom', customUrl: 'http://localhost:3000//' }), 'http://localhost:3000');
});
