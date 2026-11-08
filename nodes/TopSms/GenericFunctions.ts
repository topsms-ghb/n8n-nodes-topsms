import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

const TZ_SUFFIX = /(Z|[+-]\d{2}:?\d{2})$/i;

/** Offset (in minutes) of an IANA time zone from UTC at the given instant. */
export function timeZoneOffsetMinutes(timestamp: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	}).formatToParts(new Date(timestamp));
	const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
	const asUtc = Date.UTC(
		get('year'),
		get('month') - 1,
		get('day'),
		get('hour'),
		get('minute'),
		get('second'),
	);
	return Math.round((asUtc - Math.floor(timestamp / 1000) * 1000) / 60000);
}

/**
 * The TopSMS API requires `send_at` with an explicit time zone. n8n's date picker returns a
 * local date-time without one, so it is interpreted in the workflow's time zone.
 * Values that already carry a zone (`Z`, `+02:00`) and Unix timestamps are passed through.
 */
export function toZonedIso(value: unknown, timeZone: string): string | number | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'number') return value;
	if (typeof value === 'object' && typeof (value as { toISO?: unknown }).toISO === 'function') {
		return (value as { toISO: () => string }).toISO();
	}
	if (value instanceof Date) return value.toISOString();
	const text = String(value).trim();
	if (/^\d{9,13}$/.test(text)) return Number(text);
	if (TZ_SUFFIX.test(text)) return text;
	const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/.exec(text);
	if (!m) return text;
	const [y, mo, d, h = '00', mi = '00', s = '00'] = m.slice(1);
	const wallClock = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
	let offset = timeZoneOffsetMinutes(wallClock, timeZone);
	const adjusted = timeZoneOffsetMinutes(wallClock - offset * 60000, timeZone);
	if (adjusted !== offset) offset = adjusted;
	const sign = offset < 0 ? '-' : '+';
	const abs = Math.abs(offset);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${y}-${mo}-${d}T${h}:${mi}:${s}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Splits a list of phone numbers separated by commas, semicolons, spaces or new lines. */
export function splitRecipients(value: unknown): string[] {
	const list = Array.isArray(value) ? value.map(String) : String(value ?? '').split(/[\s,;]+/);
	return list.map((v) => v.trim()).filter((v) => v.length > 0);
}

function body(requestOptions: IHttpRequestOptions): IDataObject {
	if (!requestOptions.body || typeof requestOptions.body !== 'object') requestOptions.body = {};
	return requestOptions.body as IDataObject;
}

/** preSend: converts Additional Fields → Send At to an ISO 8601 string with a time zone. */
export async function prepareSendAt(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const additional = this.getNodeParameter('additionalFields', {}) as IDataObject;
	const sendAt = toZonedIso(additional.sendAt, this.getTimezone());
	if (sendAt !== undefined) body(requestOptions).send_at = sendAt;
	return requestOptions;
}

/** preSend: Send Bulk recipients as an array. */
export async function prepareRecipients(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const recipients = splitRecipients(this.getNodeParameter('recipients', ''));
	if (recipients.length === 0) {
		throw new NodeOperationError(this.getNode(), 'Add at least one recipient phone number');
	}
	if (recipients.length > 500) {
		throw new NodeOperationError(
			this.getNode(),
			`Too many recipients (${recipients.length}). TopSMS accepts at most 500 per request; split the list into batches.`,
		);
	}
	body(requestOptions).to = recipients;
	return requestOptions;
}

/** preSend: Check Code looks the verification up either by its ID or by the phone number. */
export async function prepareVerificationLookup(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const lookupBy = this.getNodeParameter('lookupBy', 'id') as string;
	const b = body(requestOptions);
	if (lookupBy === 'phone') {
		b.to = String(this.getNodeParameter('phoneNumber', '')).trim();
	} else {
		b.id = String(this.getNodeParameter('verificationId', '')).trim();
	}
	return requestOptions;
}

