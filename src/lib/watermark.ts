import { WatermarkColor, WatermarkPosition, WatermarkSettings, WatermarkSize } from "../types";

const WATERMARK_STORAGE_KEY = "dongeng_ai_watermark_settings_v1";

export const DEFAULT_WATERMARK_SETTINGS: WatermarkSettings = {
  enabled: true,
  text: "DongengMiko",
  position: "bottom-right",
  size: "medium",
  opacity: 60,
  color: "white",
  showBackground: true,
};

export const WATERMARK_POSITIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: "bottom-right", label: "Kanan Bawah" },
  { id: "bottom-left", label: "Kiri Bawah" },
  { id: "top-right", label: "Kanan Atas" },
  { id: "top-left", label: "Kiri Atas" },
  { id: "bottom-center", label: "Tengah Bawah" },
];

export const WATERMARK_SIZES: Array<{ id: WatermarkSize; label: string }> = [
  { id: "small", label: "Kecil" },
  { id: "medium", label: "Sedang" },
  { id: "large", label: "Besar" },
];

export const WATERMARK_COLORS: Array<{ id: WatermarkColor; label: string; hex: string }> = [
  { id: "white", label: "Putih", hex: "#FFFFFF" },
  { id: "yellow", label: "Kuning", hex: "#FFC93D" },
  { id: "black", label: "Hitam", hex: "#1F160E" },
];

export function loadWatermarkSettings(): WatermarkSettings {
  try {
    const raw = localStorage.getItem(WATERMARK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WATERMARK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<WatermarkSettings>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
      text:
        typeof parsed.text === "string" && parsed.text.trim().length > 0
          ? parsed.text.trim()
          : DEFAULT_WATERMARK_SETTINGS.text,
      position:
        parsed.position && WATERMARK_POSITIONS.some((p) => p.id === parsed.position)
          ? parsed.position
          : DEFAULT_WATERMARK_SETTINGS.position,
      size:
        parsed.size && WATERMARK_SIZES.some((s) => s.id === parsed.size)
          ? parsed.size
          : DEFAULT_WATERMARK_SETTINGS.size,
      opacity:
        typeof parsed.opacity === "number" && Number.isFinite(parsed.opacity)
          ? Math.max(20, Math.min(100, Math.round(parsed.opacity)))
          : DEFAULT_WATERMARK_SETTINGS.opacity,
      color:
        parsed.color && WATERMARK_COLORS.some((c) => c.id === parsed.color)
          ? parsed.color
          : DEFAULT_WATERMARK_SETTINGS.color,
      showBackground:
        typeof parsed.showBackground === "boolean"
          ? parsed.showBackground
          : DEFAULT_WATERMARK_SETTINGS.showBackground,
    };
  } catch {
    return { ...DEFAULT_WATERMARK_SETTINGS };
  }
}

