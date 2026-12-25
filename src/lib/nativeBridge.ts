export interface DongengNativeAPI {
  isNativeApp?: () => boolean;
  shareContent?: (
    targetPackage: string,
    platformLabel: string,
    title: string,
    text: string,
    base64Data: string,
    fileName: string,
    mimeType: string
  ) => void;
  beginShareFile?: (fileName: string) => string;
  appendShareFileChunk?: (sessionId: string, base64Chunk: string) => boolean;
  finishShareFile?: (
    sessionId: string,
    targetPackage: string,
    platformLabel: string,
    title: string,
    text: string,
    mimeType: string
  ) => boolean;
  pickFolder?: () => void;
  getActiveFolder?: () => string;
  openFolder?: (folderName: string) => void;
  saveFileToFolder?: (
    folderName: string,
    fileName: string,
    base64Data: string,
    mimeType: string
  ) => boolean;
  beginSaveFile?: (folderName: string, fileName: string, mimeType: string) => string;
  appendSaveFileChunk?: (sessionId: string, base64Chunk: string) => boolean;
  finishSaveFile?: (sessionId: string) => boolean;
  speakText?: (text: string) => void;
  stopSpeaking?: () => void;
  canSynthesizeTts?: () => boolean;
  synthesizeToWav?: (requestId: string, text: string) => void;
  showToast?: (message: string) => void;
}

declare global {
  interface Window {
    DongengNative?: DongengNativeAPI;
    __onDongengFolderPicked?: (folderName: string, folderUri: string) => void;
    __onDongengTtsSynth?: (requestId: string, dataUrl: string) => void;
  }
}

export function isNativeAndroid(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.DongengNative?.isNativeApp?.() ||
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  );
}

export function getPlatformPackage(platform: string): string {
  switch (platform) {
    case "WhatsApp":
      return "com.whatsapp";
    case "Instagram":
      return "com.instagram.android";
    case "Facebook":
      return "com.facebook.katana";
    case "YouTube":
      return "com.google.android.youtube";
    default:
      return "";
  }
}

// Multiple of 3 bytes (~256 KB) so base64 chunks never introduce mid-stream padding
const CHUNK_SIZE_BYTES = 3 * 87381;

export async function blobToBase64Pure(blob: Blob): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function streamBlobChunks(
  blob: Blob,
  sendChunk: (base64Chunk: string) => boolean
): Promise<boolean> {
  for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE_BYTES) {
    const slice = blob.slice(offset, Math.min(offset + CHUNK_SIZE_BYTES, blob.size));
    const b64 = await blobToBase64Pure(slice);
    if (!sendChunk(b64)) return false;
  }
  return true;
}

export async function nativeShareContent(options: {
  platform: string;
  title: string;
  text: string;
  blob?: Blob | null;
  fileName?: string;
  mimeType?: string;
}): Promise<boolean> {
  const native = window.DongengNative;
  if (!native) return false;
  const pkg = getPlatformPackage(options.platform);

  if (
    options.blob &&
    options.fileName &&
    options.blob.size > CHUNK_SIZE_BYTES &&
    native.beginShareFile &&
    native.appendShareFileChunk &&
    native.finishShareFile
  ) {
    const sessionId = native.beginShareFile(options.fileName);
    if (!sessionId) return false;
    const ok = await streamBlobChunks(options.blob, (chunk) =>
      native.appendShareFileChunk!(sessionId, chunk)
    );
    if (!ok) return false;
    return native.finishShareFile(
      sessionId,
      pkg,
      options.platform,
      options.title,
      options.text,
      options.mimeType || ""
    );
  }

  if (!native.shareContent) return false;
  const b64 = options.blob ? await blobToBase64Pure(options.blob) : "";
  native.shareContent(
    pkg,
    options.platform,
    options.title,
    options.text,
    b64,
    options.fileName || "",
    options.mimeType || ""
  );
  return true;
}

export function nativePickFolder(
  onPicked: (folderName: string, folderUri: string) => void
): boolean {
  if (!window.DongengNative?.pickFolder) return false;
  window.__onDongengFolderPicked = onPicked;
  window.DongengNative.pickFolder();
  return true;
}

export function nativeGetActiveFolder(): string | null {
  if (!window.DongengNative?.getActiveFolder) return null;
  try {
    const val = window.DongengNative.getActiveFolder();
    return val || null;
  } catch {
    return null;
  }
}

export function nativeOpenFolder(folderName: string): boolean {
  if (!window.DongengNative?.openFolder) return false;
  window.DongengNative.openFolder(folderName);
  return true;
}

export async function nativeSaveFile(
  folderName: string,
  fileName: string,
  blob: Blob,
  mimeType: string
): Promise<boolean> {
  const native = window.DongengNative;
  if (!native) return false;

  if (
    blob.size > CHUNK_SIZE_BYTES &&
    native.beginSaveFile &&
    native.appendSaveFileChunk &&
    native.finishSaveFile
  ) {
    const sessionId = native.beginSaveFile(folderName, fileName, mimeType);
    if (!sessionId) return false;
    const ok = await streamBlobChunks(blob, (chunk) =>
      native.appendSaveFileChunk!(sessionId, chunk)
    );
    if (!ok) return false;
    return native.finishSaveFile(sessionId);
  }

  if (!native.saveFileToFolder) return false;
  const b64 = await blobToBase64Pure(blob);
  return native.saveFileToFolder(folderName, fileName, b64, mimeType);
}

export function nativeSpeak(text: string): boolean {
  if (!text?.trim() || !window.DongengNative?.speakText) return false;
  try {
    window.DongengNative.speakText(text.trim());
    return true;
  } catch {
    return false;
  }
}

export function nativeStopSpeak(): void {
  try {
    window.DongengNative?.stopSpeaking?.();
  } catch {
    // ignore
  }
}

export function nativeCanSynthesizeTts(): boolean {
  try {
    return Boolean(
      window.DongengNative?.synthesizeToWav &&
        (window.DongengNative?.canSynthesizeTts ? window.DongengNative.canSynthesizeTts() : true)
    );
  } catch {
    return false;
  }
}

const pendingTtsCallbacks = new Map<string, (dataUrl: string | null) => void>();

export function nativeSynthesizeTtsWav(text: string, timeoutMs = 15000): Promise<string | null> {
  const cleanText = text?.trim();
  if (!cleanText || !nativeCanSynthesizeTts() || !window.DongengNative?.synthesizeToWav) {
    return Promise.resolve(null);
  }

  if (!window.__onDongengTtsSynth) {
    window.__onDongengTtsSynth = (reqId: string, dataUrl: string) => {
      const cb = pendingTtsCallbacks.get(reqId);
      if (cb) {
        pendingTtsCallbacks.delete(reqId);
        cb(dataUrl && dataUrl.startsWith("data:audio/") ? dataUrl : null);
      }
    };
  }

  const reqId = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise<string | null>((resolve) => {
    const timer = window.setTimeout(() => {
      pendingTtsCallbacks.delete(reqId);
      resolve(null);
    }, timeoutMs);

    pendingTtsCallbacks.set(reqId, (dataUrl) => {
      clearTimeout(timer);
      resolve(dataUrl);
    });

    try {
      window.DongengNative!.synthesizeToWav!(reqId, cleanText);
    } catch {
      clearTimeout(timer);
      pendingTtsCallbacks.delete(reqId);
      resolve(null);
    }
  });
}
