import type { App } from '@modelcontextprotocol/ext-apps/app-with-deps';

type SaveWindow = Window & { showSaveFilePicker?: (opts: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle> };

/** Open the chooser within the click gesture; render only after the destination is chosen. */
export async function downloadFile(name: string, type: string, makeBlob: () => Promise<Blob>, host: App | null) {
  if (host) {
    const blob = await makeBlob();
    const b64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const answer = await host.downloadFile({ contents: [{ type: 'resource', resource: {
      uri: 'file:///' + encodeURIComponent(name), mimeType: type, blob: b64,
    } }] });
    return !answer.isError;
  }
  const picker = (window as SaveWindow).showSaveFilePicker;
  let handle: FileSystemFileHandle | undefined;
  if (picker) {
    try {
      handle = await picker.call(window, { suggestedName: name, types: [{
        description: name.slice(name.lastIndexOf('.') + 1).toUpperCase(),
        accept: { [type]: [name.slice(name.lastIndexOf('.'))] },
      }] });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      if (!(error instanceof DOMException && ['SecurityError', 'NotAllowedError'].includes(error.name))) throw error;
    }
  }
  const blob = await makeBlob();
  if (handle) {
    const stream = await handle.createWritable();
    try { await stream.write(blob); await stream.close(); }
    catch (error) { await stream.abort().catch(() => {}); throw error; }
  } else {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return true;
}
