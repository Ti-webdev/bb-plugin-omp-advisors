import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { experimental_defineHostEntry } from '@get-bb/plugin-sdk/host';
import { catalog, hostContract } from './catalog';

// The native Bun/OMP installation is not part of BB's JS host bundle.
// Resolve the installed copy against this machine's home and login PATH.
async function launchPath(location: string) {
  const root = path.resolve(os.homedir(), location);
  if (process.platform !== 'darwin' || process.arch !== 'arm64' || !process.env.PATH || root.includes(path.delimiter)) {
    throw new Error('OMP Advisors requires an Apple Silicon Mac with a valid PATH.');
  }
  const bin = path.join(root, 'bin');
  try {
    await fs.access(path.join(bin, 'omp'), fs.constants.X_OK);
    await fs.access(path.join(root, 'runtime.ts'), fs.constants.R_OK);
    await fs.access(path.join(root, 'node_modules/@oven/bun-darwin-aarch64/bin/bun'), fs.constants.X_OK);
    await fs.access(path.join(root, 'node_modules/@oh-my-pi/pi-coding-agent/src/cli.ts'), fs.constants.R_OK);
    await fs.access(path.join(root, 'node_modules/@oh-my-pi/pi-natives-darwin-arm64/pi_natives.darwin-arm64.node'), fs.constants.R_OK);
  } catch (cause) {
    throw new Error(`Install the OMP Advisors runtime and dependencies on the thread machine at ${root}.`, { cause });
  }
  return `${bin}${path.delimiter}${process.env.PATH}`;
}

export default experimental_defineHostEntry({ contract: hostContract, handlers: { catalog, launchPath } });
