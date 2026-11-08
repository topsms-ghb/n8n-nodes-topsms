'use strict';
// Runs the built TopSMS node through n8n's own declarative engine (n8n-core RoutingNode),
// so expressions, routing, preSend/postReceive and the credential's authenticate block are
// exercised exactly as in n8n. n8n-core is a test-only dependency (see README → Development).
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
// keep n8n-core's generated instance config out of the user's ~/.n8n
if (!process.env.N8N_USER_FOLDER) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n8n-topsms-test-'));
	process.env.N8N_USER_FOLDER = dir;
	process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
}
const { Workflow } = require('n8n-workflow');
const { RoutingNode } = require('n8n-core');
const { ExecuteContext } = require('n8n-core/dist/execution-engine/node-execution-context');

const dist = path.join(__dirname, '..', 'dist');
const { TopSms } = require(path.join(dist, 'nodes/TopSms/TopSms.node.js'));
const { TopSmsApi } = require(path.join(dist, 'credentials/TopSmsApi.credentials.js'));

process.env.NO_PROXY = [process.env.NO_PROXY, '127.0.0.1', 'localhost'].filter(Boolean).join(',');
process.env.no_proxy = process.env.NO_PROXY;

/** Applies the credential's generic `authenticate` block ({{$credentials.x}} templates). */
function applyAuthenticate(credentials, requestOptions) {
	const cred = new TopSmsApi();
	const headers = cred.authenticate.properties.headers;
	requestOptions.headers = requestOptions.headers || {};
	for (const [name, template] of Object.entries(headers)) {
		requestOptions.headers[name] = template
			.replace(/^=/, '')
			.replace(/\{\{\s*\$credentials\.(\w+)\s*\}\}/g, (_, k) => String(credentials[k] ?? ''));
	}
	return requestOptions;
}

function makeAdditionalData(credentials) {
	const credentialsHelper = {
		getDecrypted: async () => credentials,
		authenticate: async (creds, _type, requestOptions) => applyAuthenticate(creds, requestOptions),
		preAuthentication: async () => undefined,
		getParentTypes: () => [],
		isCredentialUsableByNode: () => true,
		getCredentialsProperties: () => new TopSmsApi().properties,
		updateCredentials: async () => undefined,
		updateCredentialsOauthTokenData: async () => undefined,
	};
	return {
		credentialsHelper,
		executionId: 'test',
		webhookBaseUrl: 'http://localhost/webhook',
		webhookTestBaseUrl: 'http://localhost/webhook-test',
		webhookWaitingBaseUrl: 'http://localhost/webhook-waiting',
		formWaitingBaseUrl: 'http://localhost/form-waiting',
		restApiUrl: 'http://localhost/rest',
		instanceBaseUrl: 'http://localhost/',
		variables: {},
		currentNodeParameters: undefined,
		hooks: undefined,
		executeWorkflow: async () => {
			throw new Error('not supported');
		},
		logAiEvent: () => undefined,
		sendDataToUI: () => undefined,
		setExecutionStatus: () => undefined,
	};
}

async function runNode({ parameters, credentials, items = [{ json: {} }], timezone = 'Europe/Prague' }) {
	const nodeType = new TopSms();
	const nodeTypes = {
		getByName: () => nodeType,
		getByNameAndVersion: () => nodeType,
		getKnownTypes: () => ({}),
	};
	const node = {
		id: 'topsms-node',
		name: 'TopSMS',
		type: 'n8n-nodes-topsms.topSms',
		typeVersion: 1,
		position: [0, 0],
		parameters,
		credentials: { topSmsApi: { id: '1', name: 'TopSMS account' } },
	};
	const workflow = new Workflow({
		id: 'wf',
		nodes: [node],
		connections: {},
		active: false,
		nodeTypes,
		settings: { timezone },
	});
	const wfNode = workflow.getNode('TopSMS');
	const additionalData = makeAdditionalData(credentials);
	const runExecutionData = { resultData: { runData: {} }, executionData: { contextData: {}, nodeExecutionStack: [], waitingExecution: {}, waitingExecutionSource: {} } };
	const inputData = { main: [items] };
	const executeData = { node: wfNode, data: inputData, source: { main: [null] } };
	const context = new ExecuteContext(workflow, wfNode, additionalData, 'manual', runExecutionData, 0, items, inputData, executeData, []);
	const routingNode = new RoutingNode(context, nodeType);
	const result = await routingNode.runNode();
	return result[0].map((i) => i.json);
}

/** Local HTTP server that records requests and answers with canned responses. */
async function startMockServer(responder) {
	const requests = [];
	const server = http.createServer((req, res) => {
		let raw = '';
		req.on('data', (c) => (raw += c));
		req.on('end', () => {
			const record = { method: req.method, url: req.url, headers: req.headers, raw, body: raw ? JSON.parse(raw) : undefined };
			requests.push(record);
			const { status = 200, body = {} } = responder(record) || {};
			res.writeHead(status, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(body));
		});
	});
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const { port } = server.address();
	return {
		requests,
		url: `http://127.0.0.1:${port}`,
		close: () => new Promise((r) => server.close(r)),
	};
}

module.exports = { runNode, startMockServer, dist };
