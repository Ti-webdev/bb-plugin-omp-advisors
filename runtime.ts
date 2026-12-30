import { profile } from './profile';

// Only this ACP process uses the pinned OMP sources. Keep the CLI's native
// worker entry point and let OMP validate settings and expand WATCHDOG imports.
const config = profile.parse(JSON.parse(process.env.OMP_BB_PROFILE!));
delete process.env.OMP_BB_PROFILE;
const root = `${import.meta.dir}/node_modules/@oh-my-pi/pi-coding-agent/src/`;
const changes = {
  'main.ts': ['const nextSettings = await args.settings.cloneForCwd(cwd);', `
    const nextSettings = await args.settings.cloneForCwd(cwd);
    const bb = globalThis.__ompBBProfile;
    if (bb.role) nextSettings.overrideModelRoles({advisor: bb.role});
    for (const setting of all()) {
      if (Object.hasOwn(bb.settings, setting.id)) {
        const value = bb.settings[setting.id];
        setting.override(nextSettings, setting.id === 'retry.fallbackChains' ? {...setting.get(nextSettings), ...value} : value);
      }
    }`],
  'advisor/watchdog.ts': ['return items;', `
    const bb = globalThis.__ompBBProfile;
    const yaml = filenames.includes('WATCHDOG.yml');
    const content = yaml ? JSON.stringify(bb.watchdog) : bb.guidance;
    const project = bb.keepProject ? items.filter(item => item.level === 'project') : [];
    return [{path: path.join(resolvedAgentDir, filenames[0]), content, level: 'user', depth: 0}, ...project];`],
};
Object.defineProperty(globalThis, '__ompBBProfile', { value: config });
Bun.plugin({
  name: 'omp-bb-advisors',
  setup(build) {
    build.onLoad({ filter: /\/(main|advisor\/watchdog)\.ts$/ }, async ({path}) => {
      if (!path.startsWith(root)) return;
      const change = changes[path.slice(root.length) as keyof typeof changes];
      if (!change) return;
      const source = await Bun.file(path).text();
      const [anchor, replacement] = change;
      if (source.split(anchor).length !== 2) throw new Error(`Incompatible OMP advisor integration: ${path}`);
      return { contents: source.replace(anchor, replacement), loader: 'ts' };
    });
  },
});
