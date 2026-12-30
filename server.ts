import * as os from 'node:os';
import * as path from 'node:path';
import { defineRpcContract, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { profile, type Profile } from './profile';
import { catalog, hostContract } from './catalog';

const state = z.object({ value: profile, source: z.enum(['Thread','BB','OMP']) });
export type State = z.infer<typeof state>;
export const rpcContract = defineRpcContract({
  advisors: {
    input: z.strictObject({ threadId: z.string().min(1).optional(), save: profile.nullable().optional(), importUser: z.boolean().optional() }),
    output: state,
  },
  previewLines: { input: z.object({threadId:z.string()}), output: z.number() },
  summaryRuntime: { input: z.null(), output: z.string().min(1) },
});

export default function (bb: BbPluginApi) {
  const { kv } = bb.storage;
  const host = bb.hosts.experimental_client({ contract: hostContract });

  async function threadHost(threadId: string) {
    const thread = await bb.sdk.threads.get({threadId});
    if (thread.providerId !== 'acp-omp' || !thread.environmentId) throw new Error('Not an OMP thread');
    const {hostId} = await bb.sdk.environments.get({environmentId:thread.environmentId});
    if (!hostId) throw new Error('No machine assigned to this OMP thread.');
    return hostId;
  }
  function readCatalog(hostId?: string) {
    return hostId ? host.call('catalog', null, {hostId}) : catalog();
  }
  async function runtimeLocation() {
    const {plugins} = await bb.sdk.plugins.list();
    const root = plugins.find(p => p.id === bb.pluginId)!.rootDir;
    return root.startsWith(os.homedir() + path.sep) ? path.relative(os.homedir(), root) : root;
  }
  async function launchPath(hostId: string) {
    return host.call('launchPath', await runtimeLocation(), {hostId});
  }
  async function resolve(threadId?: string, hostId?: string): Promise<State> {
    const own = threadId ? await kv.get(`thread:${threadId}`) : undefined;
    const raw = own ?? await kv.get('global');
    if (raw === undefined) return { value:await readCatalog(hostId), source:'OMP' };
    let value: Profile;
    if (Array.isArray(raw)) {
      value = await readCatalog(hostId);
      value.settings['advisor.enabled'] = raw.length > 0;
      for (const item of value.watchdog.advisors) item.enabled = raw.includes(item.name);
    } else value = profile.parse(raw);
    return { value, source:own === undefined ? 'BB' : 'Thread' };
  }
  bb.providers.experimental_contributeEnv('acp-omp', async ({threadId,hostId}) => {
    if (!threadId || (!await kv.get(`thread:${threadId}`) && !await kv.get('global'))) return [];
    const [{value}, userPath] = await Promise.all([resolve(threadId, hostId), launchPath(hostId)]);
    return [
      {name:'PATH',value:userPath,reason:'Launch advisor-aware OMP on the thread machine'},
      {name:'OMP_BB_PROFILE',value:JSON.stringify(value),reason:'Thread advisor configuration'},
    ];
  });
  bb.experimental_hooks.on('thread.delete_finalize', async ({threadId}) => {
    await kv.delete(`thread:${threadId}`);
    return {action:'proceed'};
  });
  bb.rpc.register(rpcContract, {
    async summaryRuntime(_, {experimental_caller: caller}) {
      if (caller.kind !== 'plugin' || caller.pluginId !== 'omp-notes') throw new Error('Expected OMP Notes');
      return runtimeLocation();
    },
    async previewLines({threadId}) {
      return (await resolve(threadId, await threadHost(threadId))).value.settings['display.advisorCollapsedLines'] ?? 0;
    },
    async advisors({ threadId, save, importUser }): Promise<State> {
      const hostId = threadId ? await threadHost(threadId) : undefined;
      if (importUser) return {value:await readCatalog(hostId),source:'OMP'};
      if (save && hostId) await launchPath(hostId);
      const key = threadId ? `thread:${threadId}` : 'global';
      if (save === null) await kv.delete(key);
      else if (save !== undefined) await kv.set(key,save);
      return resolve(threadId, hostId);
    },
  });
}
