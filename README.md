<div align="center">

# Open Design

**在 Codex 旁边，直接动手改设计。**

An editable HTML canvas for Codex. Compare designs, move elements, leave comments and export locally.

[**下载最新版 ZIP**](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)　·　[安装插件](#安装到-codex)　·　[本地体验](#本地体验)　·　[English](README.en.md)　·　[MIT](LICENSE)

</div>

[![从 Codex 打开 Open Design，制作咖啡海报和菜单，拖动标题并批注，按批注把杯子改成薄荷绿。](docs/open-design.gif)](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4)

<p align="center"><a href="https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4">下载 Codex 演示视频</a>　·　<a href="https://github.com/ltsg123/open-design/releases">版本记录</a>　·　<a href="https://github.com/ltsg123/open-design/issues">反馈问题</a></p>

在 Codex 里说「打开 Open Design，给咖啡店做一张海报和一份菜单」。两张画板会出现在对话旁。拖动海报标题，选中杯子写下「换成薄荷绿」，再让 Codex 按批注修改，保留你调好的位置。

<sub>视频用示例对话串起操作。画布由 Codex 加载的插件提供，演示使用预先设计的画稿，省略了生成和等待时间。</sub>

## 安装到 Codex

**方式一 · 插件市场**　适合已安装 Codex CLI 的用户。在终端运行下面两行，再重启 Codex。

```sh
codex plugin marketplace add ltsg123/open-design --ref marketplace
codex plugin add design-canvas@design-canvas
```

**方式二 · 下载安装包**　安装 [Node.js 20 或更高版本](https://nodejs.org/)，从 [GitHub Releases](https://github.com/ltsg123/open-design/releases/latest) 下载 **[open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)**。解压，在含有 `install-codex.mjs` 的目录打开终端，运行下面的命令并重启 Codex。

```sh
node install-codex.mjs
```

两种方式任选其一。ZIP 安装器会在用户目录安装运行文件，并在 Codex 配置中注册 MCP 服务。GitHub 自动生成的 `Source code` 压缩包用于开发。可用同一发布页的 `SHA256SUMS` 校验下载文件。

<details>
<summary>从 Design Canvas 升级，或更新到下一版</summary>

Open Design 延续了 `design-canvas` 插件标识、`design_canvas` 服务名和 `~/.design-canvas/boards` 画稿目录。建议先备份画稿与 Codex 配置。

**插件市场用户**　运行 `codex plugin marketplace list`，确认来源是原官方市场或本仓库后，依次执行以下命令并重启 Codex。原官方市场可以直接升级，无需移除插件或重新添加市场。来源不明时请先核实。

```sh
codex plugin marketplace upgrade design-canvas
codex plugin add design-canvas@design-canvas
```

**独立版用户（含 1.3.0）**　旧版自动更新渠道已停用。请从 GitHub 下载 [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)，解压后运行 `node install-codex.mjs`，重启 Codex 即可。遇到已有的自定义 MCP 配置，安装器会停止，避免覆盖。请勿同时注册插件市场版和独立版。

</details>

## 第一次使用

在 Codex 新对话中输入这段话，试试演示里的工作方式。

> 打开 Open Design，给早安咖啡社设计一张海报和一张菜单。用蓝色和奶油白，画一只橙色笑脸杯。

| 想做什么 | 在画布里怎么做 |
| --- | --- |
| 调整布局 | 拖文字、图片或卡片，拖标题栏移动整张画板，按住空格拖动平移视野 |
| 试配色 | 打开画板的 Tweaks，实时调整设计提供的颜色、间距或主题参数 |
| 和 Codex 继续改 | 选中元素写批注，告诉 Codex 读取批注并改稿。画板版本发生变化时会拒绝过期写入 |
| 交付 | 在「分享 → 导出」保存 HTML、1×/2× PNG、合并 PDF 或整个项目的 ZIP |

支持内嵌画布的宿主可在侧栏打开。使用 CLI 时可以说「用浏览器打开 Open Design」。PNG 和 PDF 渲染需要本机有 Chrome、Chromium 或 Edge。

## 本地体验

本地测试台提供一组旅行海报和路线卡，不接入 Codex 也能试用。准备 Git、Node.js 20+、npm 和 Bash，在终端运行以下命令。

```sh
git clone https://github.com/ltsg123/open-design.git
cd open-design
npm ci
npm run build
npm run lab
```

打开 [Open Design Lab](http://127.0.0.1:7458/)，试试拖动海报、双窗口加入和窄屏操作。Mac 上也可以双击[启动画布测试台](启动画布测试台.command)。测试项目、截图和反馈单独保存在 `data/canvas-lab/`，分享只生成本机预览。

## 数据和分享

- 画稿默认保存在本机。Codex 可通过 MCP 读取画板内容、选区和批注。模型处理遵循宿主设置，HTML 引用的外部资源可能发起网络请求。
- **没有默认发布地址。** 需要公开链接时，在「分享 → 共享」填写自己的 HTTPS 接口，核对目标后再发布。快照包含各页可见画板的 HTML 和脚本。普通分享可以只导出文件。[自建发布指南](docs/publishing.md)
- 自动更新检查只请求 GitHub 的最新发行信息，可用 `DESIGN_CANVAS_DISABLE_UPDATE_CHECK=1` 关闭。产品反馈可离线保存为 Markdown。提交到 [GitHub Issues](https://github.com/ltsg123/open-design/issues/new) 的内容公开可见，请先脱敏。

## 参与开发

运行 `npm test` 做完整回归，需要 Chrome 或 Chromium。提交界面改动时，请补上首次创建和重新进入项目时的操作用例。

[开发指南与 MCP 工具](docs/development.md) · [回归用例](docs/画布回归.md) · [安全说明](SECURITY.md) · [MIT 许可](LICENSE)

本项目由 [ltsg123/open-design](https://github.com/ltsg123/open-design) 独立维护，与 [nexu-io/open-design](https://github.com/nexu-io/open-design) 无关联。
