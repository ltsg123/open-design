export const repo = 'https://github.com/ltsg123/open-design';
export const latest = repo + '/releases/latest';
export const zip = latest + '/download/open-design.zip';

export function installPrompt() {
  return [
    '请帮我安装或更新 Open Design。先检查已安装的插件、市场来源和 MCP 配置，保留本地画稿与自定义配置。只使用一种安装方式。',
    '请先阅读 ' + repo + '/blob/main/docs/cli.md 里的安装和更新说明。首次安装请使用 codex plugin marketplace add ltsg123/open-design --ref marketplace，并按指南完成插件安装。',
    '已安装时按当前安装方式更新。通过 ZIP 安装时，从 ' + zip + ' 下载并对照同一发行页的 SHA256SUMS 校验，解压后使用 Node.js 20+ 运行 node install-codex.mjs。',
    '遇到来源不明的同名插件、重复注册或自定义配置冲突，请先说明情况。完成后请提示我重启 Codex，在新对话中发送「打开 Open Design」。',
  ].join('\n');
}
