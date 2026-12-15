import { t } from '../i18n';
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
      setError(err instanceof Error ? err.message : t("Download failed. Try again."));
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
      <Download size={13} aria-hidden="true" />{t("New version")} {version}
    </button> : install ? <button type="button" className={buttonStyle} onClick={prepare}
      disabled={status === 'installing' || ready} aria-live="polite"
      title={ready ? t("Restart Codex to use the new canvas") : t("Update to Open Design ") + version}>
      <Download size={13} aria-hidden="true" />
      {ready ? t("Restart Codex") : status === 'installing' ? t("Updating…") : t("Update now")}
    </button> : <a href={RELEASE_HOME} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
      aria-label={t("View update for Open Design {0}", version)} title={t("Open Design {0} is available", version)}
      onClick={openDownload}
      className={buttonStyle}>
      <Download size={13} aria-hidden="true" /> {t("View update")}<span className="hidden sm:inline">{version}</span>
    </a>}
    <dialog ref={dialog} aria-labelledby="update-download-title"
      onKeyDown={event => event.stopPropagation()}
      className="m-auto w-[min(380px,calc(100%-24px))] rounded-2xl border border-[#141413]/10 bg-white p-5 text-[#141413] shadow-2xl backdrop:bg-black/20">
      <div className="flex items-center justify-between gap-2">
        <h2 id="update-download-title" className="text-base font-semibold">{t("Update to")} {version}</h2>
        <button type="button" aria-label={t("Close update")} onClick={() => dialog.current?.close()}
          className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#F3F2EC]"><X size={16} /></button>
      </div>
      {managedByCodex ? <p className="mt-3 text-sm">{t("In Codex, ask “Update the Open Design plugin marketplace.”")}</p> : install ? <>
        <p role="alert" className="mt-3 text-sm">{error}</p>
        <button type="button" className={buttonStyle + ' mt-4'} onClick={() => {
          dialog.current?.close();
          void prepare();
        }}>{t("Retry update")}</button>
      </> : <label className="mt-3 block text-[13px] text-[#5E5D59]">{t("Copy the download URL and open it in your browser")}
        <input readOnly value={RELEASE_HOME} onFocus={event => event.target.select()}
          className="mt-2 w-full select-text rounded-lg border border-[#141413]/20 px-2 py-1.5 text-[#141413]" />
      </label>}
    </dialog>
  </>;
}
