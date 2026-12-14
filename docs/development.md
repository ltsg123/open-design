# Open Design 开发指南

在仓库根目录运行 `npm ci`、`npm run build`、`npm run lab`，打开 [Open Design Lab](http://127.0.0.1:7458/)。

![本机示例项目与测试清单](canvas-lab.png)

## 本地体验与反馈

- 首页是一组可编辑的旅行画板。点「从空画布重试」会保留原稿并新建项目，再将首批画板加入已经打开的空画布。直接拖动文字或标题栏即可测试首个手势。
- 在「中途加入」点「新窗口加入」，两个窗口打开同一项目。移动后观察另一个窗口，或点「追加一张画板」模拟新内容到达。另有图形组合、播放器和空白画布。左侧清单供手动勾选，进度保存在当前浏览器。
- 点「写反馈」或画布内的「反馈」。可附一张不超过 6 MB 的截图，支持粘贴或拖入。反馈会带上版本、场景、视口、选区、项目和近期操作。保存后在「反馈记录」查看、导出文字摘要或打开关联项目的当前状态。截图保存在本机，Markdown 导出仅包含截图文件名。
- 在当前仓库对话里说「查看本地反馈」即可让 Codex 从 `data/canvas-lab/feedback/` 读取 JSON 和附件。没有自动发送或上传。测试台的分享只生成本机预览，正式宿主侧栏、发送给 AI 和公网分享要在对应环境验证。

用启动文件开启的服务会保留到退出本次 Mac 登录。需要手动停止时运行 `launchctl remove local.designcanvas.lab`。如果通过 `npm run lab` 前台启动，可用 Ctrl+C 停止。修改源码后重新构建并重启测试台。运行 `npm run test:lab` 会使用独立的临时目录和浏览器配置验证体验流程。

## 开发和测试

使用安装了 Chrome 或 Chromium 的环境。可通过 `CHROME_PATH` 指定可执行文件。测试使用临时画稿、浏览器配置和下载目录。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 构建、接口安全检查、控件覆盖、首次创建与中途加入、测试台、升级和门户回归 |
| `npm run test:latest` | 维护者使用，先核对 origin 的最新发布标签和分支基线，再跑全套。无远端标签时用 `npm test`。 |
| `npm run build && npm run test:canvas -- entry join` | 快速复测首次拖动、移动、保存与加入已有项目 |
| `npm run test:publish` 和 `node scripts/test-portal.mjs` | 离线检查目标地址、发布权限、反馈与限流 |
| `npm run package:marketplace` | 生成插件市场快照，保存在 `dist-release/marketplace/`，不会发布 |

改动按钮、菜单或快捷键时，请按[画布回归](画布回归.md)补上可观察结果的用例。修改源码后需重新构建并重启本地服务。

## 本机浏览器画布

AI 调用 `open_design_canvas` 时，服务会在 `127.0.0.1:7457`（被占用时换一个空闲端口）启动本机画布页，链接里带本机生成的访问令牌，页面只能从本机访问。Codex 插件在终端用户明确要求用浏览器时打开这个页面。嵌入式宿主直接显示画布，本机链接供画布里的主动复制操作使用。

本机服务支持以下环境变量。

| 变量 | 作用 |
| --- | --- |
| `DESIGN_CANVAS_DATA_DIR` | 画布数据目录，默认 `~/.design-canvas` |
| `DESIGN_CANVAS_PORT` | 本机画布页端口，默认 7457 |
| `DESIGN_CANVAS_EXPORT_DIR` | 导出目录，默认 `~/Downloads` |
| `DESIGN_CANVAS_DISABLE_UPDATE_CHECK` | 设为 `1` 可关闭画布自身的版本检查 |

## MCP 工具

| 工具 | 谁用 | 说明 |
| --- | --- | --- |
| `open_design_canvas` | AI | 打开画布（没有画布时新建一块） |
| `create_artboards` | AI | 一次新增 1–6 个画板和最多 6 张便签，任何一项不合格整次不写入 |
| `read_artboard` | AI | 读取画板 HTML、版本号、Tweaks，以及是否被手改过 |
| `update_artboard` | AI | 改 HTML（必须带读到的版本号）、Tweaks 定义或取值、标题和尺寸 |
| `add_sticky_notes` | AI | 在画板旁加便签 |
| `get_canvas_feedback` | AI | 你当前选中的内容、未解决的批注、各画板状态 |
| `list_design_projects` | AI | 列出所有画布 |
| `app_get_board` / `app_save_board` / `app_create_project` / `app_poll` | 画布界面 | 读写画布、新建画布、上报当前视图并获取 AI 的新改动 |
| `app_export_artboard` / `app_export_project` | 画布界面 | 导出单块、选中的一组画板或整个项目 |
| `app_publish_preview` | 画布界面 | 向用户指定的 HTTPS 发布接口发送快照 |
| `app_check_update` / `app_install_update` | 画布界面 | 查询 GitHub 稳定版本，具备签名与本地公钥时可校验安装 |
| `app_save_feedback` | 画布界面 | 把用户填写的离线反馈保存为 Markdown |
| `app_reveal_file` / `app_copy_clipboard` / `app_copy_png` | 画布界面 | 在 Finder 中显示文件、写系统剪贴板 |

### 保留设计原貌

MCP 初始化不发送 `instructions`。工具说明只描述画布操作、输入输出和运行限制。仅在用户要求使用画布或继续编辑画稿时使用插件技能。避免在工具说明、技能或返回消息里规定风格、颜色、排版、方案数量或设计流程。

传入原稿时保留视口尺寸，省略 `tweaks` 即可按原文存储新画板。有意提供可调控件时，初始值应与原设计一致。外部资源在沙箱里可能不可用，请保留原稿并说明受限内容。编辑和缩略图模式会暂停作者脚本，交互请在播放模式下验证。

`npm run test:mcp` 检查初始化、首次创建、第二个会话加入、修改和替换示例画板。`npm run test:frame` 在同一浏览器和相同视口中将两份静态原稿与三种画板模式的截图逐一比对。测试验证插件行为，模型自由生成的结果仍可能随对话而变化。

## 项目结构

```text
src/
  McpApp.tsx                 画布界面入口（MCP App 和本机浏览器页共用）
  components/                画布、画板渲染、属性面板、浮层
  data/templates.ts          Tweaks 写入 HTML 的规则、新建画布的起始画板
server/
  mcpServer.ts               MCP Server 入口
  canvasTools.ts             工具定义与处理
  boardStore.ts              画布存储（每个画板一个 HTML 文件）
  canvasState.ts             AI 最近操作、你当前的视图
  browserBridge.ts           本机浏览器画布页
  previewPublisher.ts        发布请求与目标校验
lab/                         本地示例、反馈和预览服务
deploy/portal/               可选的发布与反馈后端
  exportService.ts           导出与 Finder 定位
plugin/                      Codex 使用的 MCP 启动器和构建产物
scripts/
  test-mcp.mjs               端到端测试
  test-frame.mjs             画板 iframe 和嵌入宿主测试
  test-canvas.mjs            画布交互和项目恢复测试
  test-regression.mjs        浏览器回归与控件覆盖检查
  package-marketplace.mjs    打包 Codex 插件市场
  package-release.mjs        打包 Codex 安装文件
```
