import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, Download, X } from 'lucide-react';
import { feedbackUrl } from '../utils/feedback';
import { RELEASE_VERSION } from '../utils/releaseInfo';

interface Props {
  open: boolean;
  onClose: () => void;
  openInHost?: (url: string) => Promise<boolean>;
  saveMarkdown: (details: string) => Promise<boolean>;
}

export function FeedbackDialog({ open, onClose, openInHost, saveMarkdown }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState('');
  const [offline, setOffline] = useState(false);
  const [showAddress, setShowAddress] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    else if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  async function openForm(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!openInHost) return;
    event.preventDefault();
    if (!(await openInHost(feedbackUrl.href))) setShowAddress(true);
  }

  async function save() {
    setSaving(true);
    try {
      if (await saveMarkdown(details)) {
        setStatus('已导出，请把 Markdown 文件发给插件分享人。');
      } else {
        setStatus('文件尚未保存，可重试或复制反馈文字。');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="feedback-title" onClose={onClose}
      onKeyDown={event => event.stopPropagation()} onPaste={event => event.stopPropagation()}
      className="m-auto w-[min(380px,calc(100%-24px))] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-[#141413]/10 bg-white p-5 text-[#141413] shadow-2xl backdrop:bg-black/20">
      <div className="flex items-center justify-between gap-2">
        <h2 id="feedback-title" className="text-base font-semibold">反馈问题</h2>
        <button type="button" aria-label="关闭反馈" onClick={onClose} className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-[#5E5D59] hover:bg-[#F3F2EC]"><X size={16} /></button>
      </div>
      <p className="mt-1 text-xs text-[#5E5D59]">Open Design v{RELEASE_VERSION}</p>
      <p className="mt-2 text-[13px] leading-relaxed text-[#5E5D59]">GitHub Issue 会公开显示。请勿提交私人画稿、密钥或客户资料，也可以只保存离线反馈。</p>
      <a href={feedbackUrl.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={openForm}
        className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#141413] px-3.5 text-[13px] font-medium text-white hover:bg-[#30302D] active:bg-black">
        在 GitHub 反馈 <ArrowUpRight size={15} />
      </a>
      {showAddress && <label className="mt-3 block text-xs text-[#5E5D59]">
        复制地址，在浏览器打开 GitHub Issues
        <input readOnly value={feedbackUrl.href} onFocus={event => event.target.select()}
          className="mt-1 w-full rounded-md border px-2 py-1.5 text-[#141413]" />
      </label>}
      <div className="mt-5 border-t border-[#141413]/10 pt-3">
        <button type="button" aria-expanded={offline} aria-controls="offline-feedback" onClick={() => setOffline(!offline)}
          className="flex w-full cursor-pointer items-center justify-between py-1 text-[13px] font-medium text-[#5E5D59] hover:text-[#141413]">
          离线反馈 <ChevronDown size={15} className={offline ? 'rotate-180' : ''} />
        </button>
        {offline && <div id="offline-feedback" className="pt-2">
          <label className="block text-[12px] text-[#5E5D59]">问题或建议
            <textarea value={details} maxLength={8192} rows={4} placeholder="你做了什么？看到了什么？希望怎样改进？"
              onChange={event => { setDetails(event.target.value); setStatus(''); }}
              className="mt-1.5 block w-full resize-y rounded-lg border border-[#141413]/20 p-2.5 text-[13px] leading-relaxed text-[#141413] focus:outline-[#527FB0]" />
          </label>
          <button type="button" disabled={saving || !details.trim()} onClick={save}
            className="mt-3 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium enabled:hover:bg-[#F3F2EC] disabled:cursor-default disabled:opacity-45">
            <Download size={14} /> 保存 Markdown
          </button>
          <p role="status" className="mt-2 text-[12px] leading-relaxed text-[#5E5D59]">{status || '保存文件后，可发给插件分享人。'}</p>
        </div>}
      </div>
    </dialog>
  );
}
