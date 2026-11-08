import type { INodeProperties } from 'n8n-workflow';
import { handleApiError, prepareRecipients, prepareSendAt } from '../GenericFunctions';

const showFor = (operation: string[]) => ({ show: { resource: ['message'], operation } });

const senderIdField: INodeProperties = {
	displayName: 'Sender ID',
	name: 'from',
	type: 'string',
	default: '',
	placeholder: 'MyCompany',
	description:
		"Approved Sender ID (max 11 characters). If empty, the account's default sender is used, otherwise TopSMS.",
	routing: { send: { type: 'body', property: 'from' } },
};

const sendAtField: INodeProperties = {
	displayName: 'Send At',
	name: 'sendAt',
	type: 'dateTime',
	default: '',
	description:
		"Schedule the message (max 30 days ahead). Interpreted in the workflow's time zone unless the value contains one. Credit is charged now; cancel with Scheduled Job → Cancel.",
};

const idempotencyKeyField: INodeProperties = {
	displayName: 'Idempotency Key',
	name: 'idempotencyKey',
	type: 'string',
	default: '',
	description:
		'Unique key (1–255 printable ASCII characters, no spaces). Repeating a request with the same key within 24 hours does not send the SMS again.',
	routing: { request: { headers: { 'Idempotency-Key': '={{$value}}' } } },
};

export const messageOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		options: [
			{
				name: 'Get Status',
				value: 'getStatus',
				description: 'Get the delivery status of a message',
				action: 'Get the delivery status of a message',
				routing: {
					request: {
						method: 'GET',
						url: '=/api/sms/status/{{encodeURIComponent($parameter.messageId)}}',
					},
					output: { postReceive: [handleApiError] },
				},
			},
			{
				name: 'Send',
				value: 'send',
				description: 'Send an SMS, optionally scheduled',
				action: 'Send an SMS',
				routing: {
					request: { method: 'POST', url: '/api/sms/send' },
					send: { preSend: [prepareSendAt] },
					output: { postReceive: [handleApiError] },
				},
			},
			{
				name: 'Send Bulk',
				value: 'sendBulk',
				description: 'Send the same text to up to 500 recipients',
				action: 'Send an SMS to many recipients',
				routing: {
					request: { method: 'POST', url: '/api/sms/send-bulk' },
					send: { preSend: [prepareRecipients, prepareSendAt] },
					output: { postReceive: [handleApiError] },
				},
			},
		],
		default: 'send',
	},
];

export const messageFields: INodeProperties[] = [
	// ----- message:send -----
	{
		displayName: 'To',
		name: 'to',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+420601234567',
		description: 'Recipient phone number in international format',
		displayOptions: showFor(['send']),
		routing: { send: { type: 'body', property: 'to' } },
	},
	// ----- message:sendBulk -----
	{
		displayName: 'Recipients',
		name: 'recipients',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+420601234567, +421901234567',
		description:
			'Phone numbers in international format, separated by commas or new lines (max 500)',
		typeOptions: { rows: 3 },
		displayOptions: showFor(['sendBulk']),
	},
	// ----- message:send + sendBulk -----
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		required: true,
		default: '',
		description:
			'Message text, sent verbatim. 160 characters = 1 SMS (70 with diacritics or emoji); longer texts are split into segments.',
		typeOptions: { rows: 4 },
		displayOptions: showFor(['send', 'sendBulk']),
		routing: { send: { type: 'body', property: 'text' } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: showFor(['send']),
		options: [idempotencyKeyField, sendAtField, senderIdField],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: showFor(['sendBulk']),
		options: [
			{
				displayName: 'Always Queue',
				name: 'async',
				type: 'boolean',
				default: false,
				description:
					'Whether to process the batch in the background queue even below 50 recipients (returns a job ID)',
				routing: { send: { type: 'body', property: 'async' } },
			},
			idempotencyKeyField,
			sendAtField,
			senderIdField,
		],
	},
	// ----- message:getStatus -----
	{
		displayName: 'Message ID',
		name: 'messageId',
		type: 'string',
		required: true,
		default: '',
		description: 'The ID (or external ID) returned when the message was sent',
		displayOptions: showFor(['getStatus']),
	},
];
