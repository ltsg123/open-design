# 给 Open Design 配置发布服务

适用于 1.3.11 起的源码和插件。只想把设计交给对方时，可点「分享 → 保存 HTML 副本」。需要可访问的链接时，由客户指定接收快照的服务。Open Design Lab 仅模拟这个过程。

## 在画布中使用

<img src="publish-dialog.png" width="430" alt="海岛漫游项目的共享弹窗，显示 2 个可见画板，发布地址和令牌都为空，发布按钮不可用">

1. 打开「分享 → 共享」。填写完整接口，例如 `https://preview.example.com/design-canvas/share`。这是示例域名。实际地址由服务管理员提供。
2. 选填「保存地址」。地址只保存在当前浏览器来源、当前项目下。端口或宿主变化时可能需要重填。不保存时，关掉面板会丢弃修改。点「清除地址」可删除已保存值。
3. 对方要求授权时，填写专用于发布的令牌，不要填服务器密码、SSH 密钥或云平台密钥。令牌经宿主传给本机 MCP 服务，随后以 Bearer 方式发送。修改地址、提交或关闭面板时清空。请确认宿主和代理不会记录工具参数、请求正文或授权头。
4. 检查页面内容、目标域名，点击「发布并复制公开链接」。每次生成独立的快照，后续改稿不会同步。链接可被转发，服务管理员负责查看权限、过期和撤销。

## 接入已有后端

| 请求项 | 约定 |
| --- | --- |
| 目标 | 完整 HTTPS URL，使用公网域名。禁止 IP 地址、内网解析结果、用户名、密码、查询参数与片段。客户端不跟随重定向。 |
| 方法 | `POST`，由本机 Node.js 服务发出，无需开放浏览器跨域访问 |
| 请求头 | `Content-Type: application/x-www-form-urlencoded`，可选 `Authorization: Bearer <token>` |
| 表单字段 | `title` 是项目标题，`html` 是快照页面，包含所有页可见画板的源代码。示例门户限制标题 200 字符。 |
| 边界 | 编码后请求体最多 16 MiB，响应最多 64 KiB，超时 20 秒 |
| 成功 | HTTP 2xx，JSON 中的 `url` 为与发布接口同源的完整 HTTPS 链接，不带账号、参数或片段。也可只返回 `id`，为 UUID v4，客户端在接口路径后追加 `/<id>`。 |
| 失败 | 401 或 403 检查授权与开关，413 缩减画板内容，429 稍后重试。连接失败时先检查 DNS、证书与代理。 |

成功响应示例

```json
{"url":"https://preview.example.com/view/8d41a977"}
```

若返回错误，服务可能已保存请求内容。重试前可向管理员确认。画布不自动重发，也不会回退到其他站点。

## 单独运行仓库里的预览后端

`deploy/portal` 包含可选的预览和反馈服务。自建预览只需暴露下面列出的两个路径。

在独立的预览域名上配置 HTTPS。以非特权账号在源码根目录执行下列准备步骤，目录应在网站根目录之外。下例使用 Bash 和 Node.js 20.6+，首次运行创建新目录，重启时应复用原目录。

```bash
set -e
umask 077
ROOT="$HOME/design-canvas-preview"
mkdir "$ROOT"
mkdir "$ROOT"/{app,releases,reports,shares}
cp deploy/portal/{portal.mjs,marketplace-http.mjs,install-prompt.mjs,copy-install.js,style.css} "$ROOT/app/"
cp plugin/assets/logo.svg "$ROOT/app/"
```

在 `$ROOT/portal.env` 写入以下配置。把域名和绝对路径换成自己的值。用 `openssl rand -hex 32` 生成独立的随机令牌，填入最后一行并将文件权限设为 `0600`。令牌留空或格式不符时服务只读。

```dotenv
PUBLIC_ORIGIN=https://preview.example.com
PORT=18743
RELEASE_DIR=/absolute/path/design-canvas-preview/releases
REPORT_DIR=/absolute/path/design-canvas-preview/reports
SHARE_DIR=/absolute/path/design-canvas-preview/shares
DESIGN_CANVAS_FEEDBACK_ENABLED=0
DESIGN_CANVAS_SHARE_TOKEN=
```

```bash
chmod 600 "$ROOT/portal.env"
node --env-file="$ROOT/portal.env" "$ROOT/app/portal.mjs"
```

服务只监听 `127.0.0.1`。在反向代理中仅转发 `POST /design-canvas/share` 和 `GET/HEAD /design-canvas/share/<UUID>`，覆盖 `X-Real-IP`，保留授权头。写入路由限制请求大小为 16 MiB，入口做限流，禁止记录令牌和正文。只部署预览时，无需市场仓库或版本文件。用一份无敏感内容的样稿验证授权、查看和撤回流程。

**运维边界**  示例门户适用于单个可信团队。发布令牌只限制写入，读取依靠链接，默认没有用户登录或自动过期。多人或多客户服务应另加独立凭据、读权限、存储配额和到期清理。撤回时由管理员移除相应 `SHARE_DIR/<UUID>.html`，同时处理代理缓存。下载过的副本和旧版缓存可能仍可访问。

详见[安全说明](../SECURITY.md)。离线验证接口时运行 `npm run test:publish` 和 `node scripts/test-portal.mjs`。
