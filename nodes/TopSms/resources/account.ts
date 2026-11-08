import type { INodeProperties } from 'n8n-workflow';
import { handleApiError } from '../GenericFunctions';

export const accountOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get Credit',
				value: 'getCredit',
				description: 'Get the credit balance and price per SMS (in the account currency)',
				action: 'Get the credit balance',
				routing: {
					request: { method: 'GET', url: '/api/credit' },
					output: { postReceive: [handleApiError] },
				},
			},
		],
		default: 'getCredit',
	},
];
