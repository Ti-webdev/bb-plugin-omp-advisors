# OMP Advisors

Choose the reviewers for an [Oh My Pi](https://omp.sh) thread in [BB](https://getbb.app). Keep separate review instructions, model choices and tool permissions for each advisor without rewriting your OMP files.

![Choose advisors for a thread](screenshots/advisors.png)

## Setup

Use BB 0.52 or later with its OMP provider (`acp-omp`), OMP authentication and a configured model. Both the BB server and execution machine must run macOS on Apple silicon. The provider must run `omp` from `PATH`, not an absolute executable path. The plugin uses experimental BB APIs.

```sh
bb plugin install omp-advisors@bb-community
```

1. Open the **Advisors** tab in an OMP thread. Start with the imported roster or add an advisor, choose a model and effort, and click **Apply**.
2. Choose when to review, what to focus on and which tools are allowed. **All off** disables reviews in the draft; it does not delete the roster.
3. Click **Save for this thread**. Changes take effect on the next turn. Use **Settings → OMP Advisors** to set BB defaults instead. A saved thread profile replaces the defaults. Use **Use BB defaults** to remove the thread override and **Use OMP files** to remove the global override.

**Import OMP files** loads a draft, not a live link. It reads the supported parts of `config.yml`, `WATCHDOG.md` and `WATCHDOG.yml` or `WATCHDOG.yaml` from the OMP agent directory. Thread imports use the thread machine; global imports use the BB server. Project WATCHDOG files can still override matching advisors if merging is enabled. For inline notes and summaries, install [OMP Notes](https://github.com/Ti-webdev/bb-plugin-omp-notes) separately.

![Set shared review instructions](screenshots/prompts.png)

## Remote Macs

BB forwards the host plugin, not its native dependencies. If the thread runs on another Mac, put **the same release** of OMP Advisors and its production dependencies on that Mac before enabling a profile. Find the server’s `rootDir` in `bb plugin list --json`. If the path is under the server user’s home, use the same relative path under the remote user’s home. Otherwise use the same absolute path. For a Git install, use the exact commit reported by `bb plugin source omp-advisors --json`.

Clone that release into the matching directory on the remote Mac, then run `npm ci --omit=dev --omit=optional --ignore-scripts` there. The remote runtime does not need the BB SDK. Keep `bin/omp` executable. Repeat for each new release; the Git cache path can change. A missing runtime prevents profile launches and AI summaries. This step is not needed when the thread runs on the server itself.

## Privacy and costs

- BB stores saved profiles, including imported instructions, in plugin storage. Do not put credentials in prompts. The launcher receives the profile through the environment. An overridden thread runs a pinned OMP 19.8.11 with Bun 1.4.4, not your system CLI. Only this process gets the in-memory OMP changes.
- Advisors can see thread content, tool output and, when enabled, the primary model’s reasoning. Configured model providers may charge for reviews, retries and summaries. Retry rules can also affect the primary model. Only grant editing or shell tools to trusted advisors.
- The companion Notes plugin can request a separate tool-free summary using OMP credentials on the thread machine. Configure or turn off summaries in OMP Notes.

## Development

Use an Apple silicon Mac with npm, Bun and the BB CLI. Run `npm ci --ignore-scripts`, `bun check`, `npm test` and `bb plugin build` from this directory. The runtime depends on specific OMP source locations. Upgrade the native module, agent, AI and coding packages together and test ACP initialization before releasing a new version.

MIT. See [LICENSE](LICENSE) for the OMP and BB notices.
