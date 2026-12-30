import { z } from 'zod';

export const tools = ['read','bash','edit','ast_grep','ast_edit','ask','debug','eval','github','gitlab','glob','grep','find','lsp','checkpoint','rewind','context_notes','new_context','security_scan','task','wait','todo','web_search','write','memory_edit','retain','recall','reflect','learn','manage_skill'] as const;
export const backlog = ['off','1','3','5','strict'] as const;
export const tiers = ['none','inherit','auto','default','flex','scale','priority','ultrafast'] as const;
const count = z.int().nonnegative();
const notes = z.int().min(1).max(32);
const mode = z.enum(['turn','agent-end']);
const model = z.string().trim().min(1).max(1024);
const key = model.refine(s => !['__proto__','constructor','prototype'].includes(s));
const entry = z.strictObject({
  name: z.string().trim().min(1).max(256), enabled: z.boolean().optional(), model: model.optional(),
  instructions: z.string().optional(), tools: z.array(z.enum([...tools, 'search'])).optional(),
  reviewMode: mode.optional(), reviewInterval: z.int().positive().optional(),
  syncBacklog: z.union([z.enum(backlog), z.literal([1,3,5])]).optional(),
  maxNotesPerUpdate: notes.optional(), scope: z.enum(['main','subagent','all']).optional(),
  includeReasoning: z.boolean().optional(),
});
export const watchdog = z.strictObject({
  instructions: z.string().optional(), maxNotesPerUpdate: notes.optional(),
  advisors: z.array(entry).max(128).default([]),
}).superRefine(({advisors}, ctx) => {
  const seen = new Set<string>();
  advisors.forEach(({name}, i) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'advisor';
    if (seen.has(slug)) ctx.addIssue({code:'custom',path:['advisors',i,'name'],message:`Duplicate OMP advisor ID: ${slug}`});
    seen.add(slug);
  });
});
export const settings = z.strictObject({
  'advisor.enabled': z.boolean(), 'advisor.syncBacklog': z.enum(backlog),
  'advisor.reviewMode': mode, 'advisor.reviewInterval': z.int().positive(),
  'advisor.immuneTurns': count, 'advisor.continueSeverity': z.enum(['nit','concern','blocker']),
  'advisor.maxNotesPerUpdate': notes, 'advisor.evictStaleResults': z.boolean(),
  'tier.advisor': z.enum(tiers), 'task.agentAdvisor': z.record(key, model),
  'display.advisorCollapsedLines': count,
  'retry.enabled': z.boolean(), 'retry.modelFallback': z.boolean(), 'retry.maxRetries': count,
  'retry.baseDelayMs': count, 'retry.maxDelayMs': count, 'retry.waitForUsageReset': z.boolean(),
  'retry.fallbackOn': z.enum(['any','usage-limit','except-usage-limit']),
  'retry.fallbackRevertPolicy': z.enum(['cooldown-expiry','never']),
  'retry.rateLimitWalksChain': z.boolean(), 'retry.usageAwareFallback': z.boolean(),
  'retry.usageReservePct': z.number().min(0).max(100),
  'retry.usageReservePolicy': z.enum(['confirm','auto','fail-closed']),
  'retry.fallbackChains': z.record(key,z.array(model)),
}).partial();
export const profile = z.strictObject({role:z.string().max(1024), guidance:z.string(), keepProject:z.boolean(), settings, watchdog})
  .refine(value => new TextEncoder().encode(JSON.stringify(value)).length <= 96*1024, 'Profile exceeds 96 KiB');
export type Profile = z.infer<typeof profile>;
export type Advisor = Profile['watchdog']['advisors'][number];
