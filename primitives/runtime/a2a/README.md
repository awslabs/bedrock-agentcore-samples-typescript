# Serving an Agent over A2A

Deploy a [Vercel AI SDK](https://ai-sdk.dev) agent with a calculator tool to Amazon Bedrock AgentCore Runtime,
served over the [Agent2Agent (A2A) protocol](https://a2a-protocol.org).

→ See the [parent README](../README.md) for how AgentCore Runtime works.

## Prerequisites

- Node.js 22+
- AWS credentials with access to Amazon Bedrock and AgentCore
- The [AgentCore CLI](https://github.com/aws/agentcore-cli):

```bash
npm install -g @aws/agentcore
```

## Project Structure

```
a2a/
├── app/agent/          # The agent: main.ts, package.json
└── agentcore/
    ├── agentcore.json  # Runtime configuration read by the AgentCore CLI (protocol: A2A)
    └── cdk/            # CDK app the CLI deploys
```

## The Agent

The agent is the same calculator agent as the HTTP [Vercel AI hosting sample](../hosting-agent/vercel-ai/), but it is served with
`serveA2A` and advertises an A2A agent card built by `buildAgentCard`:

```typescript
const executor: AgentExecutor = {
  execute: async ({ userMessage, contextId }, eventBus) => {
    const prompt = userMessage.parts.map((part) => (part.content?.$case === 'text' ? part.content.value : '')).join('')
    const { text } = await agent.generate({ prompt })

    eventBus.publish(
      AgentEvent.message(
        Message.fromJSON({ messageId: randomUUID(), contextId, role: 'ROLE_AGENT', parts: [{ text }] })
      )
    )
    eventBus.finished()
  },
  cancelTask: async () => {},
}

await serveA2A({
  executor,
  agentCard: buildAgentCard({
    name: 'Calculator agent',
    description: 'A Vercel AI SDK agent with a calculator tool, served over the A2A protocol on AgentCore Runtime.',
    skills: [
      {
        id: 'calculator',
        name: 'Calculator',
        description: 'Answers questions that need basic arithmetic, using a calculator tool when needed.',
        tags: ['calculator', 'math'],
        examples: ['What is 25 * 4?'],
      },
    ],
  }),
  host: '0.0.0.0',
})
```

`serveA2A` implements the AgentCore A2A contract: JSON-RPC 2.0 at `POST /`, the agent card at
`GET /.well-known/agent-card.json`, and `GET /ping`. It listens on port 9000 by default. When
`AGENTCORE_RUNTIME_URL` is set (on a deployed runtime), `buildAgentCard` rewrites the card's JSON-RPC URL so
clients are not sent a localhost address.

A2A lets an agent reply with a single message instead of a task, so the executor publishes that message and
finishes. The sample keeps the Vercel AI SDK and `express`.

`bedrock-agentcore`'s `serveA2A` path depends on `@a2a-js/sdk` 1.x. The TypeScript Strands Agents SDK's own A2A
module (`@strands-agents/sdk/a2a`) still requires `@a2a-js/sdk` 0.3.x, so the two cannot share one
`package.json` — `npm install` fails with `ERESOLVE`. This sample uses Vercel AI SDK and `serveA2A`; do not add
`@strands-agents/sdk` here. Keep a Strands A2A server in a separate package if you need both.

→ [Full source](./app/agent/main.ts)

## Run Locally

```bash
agentcore dev
```

The first run installs the agent's dependencies. In a second terminal, fetch the agent card or send a
`message/send` request. The runtime passes A2A requests through unchanged, so `agentcore invoke` needs a
JSON-RPC `message/send` body:

```bash
curl http://127.0.0.1:9000/.well-known/agent-card.json

agentcore invoke --runtime agent --local --payload '{
  "jsonrpc": "2.0", "id": 1, "method": "message/send",
  "params": { "message": { "role": "user", "messageId": "1", "parts": [{ "kind": "text", "text": "What is 25 * 4?" }] } }
}'
```

A local card looks like this (trimmed). Once deployed, `buildAgentCard` rewrites the JSON-RPC URLs to the runtime
URL:

```json
{
  "name": "Calculator agent",
  "description": "A Vercel AI SDK agent with a calculator tool, served over the A2A protocol on AgentCore Runtime.",
  "version": "1.0.0",
  "skills": [
    {
      "id": "calculator",
      "name": "Calculator",
      "description": "Answers questions that need basic arithmetic, using a calculator tool when needed.",
      "examples": ["What is 25 * 4?"]
    }
  ],
  "supportedInterfaces": [
    { "url": "http://localhost:9000/", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" },
    { "url": "http://localhost:9000/", "protocolBinding": "JSONRPC", "protocolVersion": "0.3" }
  ]
}
```

## Deploy

```bash
npm install --prefix app/agent
npm install --prefix agentcore/cdk
agentcore deploy
```

`agentcore deploy` bundles `app/agent/main.ts`, uploads it, and creates the runtime with protocol A2A and permission to
call Bedrock models. Callers also need `bedrock-agentcore:GetAgentCard` to fetch the card through the runtime endpoint,
in addition to `bedrock-agentcore:InvokeAgentRuntime`.

After deploy, invoke with the same `message/send` body:

```bash
agentcore invoke --runtime agent --payload '{
  "jsonrpc": "2.0", "id": 1, "method": "message/send",
  "params": { "message": { "role": "user", "messageId": "1", "parts": [{ "kind": "text", "text": "What is 25 * 4?" }] } }
}'
```

## Clean Up

```bash
agentcore remove all --yes
agentcore deploy --yes
```

This deletes the deployed stack. Run `git checkout -- agentcore` to restore the configuration and deploy again.
