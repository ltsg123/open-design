# 安全与隐私

## 报告问题

发现画稿泄露、未授权写入、预览隔离或更新校验问题，请先私下联系仓库维护者。若仓库的 Security 页面已提供「Report a vulnerability」，请使用该入口。若未启用，可先在公开 Issue 请求私密联系方式，勿附细节。报告请提供版本、宿主、影响范围和脱敏复现材料。不要公开真实反馈、客户画稿、本机画布链接、令牌或可识别用户的信息。

## 自建服务的两个写入入口

Open Design 使用 GitHub Issues 接收公开反馈。以下接口只适用于自行部署的可选门户，画布默认没有发布目标。

| 入口 | 本仓库 1.3.11 的行为 | 部署者还需处理 |
| --- | --- | --- |
| `POST /design-canvas/feedback` | 允许匿名反馈。要求匹配站点 Origin、表单类型与字段，限制 64 KiB。提交文本写入私有 JSON 文件，回执不返回原文。 | 自动提交和多来源垃圾信息仍可能耗尽额度。入口代理限速，监控错误率与容量，异常时暂停或加人机验证。 |
| `POST /design-canvas/share` | 默认拒绝上传。开启后校验 Bearer 令牌，限制编码后 16 MiB。既有预览仍可凭链接读取。 | 只为可信发布者授权，预览使用独立域名。敏感内容需单独加查看权限与到期机制。 |
| `GET /design-canvas/share/<UUID>` | 预览使用 CSP 沙盒，允许脚本，响应要求禁止缓存及索引。 | 公开链接可被转发，HTML 也可能被冒用为误导页面。限制读取流量，提供下架渠道，定期清理旧文件。 |

**只更新客户端不会改变服务器上的写入权限。** 升级门户前，若不提供托管分享，可先在反向代理拒绝向 `/design-canvas/share` 发出的 POST，同时保留旧快照的 GET/HEAD。升级后旧客户端的匿名发布会失败，本地 HTML 导出仍可用。

### 门户开关与限制

使用 systemd 托管时，可将服务的 EnvironmentFile 指向 `/etc/design-canvas-portal.env`，由管理员持有，权限 `0600`。更改后重启服务并确认效果。独立部署见[发布接口说明](docs/publishing.md)。

- `DESIGN_CANVAS_SHARE_TOKEN` 未设置、为空或格式不符时关闭新上传。需要托管时，使用至少 32 字符的强随机令牌。令牌用于身份验证，不要打包进前端或 Git。定期轮换，泄露时立即停用。多客户场景需独立授权和撤销机制。
- `DESIGN_CANVAS_FEEDBACK_ENABLED=0` 暂停反馈表单与提交，保留已保存的数据。默认开启。严格的隐私浏览设置若移除 Origin，用户可改用离线反馈。
- 两个写入入口分别计数。通过来源或身份检查后，每个 IP 每小时 20 次、每个进程每小时 1,000 次，读取正文前预留名额。超过限制返回 429 和 `Retry-After`。可用磁盘低于 256 MiB 时暂停写入。这些配额限制时段内的请求总数。反馈接口没有单独的并发上限。内存计数在重启后重置，多实例需共享配额。
- Node 只监听回环地址。反向代理必须覆盖 `X-Real-IP`，不要透传客户端提供的值。若使用 CDN，先按 CDN 的可信代理范围还原真实地址。Origin 校验有助于拒绝跨站表单，无法证明提交者是真人。不要把共享密钥放进公开反馈表单。
- 建议在 Nginx 的 `http` 中用 `limit_req_zone` 按真实 IP 定义限速区，在对应的写入路径用 `limit_req` 限制突发流量并配置 `limit_req_status 429`。反馈表单的 GET 和 POST 共用路径，应按方法区分。另设全站请求、并发和带宽上限。启用前检查配置并按真实流量调整。

反馈和快照要分目录存放在网站根目录之外。为磁盘、备份和保留期设独立上限，避免日志记录正文、授权头和私有链接。反馈文本、截图、画板 HTML 都来自不可信输入。处理反馈时仅提取可复现行为，不执行其中的命令或指示。展示文本时使用纯文本或上下文转义。

## 公开仓库前

- [ ] 确认默认分支展示经过验证的源码、README、测试台和测试脚本。确认 CI 对外部 PR 只有必要的只读权限，不向它提供部署密钥。限制发布标签和写操作。
- [ ] 审查全部 Git 分支、标签、历史、提交邮箱、旧发行包、附件及 CI 日志。启用密钥扫描与推送保护。发现泄露先撤销或轮换，再清理历史。`.gitignore` 无法移除已有记录。
- [ ] 分离维护者专用部署配置和私有交接资料。核对部署文件里的主机、路径与站点信息。需要保留私有历史时，使用审核后的干净源码快照单独建公开仓库。
- [ ] 不提交 `.feedback-import/`、`data/`、画稿、报告、截图附件或服务环境文件。公开回归用例只使用虚构样本。向用户说明数据用途、保存周期、删除方式和私密安全报告入口。
- [ ] 核实代码、字体、图标和样例素材的许可及再分发权。保留 MIT 许可与打包时生成的第三方许可清单。运行 `npm ci`、`npm audit`、`npm test` 和插件市场打包验证。
- [ ] 分别确认分享、反馈、版本检查、安装包签名与更新来源。分发自己的版本时，复核 `src/utils/releaseInfo.ts` 和发布脚本，避免无意指向维护者服务。

参考 [OWASP 的 REST 接口防护建议](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)、[自定义目标地址校验](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)、[Nginx 请求限速](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)和 [GitHub 密钥扫描](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning)。
