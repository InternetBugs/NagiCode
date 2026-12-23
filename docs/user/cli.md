**English** · [简体中文](./cli.zh-CN.md) · [日本語](./cli.ja.md)

# CLI reference (`nagic`)

The `nagic` command runs and manages NagiCode servers, self-hosted relays, background services, pairing, threads, workflows, and diagnostics. Run `nagic --help` or `nagic <command> --help` for full flags.

See [Install NagiCode](./install.md#run-from-source) for building from source. When running directly from a source checkout, replace `nagic` with `node apps/server/src/bin.ts`.

> **Compatibility note:** The CLI binary is `nagic`, while internal paths, project config files, and environment variables keep names such as `~/.t3/userdata`, `t3.json`, and `T3CODE_*`.

## Running, pairing, and relay

| Command                        | Description                                                                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nagic [path]` / `nagic start` | Start a foreground server and open the web app (optionally in a project directory).                                                                                                                 |
| `nagic serve`                  | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                                                                                        |
| `nagic app [path]`             | Open a directory as a project/thread in the running desktop app.                                                                                                                                    |
| `nagic up`                     | Interactive setup for LAN/tailnet access and the background service (`--lan`, `--no-lan`, `--yes`).                                                                                                 |
| `nagic status`                 | Show background service setup and remote access settings (`--json`).                                                                                                                                |
| `nagic pair`                   | Generate a one-time pairing URL / QR code (`--tailscale`, `--tailscale-serve-port`, `--scope <scope>`).                                                                                             |
| `nagic relay`                  | Run a self-hosted NagiCode relay server (`--host`, `--port`, `--data-dir`, `--token`, `--subdomain-base`, `--static-dir`, `--no-web`). See [Self-hosted relay](../operations/self-hosted-relay.md). |

## Background service and updates

| Command                  | Description                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nagic service`          | Manage the background service (`install`, `update`, `restart`, `uninstall`, `status`, `protect [--undo]`). See [Background service](./background-service.md). |
| `nagic update [version]` | Update the standalone CLI and background service.                                                                                                             |
| `nagic install`          | Install a standalone executable version as the `nagic` command.                                                                                               |
| `nagic uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.t3/userdata` and `service.env`).                                                  |

## Threads, projects, and workflows

| Command          | Description                                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nagic thread`   | Script threads on the host (`list`, `start`, `send`, `show`, `configure`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Outside agents](./outside-agents.md). |
| `nagic project`  | Manage projects on the host (`add`, `remove`, `rename`).                                                                                                                                              |
| `nagic workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `signal`, `questions`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                |

## Environments, auth, themes, and policy

| Command             | Description                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `nagic environment` | Name this environment on every device (`name`), or manage peer links (`link`, `list`, `unlink`).               |
| `nagic auth`        | Manage pairing codes and bearer sessions (`pairing create                                                      | list | revoke`, `session issue | list | revoke`). |
| `nagic theme`       | Manage server-published themes (`set`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes). |
| `nagic policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md).                 |

## Diagnostics and maintenance

| Command               | Description                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| `nagic doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); reports unreadable settings files.  |
| `nagic browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser. |
| `nagic trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                           |
| `nagic triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the triage playbook.                     |
| `nagic feedback list` | Read previously saved local feedback reports (`--json`).                                                 |
