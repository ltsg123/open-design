import { useRef, useState, type MouseEvent } from 'react';
import { Download, X } from 'lucide-react';
import { RELEASE_HOME } from '../utils/releaseInfo';

interface Props {
  version: string;
  prepared: boolean;
  managedByCodex: boolean;
  install?: (version: string) => Promise<void>;
  openInHost?: (url: string) => Promise<boolean>;
}

export function UpdateNotice({ version, prepared, managedByCodex, install, openInHost }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  const [status, setStatus] = useState<'idle' | 'installing' | 'ready' | 'failed'>('idle');
  const [error, setError] = useState('');
  const buttonStyle = 'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#E8F1E9] px-2 text-[12px] font-medium text-[#30543A] hover:bg-[#D9E8DB] active:bg-[#CFDFD1]';

  const ready = prepared || status === 'ready';

  async function prepare() {
    if (!install || status === 'installing' || ready) {
      return;
    }
    setStatus('installing');
    try {
      await install(version);
      setStatus('ready');
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败，请重试。');
      setStatus('failed');
      dialog.current?.showModal();
    }
  }

  async function openDownload(event: MouseEvent<HTMLAnchorElement>) {
    if (!openInHost) return;
    event.preventDefault();
    if (!await openInHost(RELEASE_HOME)) dialog.current?.showModal();
  }

  return <>
    {managedByCodex ? <button type="button" className={buttonStyle} onClick={() => dialog.current?.showModal()}>
      <Download size={13} aria-hidden="true" />有新版 {version}
    </button> : install ? <button type="button" className={buttonStyle} onClick={prepare}
      disabled={status === 'installing' || ready} aria-live="polite"
      title={ready ? '重新启动 Codex 后使用新版画布' : '更新到 Open Design ' + version}>
      <Download size={13} aria-hidden="true" />
      {ready ? '重启 Codex 生效' : status === 'installing' ? '正在更新…' : '立即更新'}
    </button> : <a href={RELEASE_HOME} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
      aria-label={`查看更新，Open Design ${version}`} title={`Open Design ${version} 已发布`}
      onClick={openDownload}
      className={buttonStyle}>
      <Download size={13} aria-hidden="true" /> 查看更新<span className="hidden sm:inline">{version}</span>
    </a>}
    <dialog ref={dialog} aria-labelledby="update-download-title"
      onKeyDown={event => event.stopPropagation()}
      className="m-auto w-[min(380px,calc(100%-24px))] rounded-2xl border border-[#141413]/10 bg-white p-5 text-[#141413] shadow-2xl backdrop:bg-black/20">
      <div className="flex items-center justify-between gap-2">
        <h2 id="update-download-title" className="text-base font-semibold">更新到 {version}</h2>
        <button type="button" aria-label="关闭更新提示" onClick={() => dialog.current?.close()}
          className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#F3F2EC]"><X size={16} /></button>
      </div>
      {managedByCodex ? <p className="mt-3 text-sm">在 Codex 对话里发送「更新 Open Design 插件市场」。</p> : install ? <>
        <p role="alert" className="mt-3 text-sm">{error}</p>
        <button type="button" className={buttonStyle + ' mt-4'} onClick={() => {
          dialog.current?.close();
          void prepare();
        }}>重试更新</button>
      </> : <label className="mt-3 block text-[13px] text-[#5E5D59]">复制下载地址，在浏览器中打开
        <input readOnly value={RELEASE_HOME} onFocus={event => event.target.select()}
          className="mt-2 w-full select-text rounded-lg border border-[#141413]/20 px-2 py-1.5 text-[#141413]" />
      </label>}
    </dialog>
  </>;
}
