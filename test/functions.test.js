'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fns = require(path.join(__dirname, '..', 'dist/nodes/TopSms/GenericFunctions.js'));

test('toZonedIso: adds the workflow time zone to a local date-time (summer and winter time)', () => {
	assert.equal(fns.toZonedIso('2026-07-01T09:00:00', 'Europe/Prague'), '2026-07-01T09:00:00+02:00');
	assert.equal(fns.toZonedIso('2026-12-01T09:00:00', 'Europe/Prague'), '2026-12-01T09:00:00+01:00');
	assert.equal(fns.toZonedIso('2026-12-01T09:00', 'America/New_York'), '2026-12-01T09:00:00-05:00');
	assert.equal(fns.toZonedIso('2026-12-01 09:30:15.000', 'UTC'), '2026-12-01T09:30:15+00:00');
	assert.equal(fns.toZonedIso('2026-12-01T09:00:00', 'Asia/Kolkata'), '2026-12-01T09:00:00+05:30');
});

test('toZonedIso: keeps values that already have a zone, timestamps and empty values', () => {
	assert.equal(fns.toZonedIso('2026-10-01T09:00:00+02:00', 'UTC'), '2026-10-01T09:00:00+02:00');
	assert.equal(fns.toZonedIso('2026-10-01T07:00:00.000Z', 'Europe/Prague'), '2026-10-01T07:00:00.000Z');
	assert.equal(fns.toZonedIso(1790000000, 'UTC'), 1790000000);
	assert.equal(fns.toZonedIso('1790000000', 'UTC'), 1790000000);
	assert.equal(fns.toZonedIso({ toISO: () => '2026-10-01T09:00:00.000+02:00' }, 'UTC'), '2026-10-01T09:00:00.000+02:00');
	assert.equal(fns.toZonedIso('', 'UTC'), undefined);
	assert.equal(fns.toZonedIso(undefined, 'UTC'), undefined);
});

test('splitRecipients: commas, semicolons, spaces and new lines', () => {
	assert.deepEqual(fns.splitRecipients('+420601234567, +421901234567;\n+436641234567  '), [
		'+420601234567',
		'+421901234567',
		'+436641234567',
	]);
	assert.deepEqual(fns.splitRecipients(['+420601234567', ' ']), ['+420601234567']);
	assert.deepEqual(fns.splitRecipients(''), []);
});

test('describeApiError: maps TopSMS codes and statuses to clear messages', () => {
	const e402 = fns.describeApiError(402, { error: 'Insufficient credit. Need €0.04, have €0.00.', code: 'insufficient_credit' });
	assert.match(e402.message, /Insufficient credit/);
	assert.equal(e402.description, 'Insufficient credit. Need €0.04, have €0.00.');
	assert.match(fns.describeApiError(403, { code: 'sender_not_allowed', error: 'x' }).message, /Sender ID is not allowed/);
	assert.match(fns.describeApiError(403, { code: 'sender_needs_topup' }).message, /first paid top-up/);
	assert.match(fns.describeApiError(403, { code: 'sender_protected' }).message, /protected brand/);
	assert.match(fns.describeApiError(403, { error: 'Missing scope: send' }).message, /scope/);
	assert.match(fns.describeApiError(403, { error: 'IP 1.2.3.4 not in whitelist' }).message, /IP whitelist/);
	assert.match(fns.describeApiError(401, { error: 'Invalid API key' }).message, /Client ID and Secret/);
	assert.match(fns.describeApiError(409, { code: 'not_cancellable', error: 'x' }).message, /no longer be cancelled/);
	assert.match(fns.describeApiError(500, { code: 'record_failed', error: 'x' }).message, /Do not resend/);
	assert.match(fns.describeApiError(429, { error: 'Rate limit exceeded (60/min)' }).message, /rate limit/);
	assert.equal(fns.describeApiError(418, { error: 'teapot' }).message, 'TopSMS API error (418): teapot');
});
