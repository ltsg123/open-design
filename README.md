<div align="center">

# Open Design

**在 Codex 旁边，直接动手改设计。**

An editable HTML canvas for Codex. Compare designs, move elements, leave comments and export locally.

[**下载最新版 ZIP**](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)　·　[安装插件](#安装到-codex)　·　[本地体验](#本地体验)　·　[English](README.en.md)　·　[MIT](LICENSE)

</div>

[![Open Design 真实操作演示。并排查看旅行海报与路线卡片，拖动标题，在插画上写批注，换色并导出网页。](docs/open-design.gif)](https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4)

<p align="center"><a href="https://github.com/ltsg123/open-design/releases/latest/download/open-design.mp4">下载 18 秒高清演示</a>　·　<a href="https://github.com/ltsg123/open-design/releases">版本记录</a>　·　<a href="https://github.com/ltsg123/open-design/issues">反馈问题</a></p>

让 Codex 先画两版，把喜欢的那版拖到中间。双击改标题，在插画上标出想改的地方，再告诉 Codex「按批注修改，保留我刚才调好的位置」。每张画板都是可交互的 HTML，能直接预览，也能保存成网页。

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

- 已从本仓库的插件市场安装时，运行 `codex plugin marketplace upgrade design-canvas`，在 Codex 中更新插件。
- 如果之前添加的是其他来源的同名市场，请先执行 `codex plugin marketplace list` 查看来源。在 Codex 里移除旧插件与旧市场后，再按上方方法添加 GitHub 来源。保留画稿目录。
- 使用独立安装器时，下载最新版 ZIP 并重新运行安装脚本。遇到已有的自定义 MCP 配置，安装器会停止，避免覆盖。

</details>

## 第一次使用

在 Codex 新对话中输入这段话，试试演示里的工作方式。

> 打开 Open Design，为濑户内海一日游做两张并排的画板。左边是有落日和帆船的旅行海报，右边是一张跳岛路线卡。把太阳的颜色做成可以调节的参数。

| 想做什么 | 在画布里怎么做 |
| --- | --- |
| 调整布局 | 拖文字、图片或卡片，拖标题栏移动整张画板，按住空格拖动平移视野 |
| 试配色 | 打开画板的 Tweaks，实时调整设计提供的颜色、间距或主题参数 |
| 和 Codex 继续改 | 选中元素写批注，告诉 Codex 读取批注并改稿。画板版本发生变化时会拒绝过期写入 |
| 交付 | 在「分享 → 导出」保存 HTML、1×/2× PNG、合并 PDF 或整个项目的 ZIP |

支持内嵌画布的宿主可在侧栏打开。使用 CLI 时可以说「用浏览器打开 Open Design」。PNG 和 PDF 渲染需要本机有 Chrome、Chromium 或 Edge。

## 本地体验

不接入 Codex 也能试用演示里的两张画板。准备 Git、Node.js 20+、npm 和 Bash，在终端运行以下命令。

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
