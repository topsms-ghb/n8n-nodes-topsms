import type { INodeProperties } from 'n8n-workflow';
import { handleApiError, prepareVerificationLookup } from '../GenericFunctions';

const showFor = (operation: string[]) => ({ show: { resource: ['verification'], operation } });

export const verificationOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['verification'] } },
		options: [
			{
				name: 'Check Code',
				value: 'check',
				description: 'Check a code entered by the user (max 5 attempts per code)',
				action: 'Check a verification code',
				routing: {
					request: { method: 'POST', url: '/api/verify/check' },
					send: { preSend: [prepareVerificationLookup] },
					output: { postReceive: [handleApiError] },
				},
			},
			{
				name: 'Send Code',
				value: 'send',
				description: 'Generate a one-time code and send it by SMS',
				action: 'Send a verification code',
				routing: {
					request: { method: 'POST', url: '/api/verify/send' },
					output: { postReceive: [handleApiError] },
				},
			},
		],
		default: 'send',
	},
];

export const verificationFields: INodeProperties[] = [
	// ----- verification:send -----
	{
		displayName: 'To',
		name: 'to',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+420601234567',
		description: 'Phone number in international format',
		displayOptions: showFor(['send']),
		routing: { send: { type: 'body', property: 'to' } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: showFor(['send']),
		options: [
			{
				displayName: 'Brand',
				name: 'brand',
				type: 'string',
				default: '',
				placeholder: 'MyCompany',
				description: 'Name shown at the start of the message (max 20 characters)',
				routing: { send: { type: 'body', property: 'brand' } },
			},
			{
				displayName: 'Code Length',
				name: 'length',
				type: 'number',
				default: 6,
				typeOptions: { minValue: 4, maxValue: 8 },
				description: 'Number of digits of the code',
				routing: { send: { type: 'body', property: 'length' } },
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description:
					'Unique key (1–255 printable ASCII characters, no spaces). Repeating a request with the same key within 24 hours does not send another code.',
				routing: { request: { headers: { 'Idempotency-Key': '={{$value}}' } } },
			},
			{
				displayName: 'Language',
				name: 'locale',
				type: 'options',
				options: [
					{ name: 'Czech', value: 'cs' },
					{ name: 'English', value: 'en' },
					{ name: 'German', value: 'de' },
				],
				default: 'en',
				description: 'Language of the SMS text',
				routing: { send: { type: 'body', property: 'locale' } },
			},
			{
				displayName: 'Sender ID',
				name: 'from',
				type: 'string',
				default: '',
				description: 'Approved Sender ID (max 11 characters). Defaults to TopSMS.',
				routing: { send: { type: 'body', property: 'from' } },
			},
			{
				displayName: 'Validity (Seconds)',
				name: 'ttl',
				type: 'number',
				default: 300,
				typeOptions: { minValue: 60, maxValue: 1800 },
				description: 'How long the code is valid, 60–1800 seconds',
				routing: { send: { type: 'body', property: 'ttl' } },
			},
		],
	},
	// ----- verification:check -----
	{
		displayName: 'Look Up By',
		name: 'lookupBy',
		type: 'options',
		options: [
			{
				name: 'Verification ID',
				value: 'id',
				description: 'The ID returned by Send Code',
			},
			{
				name: 'Phone Number',
				value: 'phone',
				description: 'The latest code sent to this number',
			},
		],
		default: 'id',
		displayOptions: showFor(['check']),
	},
	{
		displayName: 'Verification ID',
		name: 'verificationId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['verification'], operation: ['check'], lookupBy: ['id'] } },
	},
	{
		displayName: 'Phone Number',
		name: 'phoneNumber',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+420601234567',
		displayOptions: {
			show: { resource: ['verification'], operation: ['check'], lookupBy: ['phone'] },
		},
	},
	{
		displayName: 'Code',
		name: 'code',
		type: 'string',
		required: true,
		default: '',
		placeholder: '482913',
		description: 'The code entered by the user (4–8 digits)',
		displayOptions: showFor(['check']),
		routing: { send: { type: 'body', property: 'code' } },
	},
];
