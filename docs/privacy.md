# Open Design privacy policy

Effective 14 December 2026 · [Open Design Contributors](https://github.com/ltsg123/open-design) · [Support](support.md) · [中文](#中文)

This policy covers the Open Design desktop plugin maintained at **ltsg123/open-design**. The plugin runs a local process on your computer. You can use the editor without creating an Open Design account. The project maintainers do not operate a cloud workspace for your local boards or collect product analytics through the plugin.

## What the editor handles

| Data | Purpose and recipients | Retention and control |
| --- | --- | --- |
| Project names, HTML, scripts, images, notes, comments and edits | The local process saves and restores projects. Your desktop host and its model may receive tool results including project lists, selected elements, design content, notes and feedback. | Project files, original versions and recent view state can remain on disk until removed. The host handles conversations and tool results under its own policies and your workspace settings. |
| Project and conversation identifiers, selection, viewport, edit counters and timestamps | Local state files associate a conversation with its canvas and synchronize editor views. Conversation identifiers are hashed for state filenames. | State can persist across restarts. The latest view or activity can replace an earlier one. Remove local state with the editor closed. |
| Pending drafts and recovery copies | When a save fails or the page closes, the editor may cache the pending project and its previous state, including HTML and images, in the current tab’s session storage. Conflicting edits can create a separate local project. | The session draft is cleared on successful save or when the browser discards the session. Remove recovery copies separately like other local projects. |
| Local history, review drafts and style sources | Checkpoints include earlier designs and comments. Unsent drafts may be stored in this browser session. Design sources record selected filenames, fingerprints, rules and CSS colors. | Checkpoints remain in the project's history directory until removed. Session storage can be cleared separately. |
| Read-only HTML copies | The file includes the visible artboards’ HTML and scripts. It opens in inspection mode. Playing a prototype can run its scripts. | A recipient can keep the file and read its contents. A saved copy cannot be revoked. |
| Clipboard data, exports and offline reports | Copy and paste use the clipboard. The editor may cache a recent copied selection and a per-project publishing address in local browser storage. Exporting or saving an offline report creates a file on your device. | A cached selection remains until replaced or cleared. Clear a saved address in Share, clear site data in the host, and remove files or clipboard history separately. |
| Optional publication | When you choose Publish, the local server sends a project title and a snapshot of visible artboards across pages, including HTML and scripts, to the HTTPS destination you specify. An optional token goes to that service for the request. Anyone with the link may be able to view it. | No destination is configured by default. The editor does not save the token with the project. The recipient controls retention and removal of the uploaded copy. Clearing an address or deleting a local project does not revoke a published link. |

## Network requests and feedback

- The desktop host processes your requests and tool results. Its privacy settings and retention rules apply even when local files stay on your computer.
- The editor can load remote fonts, and HTML or exported files may request external resources. The relevant providers may receive network information such as IP address, browser details and requested URLs. Review embedded content before opening or sharing it.
- The directory package disables the plugin’s built-in GitHub release check. Other distributions can request the latest public version from GitHub without sending artwork. See [configuration](development.md). Your host may check for updates independently.
- If you open a [GitHub issue](https://github.com/ltsg123/open-design/issues), your GitHub identity, text and attachments may be public. Issues can remain visible after closure. Edit or remove content through GitHub or contact support for help. GitHub and other external providers set their own retention periods. The offline feedback option writes a Markdown file locally.

## Removing data and getting help

Close the editor and its local server before changing stored files. The default data folder is `~/.design-canvas`, or the directory configured by the user. Back up the projects you want to keep. Remove the relevant project folder in `boards/` and its associated state in `state/` if needed. Removing all state also clears conversation associations for other projects. Uninstalling the plugin alone can leave files behind. Review your exports, backups, host history and any copies you shared separately.

For a privacy request, use the [support page](support.md). Ask for a private contact route without posting the underlying data. The maintainers cannot delete files on your device or copies held by another operator.

## 中文

本政策适用于 ltsg123/open-design 维护的 Open Design 桌面插件。编辑器在本机运行，无需注册 Open Design 账号。维护者不提供画稿云存储，插件不向维护者发送产品使用统计。

- 本机保存项目名称、画板 HTML、脚本、图片、初始版本、修改、便签与批注。会话关联、选区、视图、时间和编辑计数用于同步，关联文件名使用经过哈希处理的会话标识。工具可将项目列表、画稿、批注或选区返回给宿主及其模型，对话和工具结果的保存受宿主设置与政策约束。
- 保存失败或离开页面时，编辑器可能在当前标签页的会话存储中暂存待保存的画稿和编辑前的内容，包括 HTML 与图片。保存成功或浏览器清除会话时，暂存内容会被移除。冲突时产生的本机恢复副本作为独立项目保留，需单独移除。
- 项目检查点包含旧稿和批注，保存在项目的 `history` 子目录，需手动清理。未发送批注可能暂存在当前浏览器会话。项目样式来源会记录所选文件名、内容摘要、规则和 CSS 颜色。
- 只读 HTML 副本包含可见画板的 HTML 和脚本。打开时默认检视，切到播放原型时可以执行脚本。接收者可以保存文件和查看源码，发出的文件无法远程撤回。
- 文件通常保留到你主动移除。关闭编辑器和本地服务，先备份需保留的项目，再处理默认目录 `~/.design-canvas` 或自定义目录中的 `boards/` 与 `state/`。清空所有状态会影响其他项目的会话关联。卸载后仍可能留有画稿。导出文件、离线反馈、备份、宿主历史和剪贴板记录需分别处理。
- 编辑器可能在本地存储中保留最近复制的选区及项目发布地址，直至替换或清除。发布地址默认留空，可从分享界面清除。点击发布后，项目标题和各页可见画板的 HTML、脚本会发送到你选择的 HTTPS 服务。可选令牌仅用于该次请求，不随项目保存。持有链接的人可能可以查看，删除和保留期由接收方管理。
- 远程字体、外部资源和版本检查可能向相应提供方传递 IP 地址、浏览器信息和请求网址。目录提交包关闭插件自身的 GitHub 版本检查。其他发行方式可查询公开版本，不附带画稿。
- GitHub 问题中的账号、文字和附件会公开，关闭问题后仍可能可见。外部服务按各自规则保留数据。需要协助时请通过[支持页面](support.md)请求私下联系，不要公开个人资料、密钥或画稿。
