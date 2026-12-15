import { getLanguage } from './i18n';

// Older local servers return Chinese diagnostics. Translate known messages only,
// never arbitrary project content, filenames or errors from custom endpoints.
const english: Record<string, string> = {
  '请填写有效的公网 HTTPS 发布地址': 'Enter a valid public HTTPS endpoint.',
  '发布令牌格式无效': 'Invalid publishing token.',
  '预览内容超过分享大小上限': 'This preview exceeds the sharing size limit.',
  '无法连接发布服务，请检查公网地址与 HTTPS 证书': 'Cannot reach the publishing service. Check the address and HTTPS certificate.',
  '无发布权限，请检查令牌或联系服务管理员': 'Access denied. Check the token or contact the service administrator.',
  '发布过于频繁，请稍后再试': 'Too many requests. Try again later.',
  '发布失败，请检查接口地址和服务状态': 'Publishing failed. Check the endpoint and service status.',
  '发布服务未返回有效的同源预览链接': 'The service did not return a valid preview link on the same origin.',
  '未找到 Chrome、Chromium 或 Edge，无法渲染 PNG/PDF/SVG。可以通过 CHROME_PATH 指定浏览器路径。': 'PNG, PDF and SVG need Chrome, Chromium or Edge. Set CHROME_PATH to your browser executable.',
  'Chrome renderer 启动超时': 'Chrome timed out while starting.',
  '未能载入画板': 'Could not load the artboard.',
  '画板加载超时': 'The artboard timed out while loading.',
  '无法渲染画板': 'Could not render the artboard.',
  '画板过大，请使用 PNG 1× 或 PDF 导出': 'This artboard is too large. Export at PNG 1× or use PDF.',
  '所选元素不存在，请重新选择': 'The element no longer exists. Select it again.',
  '所选元素没有可导出的尺寸': 'The selection has no exportable dimensions.',
  '所选内容无法转换为矢量图，请使用 Copy as PNG': 'Cannot convert this selection to a vector. Use Copy as PNG.',
  '文件超过 128 MB，请分开导出画板': 'This file exceeds 128 MB. Export the artboards separately.',
  '同名导出文件过多，请更改名称': 'Too many files have this name. Choose another name.',
  '复制内容过大，请使用文件导出': 'This selection is too large to copy. Export a file instead.',
  '页面不存在': 'Page not found.',
  '部分画板已移动或删除，请重新选择': 'Some artboards were moved or deleted. Select them again.',
  '当前页面没有可导出的画板': 'No artboards to export on this page.',
  '批量导出失败': 'Batch export failed.',
  '请先使用 Open Design 安装包启用画布内更新。': 'Install Open Design from the ZIP to enable in-app updates.',
  '安装包更新公钥无效。': 'Invalid update public key.',
  '下载地址不属于 GitHub Release 资源。': 'The download is not a GitHub release asset.',
  '暂时无法下载新版画布。': 'Could not download the update. Try again later.',
  '更新文件超出预期大小。': 'The update is larger than expected.',
  '请选择比当前画布更新的稳定版本。': 'Choose a newer stable version.',
  '已安装更高版本的 Open Design。': 'A newer version of Open Design is already installed.',
  '更新清单无效。': 'Invalid update manifest.',
  '更新签名校验失败。': 'Update signature verification failed.',
  '更新安装包校验失败。': 'Update package verification failed.',
  '请通过 Codex 插件市场更新 Open Design。': 'Update Open Design through the Codex plugin marketplace.',
  '版本信息已变更，请重新检查更新。': 'Version details have changed. Check for updates again.',
  '更新失败，请重试。': 'Update failed. Try again.',
  '没有可发布的画板': 'No artboards to publish.',
  '发布失败': 'Publishing failed.',
  '反馈内容须在 1 到 8192 字以内': 'Feedback must contain 1 to 8192 characters.',
  '反馈文件保存失败': 'Could not save feedback.',
};

export function serviceMessage(value?: string) {
  if (!value || getLanguage() !== 'en') return value;
  return Object.hasOwn(english, value) ? english[value] : value.replace(/^导出 (png|svg|pdf|html|html-zip) 失败$/, 'Export failed ($1)');
}
