export const repo = 'https://github.com/ltsg123/open-design';
export const latest = repo + '/releases/latest';
export const zip = latest + '/download/open-design.zip';

export function installPrompt() {
  return [
    '请帮我安装或升级 Open Design。先检查 codex plugin marketplace list、已装插件和 MCP 配置，保留 ~/.design-canvas 下的所有项目与批注。以下方式只选一种。',
    '已有官方 design-canvas 市场时，沿用原来源，运行 codex plugin marketplace upgrade design-canvas，再运行 codex plugin add design-canvas@design-canvas。',
    '如果是旧版独立安装器，先备份 Codex 配置，从 ' + zip + ' 下载 ZIP，和同一版 GitHub Release 的 SHA256SUMS 核验一致后解压，用 Node.js 20+ 运行 node install-codex.mjs 原地升级。',
    '新安装时运行 codex plugin marketplace add ltsg123/open-design --ref marketplace，再运行 codex plugin add design-canvas@design-canvas。',
    '遇到来源不明的同名市场、自定义配置或重复注册，请停下并说明冲突。不要删除项目或覆盖自定义配置。完成后请提示我重启 Codex，在新对话里发送「打开 Open Design」。',
  ].join('\n');
}
