import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { defineRpcContract } from '@get-bb/plugin-sdk';
import { parse } from 'yaml';
import { z } from 'zod';
import { profile, settings, watchdog, type Profile } from './profile';

export const hostContract = defineRpcContract({
  catalog: { input: z.null(), output: profile },
  launchPath: { input: z.string().min(1), output: z.string().min(1) },
});

export async function catalog(): Promise<Profile> {
  const dir = process.env.PI_CODING_AGENT_DIR || process.env.OMP_AGENT_DIR || path.join(os.homedir(), '.omp', 'agent');
  async function file(name: string) {
    try { return await fs.readFile(path.join(dir, name), 'utf8'); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  }
  const config = parse(await file('config.yml') ?? '') ?? {};
  const values: Record<string,unknown> = {};
  for (const id of Object.keys(settings.shape)) {
    const [section, key] = id.split('.');
    const value = config[section]?.[key] ?? config[id];
    if (value !== undefined) values[id] = id === 'advisor.syncBacklog' ? String(value) : value;
  }
  const doc = parse(await file('WATCHDOG.yml') ?? await file('WATCHDOG.yaml') ?? '');
  return profile.parse({ settings:values, role:config.modelRoles?.advisor ?? '', guidance:await file('WATCHDOG.md') ?? '',
    watchdog:watchdog.parse(doc ?? {}), keepProject:true });
}
