const button = document.getElementById('copy-install');
const text = document.getElementById('install-prompt');
const status = document.getElementById('copy-status');
button.hidden = false;
button.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(text.value);
    status.textContent = '已复制，粘贴到 Codex 对话即可。';
  } catch {
    document.getElementById('prompt-details').open = true;
    text.focus();
    text.select();
    status.textContent = '安装说明已选中，请手动复制。';
  }
});
