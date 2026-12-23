[English](./cli.md) · **简体中文** · [日本語](./cli.ja.md)

# CLI 参考（`nagic`）

`nagic` 用于启动和管理 NagiCode 服务端、自托管 Relay、后台服务、设备配对、会话、工作流与本地诊断。运行 `nagic --help` 或 `nagic <command> --help` 可查看完整参数。

源码构建方式见[安装指南](./install.zh-CN.md#从源码运行)。直接从源码目录运行时，可将下文 `nagic` 替换为 `node apps/server/src/bin.ts`。

> **兼容性说明：** CLI 命令名为 `nagic`，但部分内部路径、项目配置文件与环境变量仍保持 `~/.t3/userdata`、`t3.json` 和 `T3CODE_*`。

## 运行、配对与 Relay

| 命令                           | 说明                                                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nagic [path]` / `nagic start` | 前台启动服务端并打开浏览器（可选传入项目目录）。                                                                                                                                                   |
| `nagic serve`                  | 启动服务端但不打开浏览器（`--lan`、`--tailscale-serve`、`--host`、`--port`、`--base-dir`）。                                                                                                       |
| `nagic app [path]`             | 在运行中的桌面端中打开指定目录。                                                                                                                                                                   |
| `nagic up`                     | 交互式配置局域网/Tailnet 访问与后台服务（`--lan`、`--no-lan`、`--yes`）。                                                                                                                          |
| `nagic status`                 | 查看后台服务与远程访问配置状态（`--json`）。                                                                                                                                                       |
| `nagic pair`                   | 生成一次性配对链接与二维码（`--tailscale`、`--tailscale-serve-port`、`--scope <scope>`）。                                                                                                         |
| `nagic relay`                  | 启动自托管 NagiCode Relay 服务端（`--host`、`--port`、`--data-dir`、`--token`、`--subdomain-base`、`--static-dir`、`--no-web`）。详见[自托管 Relay 运维指南](../operations/self-hosted-relay.md)。 |

## 后台服务与更新

| 命令                     | 说明                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `nagic service`          | 管理后台服务（`install`、`update`、`restart`、`uninstall`、`status`、`protect [--undo]`）。见[后台服务](./background-service.md)。 |
| `nagic update [version]` | 更新独立 CLI 可执行版本与后台服务。                                                                                                |
| `nagic install`          | 将独立可执行版本安装为 `nagic` 命令。                                                                                              |
| `nagic uninstall`        | 移除启动器、后台服务与已下载版本（保留 `~/.t3/userdata` 与 `service.env`）。                                                       |

## 会话、项目与工作流

| 命令             | 说明                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nagic thread`   | 在宿主上脚本化操作会话（`list`、`start`、`send`、`show`、`configure`；支持 `--wait`、`--json`、`--worktree`、`--provider`、`--model`、`--option`）。见[外部 Agent](./outside-agents.md)。 |
| `nagic project`  | 管理宿主上的项目（`add`、`remove`、`rename`）。                                                                                                                                           |
| `nagic workflow` | 启动并控制持久化工作流（`start`、`list`、`show`、`resume`、`cancel`、`signal`、`questions`、`withdraw`、`hooks`、`store`）。见[工作流](./workflows.md)。                                  |

## 环境、鉴权、主题与策略

| 命令                | 说明                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `nagic environment` | 为环境命名（`name`），或管理对等环境互联（`link`、`list`、`unlink`）。                               |
| `nagic auth`        | 管理配对码与访问会话（`pairing create                                                                | list | revoke`、`session issue | list | revoke`）。 |
| `nagic theme`       | 管理服务端下发的主题（`set`、`clear`、`show`）。见[外观与主题](./appearance.md#environment-themes)。 |
| `nagic policy`      | 校验、查看并生成[托管策略](./managed-policy.md)的 MDM/GPO 模板。                                     |

## 诊断与维护

| 命令                  | 说明                                                                               |
| --------------------- | ---------------------------------------------------------------------------------- |
| `nagic doctor`        | 检查数据库体积并回收磁盘空间（`--dry-run`、`--fix`），同时提示无法读取的配置文件。 |
| `nagic browser setup` | Linux 主机一次性配置无头预览浏览器所需的 AppArmor 沙箱配置、依赖库与字体。         |
| `nagic trace summary` | 汇总本地服务端 Trace 延迟与错误（`--since 30m`、`--limit 50`）。                   |
| `nagic triage`        | 在终端启动 Claude Code、Codex 或 Antigravity 执行问题排查流程。                    |
| `nagic feedback list` | 查看本机此前保存的反馈记录（`--json`）。                                           |
