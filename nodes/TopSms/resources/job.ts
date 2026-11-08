import type { INodeProperties } from 'n8n-workflow';
import { handleApiError } from '../GenericFunctions';

export const jobOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['job'] } },
		options: [
			{
				name: 'Cancel',
				value: 'cancel',
				description:
					'Cancel a scheduled send or a queued batch that has not started; the price is refunded to credit',
				action: 'Cancel a scheduled job',
				routing: {
					request: {
						method: 'DELETE',
						url: '=/api/sms/jobs/{{encodeURIComponent($parameter.jobId)}}',
					},
					output: { postReceive: [handleApiError] },
				},
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get the progress of a scheduled send or queued bulk batch',
				action: 'Get a scheduled job',
				routing: {
					request: {
						method: 'GET',
						url: '=/api/sms/jobs/{{encodeURIComponent($parameter.jobId)}}',
					},
					output: { postReceive: [handleApiError] },
				},
			},
		],
		default: 'get',
	},
];

export const jobFields: INodeProperties[] = [
	{
		displayName: 'Job ID',
		name: 'jobId',
		type: 'string',
		required: true,
		default: '',
		description: 'The job ID returned by a scheduled Send or a queued Send Bulk',
		displayOptions: { show: { resource: ['job'] } },
	},
	{
		displayName: 'Include Messages',
		name: 'includeResults',
		type: 'boolean',
		default: true,
		description: 'Whether to include the per-message results (otherwise counters only)',
		displayOptions: { show: { resource: ['job'], operation: ['get'] } },
		routing: {
			send: { type: 'query', property: 'results', value: '={{$value ? "1" : "0"}}' },
		},
	},
];
