import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class TopSmsApi implements ICredentialType {
	name = 'topSmsApi';

	displayName = 'TopSMS API';

	icon: Icon = {
		light: 'file:../nodes/TopSms/topsms.svg',
		dark: 'file:../nodes/TopSms/topsms.dark.svg',
	};

	documentationUrl = 'https://topsms.eu/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'Region',
			name: 'region',
			type: 'options',
			options: [
				{
					name: 'TopSMS.eu (EUR Account)',
					value: 'https://topsms.eu',
				},
				{
					name: 'TopSMS.cz (CZK Account)',
					value: 'https://www.topsms.cz',
				},
				{
					name: 'Custom URL',
					value: 'custom',
				},
			],
			default: 'https://topsms.eu',
			description:
				'Where your TopSMS account was created. Both regions use the same API; amounts are returned in the account currency.',
		},
		{
			displayName: 'Base URL',
			name: 'customUrl',
			type: 'string',
			default: '',
			placeholder: 'https://topsms.eu',
			description: 'Base URL of the TopSMS API, without a trailing slash (for testing environments)',
			displayOptions: {
				show: {
					region: ['custom'],
				},
			},
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'string',
			default: '',
			required: true,
			description: 'Client ID of an API key (TopSMS dashboard → API)',
		},
		{
			displayName: 'Secret',
			name: 'secret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Secret of the API key. It is shown only once when the key is created. Test keys send nothing and charge nothing.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.clientId}}:{{$credentials.secret}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL:
				'={{$credentials.region === "custom" ? String($credentials.customUrl).replace(/\\/+$/, "") : $credentials.region}}',
			url: '/api/credit',
			method: 'GET',
		},
	};
}