export function saveWatermarkSettings(settings: WatermarkSettings): WatermarkSettings {
  const normalized: WatermarkSettings = {
    enabled: settings.enabled,
    text: settings.text.trim() || DEFAULT_WATERMARK_SETTINGS.text,
    position: settings.position,
    size: settings.size,
    opacity: Math.max(20, Math.min(100, Math.round(settings.opacity))),
    color: settings.color,
    showBackground: settings.showBackground,
  };
  try {
    localStorage.setItem(WATERMARK_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getWatermarkTextHex(color: WatermarkColor): string {
  if (color === "yellow") return "#FFC93D";
  if (color === "black") return "#1F160E";
  return "#FFFFFF";
}

export function getWatermarkPositionClasses(
  position: WatermarkPosition,
  reserveSubtitle = false
): string {
  const bottomClass = reserveSubtitle ? "bottom-[88px] sm:bottom-[104px]" : "bottom-2.5 sm:bottom-3";
  switch (position) {
    case "top-left":
      return "top-2.5 sm:top-3 left-2.5 sm:left-3";
    case "top-right":
      return "top-2.5 sm:top-3 right-2.5 sm:right-3";
    case "bottom-left":
      return `${bottomClass} left-2.5 sm:left-3`;
    case "bottom-center":
      return `${bottomClass} left-1/2 -translate-x-1/2`;
    case "bottom-right":
    default:
      return `${bottomClass} right-2.5 sm:right-3`;
  }
}

export function getWatermarkFontClass(size: WatermarkSize, compact = false): string {
  if (compact) {
    if (size === "small") return "text-[9px] px-1.5 py-0.5";
    if (size === "large") return "text-[12px] px-2.5 py-1";
    return "text-[10.5px] px-2 py-0.5";
  }
  if (size === "small") return "text-[11px] sm:text-[12px] px-2 py-0.5";
  if (size === "large") return "text-[15px] sm:text-[17px] px-3.5 py-1.5";
  return "text-[13px] sm:text-[14px] px-2.5 py-1";
}

/**
 * Draw permanent watermark directly onto a canvas (for MP4 frames & exported JPGs).
 * Keeps clear of subtitles when `reserveSubtitleBottomPx` > 0.
 */
export function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings?: WatermarkSettings | null,
  options?: { reserveSubtitleBottomPx?: number; sidePadPx?: number; topPadPx?: number }
): void {
  if (!settings || !settings.enabled) return;
  const text = (settings.text || DEFAULT_WATERMARK_SETTINGS.text).trim();
  if (!text) return;

  const sizeFactor =
    settings.size === "small" ? 0.024 : settings.size === "large" ? 0.042 : 0.032;
  const fontSize = Math.max(13, Math.min(48, Math.round(Math.min(width, height) * sizeFactor)));
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.34);
  const sidePad = options?.sidePadPx ?? Math.round(width * 0.03);
  const topPad = options?.topPadPx ?? Math.round(height * 0.03);
  const bottomMargin = Math.max(
    Math.round(height * 0.03),
    options?.reserveSubtitleBottomPx ?? 0
  );

  ctx.save();
  ctx.font = `800 ${fontSize}px Nunito, sans-serif`;
  const textWidth = ctx.measureText(text).width;
  const maxBoxW = Math.max(80, width - sidePad * 2);
  const boxW = Math.min(maxBoxW, Math.ceil(textWidth + padX * 2));
  const boxH = Math.ceil(fontSize * 1.2 + padY * 2);

  let x = width - sidePad - boxW;
  let y = height - bottomMargin - boxH;

  switch (settings.position) {
    case "top-left":
      x = sidePad;
      y = topPad;
      break;
    case "top-right":
      x = width - sidePad - boxW;
      y = topPad;
      break;
    case "bottom-left":
      x = sidePad;
      y = height - bottomMargin - boxH;
      break;
    case "bottom-center":
      x = Math.round((width - boxW) / 2);
      y = height - bottomMargin - boxH;
      break;
    case "bottom-right":
    default:
      x = width - sidePad - boxW;
      y = height - bottomMargin - boxH;
      break;
  }

  x = Math.max(4, Math.min(width - boxW - 4, x));
  y = Math.max(4, Math.min(height - boxH - 4, y));

  const alpha = Math.max(0.2, Math.min(1, settings.opacity / 100));
  ctx.globalAlpha = alpha;

  if (settings.showBackground) {
    ctx.fillStyle =
      settings.color === "black" ? "rgba(255, 255, 255, 0.72)" : "rgba(24, 17, 42, 0.62)";
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, Math.round(boxH / 2));
    ctx.fill();
  }

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = getWatermarkTextHex(settings.color);
  if (!settings.showBackground) {
    ctx.shadowColor =
      settings.color === "black" ? "rgba(255,255,255,0.65)" : "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 1;
  }
  ctx.fillText(text, x + boxW / 2, y + boxH / 2 + 1, Math.max(40, boxW - padX * 1.4));
  ctx.restore();
}

export async function renderWatermarkedJpegBlob(
  dataUrlOrUrl: string,
  settings?: WatermarkSettings | null,
  quality = 0.9
): Promise<Blob> {
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1280;
      canvas.height = img.naturalHeight || 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas tidak tersedia"));
        return;
      }
      ctx.fillStyle = "#FFF8EC";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      drawWatermarkOnCanvas(ctx, canvas.width, canvas.height, settings);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Gagal mengonversi gambar JPG"));
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => reject(new Error("Gagal memuat gambar"));
    img.src = dataUrlOrUrl;
  });
}

export interface ExportVideoWatermarkResult {
  blob: Blob;
  ext: "mp4" | "webm";
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
}

function pickSupportedVideoMimeType(): { mimeType: string; ext: "mp4" | "webm" } {
  const candidates: Array<{ mimeType: string; ext: "mp4" | "webm" }> = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    }
  }
  return { mimeType: "video/webm", ext: "webm" };
}

/**
 * Burn a permanent watermark onto an uploaded video (.mp4 / video/*) entirely on-device.
 * Keeps original audio when supported by the browser/WebView.
 */
