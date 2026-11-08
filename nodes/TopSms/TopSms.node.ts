import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { accountOperations } from './resources/account';
import { jobFields, jobOperations } from './resources/job';
import { messageFields, messageOperations } from './resources/message';
import { verificationFields, verificationOperations } from './resources/verification';

export class TopSms implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'TopSMS',
		name: 'topSms',
		icon: { light: 'file:topsms.svg', dark: 'file:topsms.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send SMS and verification codes with the TopSMS gateway',
		defaults: {
			name: 'TopSMS',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'topSmsApi',
				required: true,
			},
		],
		requestDefaults: {
			baseURL:
				'={{$credentials.region === "custom" ? String($credentials.customUrl).replace(/\\/+$/, "") : $credentials.region}}',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
			// Error responses are turned into readable messages by handleApiError (GenericFunctions.ts)
			ignoreHttpStatusErrors: true,
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Message', value: 'message' },
					{ name: 'Scheduled Job', value: 'job' },
					{ name: 'Verification', value: 'verification' },
				],
				default: 'message',
			},
			...accountOperations,
			...messageOperations,
			...messageFields,
			...jobOperations,
			...jobFields,
			...verificationOperations,
			...verificationFields,
		],
	};
}
