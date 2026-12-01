import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { BedrockAgentCoreApp } from 'bedrock-agentcore/runtime'
import { z } from 'zod'

const calculator = tool(
  'calculator',
  'Performs basic arithmetic',
  {
    operation: z.enum(['add', 'subtract', 'multiply', 'divide']),
    a: z.number(),
    b: z.number(),
  },
  async ({ operation, a, b }): Promise<CallToolResult> => {
    const result = { add: a + b, subtract: a - b, multiply: a * b, divide: a / b }[operation]
    return { content: [{ type: 'text', text: String(result) }] }
  }
)

let sessionId: string | undefined

const app = new BedrockAgentCoreApp({
  invocationHandler: {
    requestSchema: z.object({ prompt: z.string() }),
    process: async function* (request) {
      const messages = query({
        prompt: request.prompt,
        options: {
          model: 'global.anthropic.claude-haiku-5-5',
          env: { ...process.env, CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
          // Only the calculator: no built-in Claude Code tools, and no settings read from the machine
          tools: [],
          settingSources: [],
          mcpServers: { tools: createSdkMcpServer({ name: 'tools', tools: [calculator] }) },
          allowedTools: ['mcp__tools__calculator'],
          includePartialMessages: true,
          resume: sessionId,
        },
      })

      for await (const message of messages) {
        if (
          message.type === 'stream_event' &&
          message.event.type === 'content_block_delta' &&
          message.event.delta.type === 'text_delta'
        ) {
          yield { event: 'message', data: { text: message.event.delta.text } }
        }
        if (message.type === 'result') {
          sessionId = message.session_id
        }
      }
    },
  },
})

app.run({ port: parseInt(process.env['PORT'] ?? '8080') })