export async function exportVideoWithWatermark(options: {
  file: File;
  settings: WatermarkSettings;
  onProgress?: (percent: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<ExportVideoWatermarkResult> {
  const { file, settings, onProgress, signal } = options;
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Perangkat ini belum mendukung proses ekspor video otomatis.");
  }
  if (signal?.aborted) {
    throw new Error("Proses dibatalkan.");
  }

  onProgress?.(2, "Membaca video yang dipilih...");
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = objectUrl;
  video.preload = "auto";
  video.playsInline = true;
  video.crossOrigin = "anonymous";

  let audioCtx: AudioContext | null = null;
  let canvasStream: MediaStream | null = null;
  let combinedStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let rvfcHandle: number | null = null;
  let rafHandle: number | null = null;

  const cleanup = () => {
    try {
      if (rvfcHandle !== null && "cancelVideoFrameCallback" in video) {
        (video as HTMLVideoElement & { cancelVideoFrameCallback: (id: number) => void }).cancelVideoFrameCallback(rvfcHandle);
      }
    } catch {
      // ignore
    }
    if (rafHandle !== null) {
      cancelAnimationFrame(rafHandle);
      rafHandle = null;
    }
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch {
      // ignore
    }
    combinedStream?.getTracks().forEach((t) => t.stop());
    canvasStream?.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => undefined);
    URL.revokeObjectURL(objectUrl);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onErr);
        reject(new Error("Video tidak dapat dibuka. Pastikan format file adalah MP4 yang valid."));
      };
      video.addEventListener("loadedmetadata", onLoaded);
      video.addEventListener("error", onErr);
    });

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    // Ensure even dimensions for H.264/MP4 compatibility
    const targetW = Math.max(2, Math.floor((srcW * scale) / 2) * 2);
    const targetH = Math.max(2, Math.floor((srcH * scale) / 2) * 2);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas tidak tersedia pada perangkat ini.");
    }

    const drawCurrentFrame = () => {
      ctx.drawImage(video, 0, 0, targetW, targetH);
      drawWatermarkOnCanvas(ctx, targetW, targetH, settings);
    };

    // Draw initial frame so stream starts with clean video frame
    drawCurrentFrame();
    canvasStream = canvas.captureStream(30);
    combinedStream = new MediaStream();
    for (const vt of canvasStream.getVideoTracks()) {
      combinedStream.addTrack(vt);
    }

    // Try attaching original audio cleanly without playing loudly through speakers
    let attachedAudio = false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        for (const at of dest.stream.getAudioTracks()) {
          combinedStream.addTrack(at);
        }
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => undefined);
        }
        attachedAudio = dest.stream.getAudioTracks().length > 0;
      }
    } catch {
      // Fallback to captureStream below
    }

    if (!attachedAudio) {
      try {
        const capVideo = video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        };
        const vStream = capVideo.captureStream?.() || capVideo.mozCaptureStream?.();
        const audioTracks = vStream?.getAudioTracks() || [];
        if (audioTracks.length > 0) {
          for (const at of audioTracks) {
            combinedStream.addTrack(at);
          }
          attachedAudio = true;
        }
      } catch {
        // Proceed without audio if browser restricts audio capture
      }
    }

    if (!attachedAudio) {
      video.muted = true;
    }

    const { mimeType, ext } = pickSupportedVideoMimeType();
    const chunks: Blob[] = [];
    const targetBitrate = targetW * targetH > 900_000 ? 4_500_000 : 2_800_000;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: targetBitrate,
      });
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    const stoppedPromise = new Promise<void>((resolve, reject) => {
      recorder!.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };
      recorder!.onerror = () => reject(new Error("Gagal merekam video ber-watermark."));
      recorder!.onstop = () => resolve();
    });

    const onAbort = () => {
      try {
        video.pause();
        if (recorder && recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    onProgress?.(5, "Menempel watermark ke video...");
    video.currentTime = 0;
    recorder.start(250);

    const hasRvfc = "requestVideoFrameCallback" in video;
    const renderLoop = () => {
      if (signal?.aborted || video.ended) return;
      drawCurrentFrame();
      if (durationSec > 0) {
        const pct = Math.min(96, Math.max(5, Math.round((video.currentTime / durationSec) * 90) + 5));
        onProgress?.(
          pct,
          `Memproses watermark... ${Math.round(video.currentTime)} / ${Math.round(durationSec)} dtk`
        );
      }
      if (hasRvfc) {
        rvfcHandle = (
          video as HTMLVideoElement & {
            requestVideoFrameCallback: (cb: () => void) => number;
          }
        ).requestVideoFrameCallback(renderLoop);
      } else {
        rafHandle = requestAnimationFrame(renderLoop);
      }
    };

    const endedPromise = new Promise<void>((resolve, reject) => {
      video.onended = () => resolve();
      video.onerror = () => reject(new Error("Terjadi kesalahan saat memutar video."));
    });

    if (hasRvfc) {
      rvfcHandle = (
        video as HTMLVideoElement & {
          requestVideoFrameCallback: (cb: () => void) => number;
        }
      ).requestVideoFrameCallback(renderLoop);
    } else {
      rafHandle = requestAnimationFrame(renderLoop);
    }

    await video.play();
    await endedPromise;
    signal?.removeEventListener("abort", onAbort);

    if (signal?.aborted) {
      throw new Error("Proses dibatalkan.");
    }

    // Draw final frame before stopping recorder
    drawCurrentFrame();
    onProgress?.(98, "Menyelesaikan file video...");
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    await stoppedPromise;

    const finalMime = recorder.mimeType || mimeType;
    const finalExt: "mp4" | "webm" = finalMime.includes("mp4") ? "mp4" : ext;
    const blob = new Blob(chunks, { type: finalMime });
    if (blob.size === 0) {
      throw new Error("Hasil video kosong. Coba ulangi dengan video MP4 lain.");
    }

    onProgress?.(100, "Selesai!");
    return {
      blob,
      ext: finalExt,
      mimeType: finalMime,
      durationSec,
      width: targetW,
      height: targetH,
    };
  } finally {
    cleanup();
  }
}

