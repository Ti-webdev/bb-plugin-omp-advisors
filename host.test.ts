import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { experimental_createHostEntryHarness } from '@get-bb/plugin-sdk/testing/host';
import entry from './host';

test('import uses the execution machine roster and does not send unrelated config to BB', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'omp-advisors-'));
  const previous = process.env.PI_CODING_AGENT_DIR;
  const host = experimental_createHostEntryHarness(entry);
  try {
    process.env.PI_CODING_AGENT_DIR = dir;
    await fs.writeFile(path.join(dir, 'config.yml'), 'other: private\nadvisor:\n  enabled: false\n');
    await fs.writeFile(path.join(dir, 'WATCHDOG.yml'), 'advisors:\n  - name: Reviewer\n');
    expect(await host.experimental_call('catalog', null)).toEqual({
      role: '', guidance: '', keepProject: true, settings: { 'advisor.enabled': false },
      watchdog: { advisors: [{ name: 'Reviewer' }] },
    });
    await expect(host.experimental_call('launchPath', dir)).rejects.toThrow();
  } finally {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
    await host.experimental_dispose();
    await fs.rm(dir, { recursive: true });
  }
});
