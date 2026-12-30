import { stdin, stdout } from 'node:process';
import { json } from 'node:stream/consumers';
import { Agent } from '@oh-my-pi/pi-agent-core';
import { streamSimple } from '@oh-my-pi/pi-ai';
import { ModelRegistry } from '@oh-my-pi/pi-coding-agent/config/model-registry';
import { Settings } from '@oh-my-pi/pi-coding-agent/config/settings';
import { discoverSessionAuthStorage as discoverAuthStorage } from '@oh-my-pi/pi-coding-agent/session/auth-broker-config';
import { z } from 'zod';
import prompt from './summary.md' with { type: 'text' };

// This process runs outside BB, where the SDK is not installed.
const summaryInput = z.strictObject({
  model: z.string().max(1024).regex(/^[^/\s]+\/[^\r\n]+$/), advisor: z.string().min(1).max(256),
  notes: z.array(z.string()).min(1).max(128).refine(items => items.reduce((n, s) => n + s.length, 0) <= 16000),
});

// A fresh, tool-free OMP agent: no conversation history, extensions or recursive reviews.
const { model: selector, advisor, notes } = summaryInput.parse(await json(stdin));
const slash = selector.indexOf('/');
const provider = selector.slice(0, slash);
const id = selector.slice(slash + 1);
const settings = await Settings.loadReadOnly();
const auth = await discoverAuthStorage(undefined, { settings });
try {
  const models = new ModelRegistry(auth, undefined, { settings });
  if (!models.find(provider, id)) await models.refreshProvider(provider, 'online-if-uncached');
  const model = models.find(provider, id);
  if (!model || model.id !== id || model.provider !== provider) throw new Error('Unknown summary model');
  const sessionId = crypto.randomUUID();
  const agent = new Agent({
    initialState: { model, tools: [], disableReasoning: true, systemPrompt: [prompt] },
    sessionId,
    getApiKey: target => models.resolver(target, sessionId),
    streamFn: (target, context, options) => streamSimple(target, context, {
      // Some endpoints count reasoning against the output cap even when asked to disable it.
      ...options, disableReasoning: true, maxTokens: target.reasoning ? 2048 : 256, maxHttpAttempts: 1,
    }),
  });
  await agent.prompt(JSON.stringify({ advisor, notes }));
  const reply = agent.state.messages.at(-1);
  if (reply?.role !== 'assistant') throw new Error('No summary response');
  const text = reply.content.filter(block => block.type === 'text').map(block => block.text).join(' ').trim();
  stdout.write(JSON.stringify({ text, stopReason: reply.stopReason, status: reply.errorStatus }));
} finally {
  auth.close();
}
