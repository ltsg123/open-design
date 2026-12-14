# Open Design · Codex CLI

## Install

首次安装时，在终端依次运行以下命令，再重启 Codex。已安装的用户直接查看 [Update](#update)。

For a new installation, run both commands and restart Codex. If already installed, skip to [Update](#update).

```sh
codex plugin marketplace add ltsg123/open-design --ref marketplace
codex plugin add design-canvas@design-canvas
```

## Update

用 `codex plugin marketplace list` 确认已配置的市场来源可信。更新市场和插件后重启 Codex，打开现有项目即可。请保留本机画稿和自定义配置。

Verify the configured source with `codex plugin marketplace list`. Run both commands, restart Codex and reopen your project. Keep your local projects and custom settings.

```sh
codex plugin marketplace upgrade design-canvas
codex plugin add design-canvas@design-canvas
```

## ZIP

如果使用 ZIP 安装，请下载 [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip)，解压后使用 Node.js 20+ 运行 `node install-codex.mjs`，再重启 Codex。请勿重复注册两种安装方式。

For a ZIP installation, extract the latest [open-design.zip](https://github.com/ltsg123/open-design/releases/latest/download/open-design.zip), run `node install-codex.mjs` with Node.js 20+ and restart Codex. Use one installation method per profile.
