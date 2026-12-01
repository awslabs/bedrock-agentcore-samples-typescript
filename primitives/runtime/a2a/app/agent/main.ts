import { randomUUID } from 'node:crypto'
import { Message } from '@a2a-js/sdk'
import type { AgentExecutor } from '@a2a-js/sdk/server'
import { AgentEvent } from '@a2a-js/sdk/server'
import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { ToolLoopAgent, tool } from 'ai'
import { buildAgentCard, serveA2A } from 'bedrock-agentcore/runtime/a2a'
import { z } from 'zod'

const bedrock = createAmazonBedrock({
  region: process.env['AWS_REGION'] ?? 'us-east-1',
  credentialProvider: fromNodeProviderChain(),
})

const calculator = tool({
  description: 'Performs basic arithmetic',
  inputSchema: z.object({
    operation: z.enum(['add', 'subtract', 'multiply', 'divide']),
    a: z.number(),
    b: z.number(),
  }),
  execute: async ({ operation, a, b }): Promise<number> => {
    switch (operation) {
      case 'add':
        return a + b
      case 'subtract':
        return a - b
      case 'multiply':
        return a * b
      case 'divide':
        return a / b
    }
  },
})

const agent = new ToolLoopAgent({
  model: bedrock('global.anthropic.claude-haiku-5-5'),
  tools: { calculator },
})

const executor: AgentExecutor = {
  execute: async ({ userMessage, contextId }, eventBus) => {
    const prompt = userMessage.parts.map((part) => (part.content?.$case === 'text' ? part.content.value : '')).join('')
    const { text } = await agent.generate({ prompt })

    eventBus.publish(
      AgentEvent.message(
        Message.fromJSON({
          messageId: randomUUID(),
          contextId,
          role: 'ROLE_AGENT',
          parts: [{ text }],
        })
      )
    )
    eventBus.finished()
  },
  cancelTask: async () => {},
}

void serveA2A({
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
  // AgentCore Runtime (CodeZip) does not create /.dockerenv, and the platform
  // health-checks 0.0.0.0:9000. agentcore dev also expects that address.
  host: '0.0.0.0',
}).catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
