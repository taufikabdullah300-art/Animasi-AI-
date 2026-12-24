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
  pickFolder?: () => void;
  getActiveFolder?: () => string;
  openFolder?: (folderName: string) => void;
  saveFileToFolder?: (
    folderName: string,
    fileName: string,
    base64Data: string,
    mimeType: string
  ) => boolean;
  showToast?: (message: string) => void;
}

declare global {
  interface Window {
    DongengNative?: DongengNativeAPI;
    __onDongengFolderPicked?: (folderName: string, folderUri: string) => void;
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

export async function nativeShareContent(options: {
  platform: string;
  title: string;
  text: string;
  blob?: Blob | null;
  fileName?: string;
  mimeType?: string;
}): Promise<boolean> {
  if (!window.DongengNative?.shareContent) return false;
  const pkg = getPlatformPackage(options.platform);
  const b64 = options.blob ? await blobToBase64Pure(options.blob) : "";
  window.DongengNative.shareContent(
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
  if (!window.DongengNative?.saveFileToFolder) return false;
  const b64 = await blobToBase64Pure(blob);
  return window.DongengNative.saveFileToFolder(folderName, fileName, b64, mimeType);
}
