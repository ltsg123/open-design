<div align="center">

# Open Design

**Open Design 是 Codex 里的开源设计画布。**

让 Codex 起稿，在画布上直接改文字、调布局、试交互。把批注钉在要改的地方，定稿后让 Codex 接着写代码。

[**观看 55 秒主宣传片**](docs/open-design.zh-CN.mp4?raw=true) · [下载最新版 ZIP](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)　·　[安装](#安装到-codex)　·　[本地体验](#本地体验)　·　[English](README.md)　·　[MIT](LICENSE)

</div>

[![从 Claude Design 同题分屏进入 Codex，查看多画板起稿、手动编辑、批注改稿、看板与手机原型播放，最后运行旅行网页](docs/open-design.zh-CN.gif)](docs/open-design.zh-CN.mp4?raw=true)

**喜欢 Claude Design？** 看看在 Codex 里怎么做。从第 13 秒开始，拖动网页标题、修改播放器曲名，再把三张画板对齐。第 25 秒，给按钮批注「只把按钮改成橙色，标题位置别动」。核对改稿后，试用看板和手机原型，最后点开网页里的六天航线。

[40 秒 Claude Design 对标片](docs/claude-design-comparison.zh-CN.mp4?raw=true) · [64 秒完整演示](docs/open-design-full.zh-CN.mp4?raw=true) · [英文主片](docs/open-design.mp4?raw=true) · [试用五张画板](examples/README.md) · [版本记录](https://github.com/ltsg123/open-design/releases) · [反馈问题](https://github.com/ltsg123/open-design/issues)

<sub>开场用本机控件与原创示意稿展示 [Claude Design 工作流](https://academy.claude.com/tutorials/using-claude-design-for-prototypes-and-ux)。Open Design 使用开发版实录，Codex app-server 通过 MCP 读写画板。对话为脚本示意，播放器和行程网页采用本地示例代码，未调用在线模型。发行版功能以更新说明为准。</sub>

## 安装到 Codex

**通过 Codex 安装**　把这段话发给 Codex，完成后重启。也可以手动执行 [Codex CLI 安装命令](docs/cli.md#install)。

> 请帮我安装 Open Design，来源是 GitHub 上的 ltsg123/open-design。按该仓库 docs/cli.md 的说明操作。如果已安装，按当前方式更新，保留本地画稿和配置。遇到同名插件或自定义配置冲突，先告诉我。

**通过 ZIP 安装**　准备 [Node.js 20 或更高版本](https://nodejs.org/)，下载 [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)，解压后在含有安装脚本的目录运行以下命令，再重启 Codex。

```sh
node install-codex.mjs
```

两种方式选一种即可。可用[同一发行页](https://github.com/ltsg123/open-design/releases/latest)的 `SHA256SUMS` 校验安装包。`Source code` 压缩包供开发使用。

**更新 Open Design**　先备份本地画稿和 Codex 配置。插件市场用户按 [CLI 更新步骤](docs/cli.md#update) 操作。ZIP 用户下载新版安装包，解压后重新运行安装脚本。更新后重启 Codex。

## 第一次使用

**界面语言**　从 1.4.0 开始，画布默认跟随宿主或浏览器语言。点击左上角的项目名，在「界面语言」选择简体中文、English 或跟随系统。切换时保留画稿、批注和撤销记录。

[打开设计示例](examples/README.md) · [查看更新说明](docs/releases/v1.5.2.md)

[![Daymark 旅行网站、Petal 音乐播放器和 FLUX 音乐节海报与入场证](docs/examples.png)](examples/README.md)

**Open Design 只负责展示和编辑。** 从 1.3.13 起，连接时不再向所有对话发送设计指令。可以沿用自己的设计系统、参考图和工作流。已有页面可以直接说「把这份 HTML 按原尺寸放到 Open Design，只改标题文字」。画板在独立的浏览器环境中显示，外部图片和字体可能受限，依赖脚本的交互请在播放模式下查看。

**在同一对话里改稿**　启用插件后，可以说「设计一个海岛旅行首页」。对话关联到项目后，选中按钮，接着说「把按钮改成蓝色」，无需重复说「回画布」。Codex 会自行选择工具，未打开画布时可以点名 Open Design。只说「设计」时还需要说明想做什么。

**复制为 SVG**　右键点击元素、多选区域或画板，选择「复制为 SVG」。文字和基本图形尽量保留为可编辑对象。图片和复杂效果可能内嵌为位图，必要时整张选区会转为图片并提示。缺图或含密码输入框时，请先处理再复制。

在 Codex 新对话中输入这段话，试试演示里的工作方式。

> 用 Open Design 做个海岛旅行首页。画上落日和帆船，再加个「查看航线」按钮。

拖动标题，选中按钮，留下批注「只把按钮改成橙色，标题位置别动」，勾选「发送给 AI」并点击「留言并发给 AI」。收到改稿后对比两个版本，确认后再回到 Codex 对话。

> 把定稿做成网页。点击「查看航线」按钮，就能展开六天的行程。

也可以试试演示里的交互看板和手机界面。

> 用 Open Design 做一张音乐数据看板，能切换近 7 天、30 天和 90 天。每次切换都更新播放量和趋势线。旁边再放一张配套的手机播放器，宽 390 像素。

先运行原型试试三个时间范围。回到编辑模式，拖动播放器的歌名，在封面上留下批注「把花瓣换成橙色」。再回到对话中说出下一步。

> 请按批注只改播放器的花瓣，保留我调整过的歌名位置和看板交互。

| 想做什么 | 在画布里怎么做 |
| --- | --- |
| 调整布局 | 拖文字、图片或卡片，拖标题栏移动整张画板，按住空格拖动平移视野 |
| 试配色 | 打开画板的 Tweaks，实时调整设计提供的颜色、间距或主题参数 |
| 和 Codex 继续改 | 选中元素写批注。在支持的宿主里选择「留言并发给 AI」，收到改稿后再确认解决。切换项目时可核对当前对话的关联 |
| 检查与切图 | 在只读副本里量尺寸、看间距，或在画布属性栏预览并导出 0.5× 到 4× 的局部 PNG、JPEG |
| 交付 | 在「分享 → 导出」保存 HTML、1×/2× PNG、原尺寸或按 A4、Letter 分页的 PDF，或「交付选中稿（ZIP）」。交付包只含所选画板当前 HTML 和脚本，外部文件需另备。「完整项目备份（ZIP）」还含隐藏稿、原稿和批注 |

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

[隐私政策](docs/privacy.md) · [使用条款](docs/terms.md) · [使用支持](docs/support.md)

- 画稿默认保存在本机。Codex 可通过 MCP 读取画板内容、选区和批注。模型处理遵循宿主设置，HTML 引用的外部资源可能发起网络请求。
- **没有默认发布地址。** 需要公开链接时，在「分享 → 共享」填写自己的 HTTPS 接口，核对目标后再发布。快照包含各页可见画板的 HTML 和脚本。普通分享可以只导出文件。[自建发布指南](docs/publishing.md)
- 自动更新检查只请求 GitHub 的最新发行信息，可在[开发设置](docs/development.md)中关闭。产品反馈可离线保存为 Markdown。提交到 [GitHub Issues](https://github.com/ltsg123/open-design/issues/new) 的内容公开可见，请先脱敏。

## 参与开发

运行 `npm test` 做完整回归，需要 Chrome 或 Chromium。提交界面改动时，请补上首次创建和重新进入项目时的操作用例。

[开发指南与 MCP 工具](docs/development.md) · [回归用例](docs/画布回归.md) · [安全说明](SECURITY.md) · [MIT 许可](LICENSE)

本项目由 [ltsg123/open-design](https://github.com/ltsg123/open-design) 独立维护，与 [nexu-io/open-design](https://github.com/nexu-io/open-design) 无关联。
