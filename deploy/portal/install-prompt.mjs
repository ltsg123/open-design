export function installPrompt() {
  return [
    '请通过 GitHub 安装 Open Design，保留 ~/.design-canvas 下的已有项目。',
    '先检查是否已有同名插件市场或自定义 MCP 配置。如果有冲突，先告诉我如何迁移，不覆盖我的配置。',
    '新安装时运行 codex plugin marketplace add ltsg123/open-design --ref marketplace，再运行 codex plugin add design-canvas@design-canvas。',
    '安装成功后提示我重启 Codex，在新对话里发送「打开 Open Design」。',
  ].join('\n');
}