/** Human-readable message for a TopSMS API error (status code + machine-readable `code`). */
export function describeApiError(
	statusCode: number,
	apiBody: IDataObject,
): { message: string; description: string } {
	const code = typeof apiBody.code === 'string' ? apiBody.code : '';
	const apiMessage =
		typeof apiBody.error === 'string'
			? apiBody.error
			: typeof apiBody.message === 'string'
				? apiBody.message
				: '';
	let message: string;

	switch (code) {
		case 'insufficient_credit':
			message = 'Insufficient credit: top up your TopSMS account and try again';
			break;
		case 'sender_not_allowed':
			message =
				'Sender ID is not allowed for this account: request it in the TopSMS dashboard (Sender ID) or leave "Sender ID" empty';
			break;
		case 'sender_protected':
			message =
				'Sender ID resembles a protected brand and needs a manual review: request it in the TopSMS dashboard';
			break;
		case 'sender_needs_topup':
			message =
				'A custom Sender ID becomes available after your first paid top-up; until then leave "Sender ID" empty';
			break;
		case 'urls_need_topup':
			message = 'Messages containing links can be sent after your first paid top-up';
			break;
		case 'invalid_send_at':
			message = 'Invalid "Send At": use a future date at most 30 days ahead';
			break;
		case 'invalid_idempotency_key':
			message = 'Invalid idempotency key: use 1–255 printable ASCII characters without spaces';
			break;
		case 'idempotency_mismatch':
			message = 'This idempotency key was already used with a different request';
			break;
		case 'idempotency_in_progress':
			message = 'A request with this idempotency key is still being processed';
			break;
		case 'not_cancellable':
			message = 'The job can no longer be cancelled (it has already started or finished)';
			break;
		case 'campaign_job':
			message = 'Campaign jobs can only be cancelled in the TopSMS dashboard (Campaigns)';
			break;
		case 'record_failed':
			message =
				'The SMS was sent but could not be recorded; credit was refunded. Do not resend it, contact TopSMS support';
			break;
		case 'cooldown':
		case 'rate_limited':
			message = 'Too many verification codes for this number, wait before sending another';
			break;
		case 'invalid_number':
			message = 'Invalid phone number: use the international format, e.g. +420601234567';
			break;
		case 'invalid_code_format':
			message = 'The code must be 4–8 digits';
			break;
		case 'not_found':
			message = 'Verification not found';
			break;
		case 'send_failed':
			message = 'The SMS could not be sent by the carrier gateway, try again later';
			break;
		default:
			switch (statusCode) {
				case 400:
					message = apiMessage ? `Invalid request: ${apiMessage}` : 'Invalid request';
					break;
				case 401:
					message =
						'Authentication failed: check the Client ID and Secret in the TopSMS credentials and that the key is not revoked';
					break;
				case 402:
					message = 'Insufficient credit: top up your TopSMS account and try again';
					break;
				case 403:
					message = /scope/i.test(apiMessage)
						? 'The API key is missing the required permission (scope); enable it for the key in the TopSMS dashboard'
						: /whitelist/i.test(apiMessage)
							? "n8n's IP address is not in the API key's IP whitelist"
							: apiMessage
								? `Forbidden: ${apiMessage}`
								: 'Forbidden';
					break;
				case 404:
					message = apiMessage ? `Not found: ${apiMessage}` : 'Not found';
					break;
				case 429:
					message = 'TopSMS rate limit reached, try again in a minute';
					break;
				case 502:
					message = 'The SMS could not be sent by the carrier gateway, try again later';
					break;
				default:
					message = apiMessage
						? `TopSMS API error (${statusCode}): ${apiMessage}`
						: `TopSMS API error (${statusCode})`;
			}
	}
	return { message, description: apiMessage };
}

/** postReceive: turns HTTP error responses into readable n8n errors. */
export async function handleApiError(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	if (response.statusCode < 400) return items;
	let apiBody: IDataObject = {};
	if (response.body && typeof response.body === 'object' && !Buffer.isBuffer(response.body)) {
		apiBody = response.body as IDataObject;
	} else if (typeof response.body === 'string') {
		try {
			apiBody = JSON.parse(response.body) as IDataObject;
		} catch {
			apiBody = { error: response.body.slice(0, 300) };
		}
	}
	const { message, description } = describeApiError(response.statusCode, apiBody);
	throw new NodeApiError(this.getNode(), apiBody as JsonObject, {
		message,
		description,
		httpCode: String(response.statusCode),
	});
}
