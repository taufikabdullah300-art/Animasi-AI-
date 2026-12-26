import { ArtStyle, ExportAspect, SceneItem, StoryItem } from "../types";
import {
  isNativeAndroid,
  nativeCanSynthesizeTts,
  nativeSynthesizeTtsWav,
} from "./nativeBridge";

export const SERVER_URL_KEY = "dongeng_ai_server_url_v1";
export const DEFAULT_PUBLISHED_URL = "https://dongeng-animasi-ai.ai.studio";

export function getStoryApiBase(): string {
  try {
    const saved = localStorage.getItem(SERVER_URL_KEY)?.trim();
    if (saved) return saved.replace(/\/$/, "");
  } catch {
    // ignore
  }
  const envUrl = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/$/, "");
  if (envUrl) return envUrl;
  return isNativeAndroid() ? DEFAULT_PUBLISHED_URL : "";
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx === -1) return null;
    const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, "");
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function getAspectDimensions(aspect: ExportAspect): { width: number; height: number } {
  if (aspect === "9:16") return { width: 720, height: 1280 };
  if (aspect === "1:1") return { width: 960, height: 960 };
  return { width: 1280, height: 720 };
}

export async function rasterizeSvgToJpegDataUrl(
  svg: string,
  width: number,
  height: number
): Promise<string> {
  // Catch malformed XML before handing off to Image so Android WebView retries cleanly
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svg, "image/svg+xml");
    if (doc.querySelector("parsererror")) {
      throw new Error("Struktur SVG rusak.");
    }
  } catch (err) {
    throw err instanceof Error ? err : new Error("Struktur SVG rusak.");
  }

  const svgBase64 = utf8ToBase64(svg);
  const svgDataUrl = `data:image/svg+xml;base64,${svgBase64}`;

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas tidak tersedia."));
          return;
        }
        ctx.fillStyle = "#FFF8EC";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Gagal meraster ilustrasi SVG."));
      }
    };
    img.onerror = () => reject(new Error("Gagal memuat ilustrasi SVG."));
    img.src = svgDataUrl;
  });
}

export function createFallbackSceneDataUrl(params: {
  aspect: ExportAspect;
  sceneNumber: number;
  effectType?: SceneItem["effectType"];
}): string {
  const { width, height } = getAspectDimensions(params.aspect);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const palettes: Array<[string, string, string, string]> = [
    ["#6FC3FF", "#D9F1FF", "#4E9F58", "#2E6F38"],
    ["#FFB56B", "#FFE7B8", "#5E8F4E", "#3B6633"],
    ["#8B6CE8", "#FFD1A9", "#4A725A", "#2C4B3B"],
    ["#2B3478", "#6C4CF1", "#2D4759", "#1B2E3C"],
  ];
  const idx = params.effectType === "bintang" ? 3 : (params.sceneNumber - 1) % palettes.length;
  const [skyTop, skyBot, hillFar, hillNear] = palettes[idx];

  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  sky.addColorStop(0, skyTop);
  sky.addColorStop(1, skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const orbX = width * (0.2 + ((params.sceneNumber * 19) % 60) / 100);
  const orbY = height * 0.22;
  const orbR = Math.min(width, height) * 0.085;
  ctx.fillStyle = idx === 3 ? "#FFF4C2" : "#FFD95A";
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hillFar;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.68);
  ctx.quadraticCurveTo(width * 0.28, height * 0.5, width * 0.58, height * 0.66);
  ctx.quadraticCurveTo(width * 0.85, height * 0.76, width, height * 0.58);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = hillNear;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.78);
  ctx.quadraticCurveTo(width * 0.35, height * 0.68, width * 0.7, height * 0.8);
  ctx.quadraticCurveTo(width * 0.9, height * 0.86, width, height * 0.74);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  if (idx === 3) {
    for (let i = 0; i < 14; i++) {
      const sx = ((i * 197 + params.sceneNumber * 43) % 92 + 4) * (width / 100);
      const sy = ((i * 71) % 38 + 5) * (height / 100);
      ctx.fillStyle = "rgba(255,244,194,0.85)";
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2, width * 0.0045), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let c = 0; c < 3; c++) {
      const cx = width * (0.18 + c * 0.32);
      const cy = height * (0.16 + (c % 2) * 0.09);
      const r = Math.min(width, height) * 0.045;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.9, cy - r * 0.2, r * 1.15, 0, Math.PI * 2);
      ctx.arc(cx + r * 1.9, cy, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas.toDataURL("image/jpeg", 0.84);
}

export interface SceneSvgRequest {
  title: string;
  mainCharacter: string;
  characterAppearance?: string;
  scenePrompt: string;
  narration: string;
  role: string;
  sceneNumber: number;
  totalScenes: number;
  artStyle: ArtStyle;
  effectType?: SceneItem["effectType"];
}

export async function fetchSceneSvgAsImage(
  apiBase: string,
  payload: SceneSvgRequest,
  targetAspect: ExportAspect,
  maxRetry = 1,
  signal?: AbortSignal
): Promise<{ dataUrl: string; usedFallback: boolean; fatalAuthError: boolean }> {
  const { width, height } = getAspectDimensions(targetAspect);

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    if (signal?.aborted) {
      return {
        dataUrl: createFallbackSceneDataUrl({
          aspect: targetAspect,
          sceneNumber: payload.sceneNumber,
          effectType: payload.effectType,
        }),
        usedFallback: true,
        fatalAuthError: false,
      };
    }

    try {
      const res = await fetchWithTimeout(
        `${apiBase}/api/ai/scene-svg`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            aspectRatio: targetAspect,
          }),
        },
        50000,
        signal
      );

      if (res.status === 403) {
        return {
          dataUrl: createFallbackSceneDataUrl({
            aspect: targetAspect,
            sceneNumber: payload.sceneNumber,
            effectType: payload.effectType,
          }),
          usedFallback: true,
          fatalAuthError: true,
        };
      }

      if (res.ok) {
        const data = (await res.json()) as { svg?: string; width?: number; height?: number };
        if (data?.svg) {
          const dataUrl = await rasterizeSvgToJpegDataUrl(
            data.svg,
            data.width || width,
            data.height || height
          );
          return { dataUrl, usedFallback: false, fatalAuthError: false };
        }
      }

      const retryable = res.status === 429 || res.status >= 500 || res.status === 502;
      if (attempt < maxRetry && retryable) {
        await delay(1500 * (attempt + 1), signal);
        continue;
      }
      if (!retryable) break;
    } catch {
      if (signal?.aborted) break;
      if (attempt < maxRetry) {
        await delay(1400 * (attempt + 1), signal);
        continue;
      }
    }
  }

  return {
    dataUrl: createFallbackSceneDataUrl({
      aspect: targetAspect,
      sceneNumber: payload.sceneNumber,
      effectType: payload.effectType,
    }),
    usedFallback: true,
    fatalAuthError: false,
  };
}

export async function fetchTtsWithRetry(
  apiBase: string,
  text: string,
  maxRetry = 1,
  timeoutMs = 10000,
  signal?: AbortSignal
): Promise<{ dataUrl: string | null; fatalAuthError: boolean }> {
  const cleanText = text.trim();
  if (!cleanText || signal?.aborted) return { dataUrl: null, fatalAuthError: false };

  const retryDelays = [900, 1500];
  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    if (signal?.aborted) return { dataUrl: null, fatalAuthError: false };
    try {
      const res = await fetchWithTimeout(
        `${apiBase}/api/ai/tts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleanText }),
        },
        timeoutMs,
        signal
      );

      if (res.status === 403) {
        return { dataUrl: null, fatalAuthError: true };
      }

      if (res.ok) {
        const data = (await res.json()) as { dataUrl?: string };
        if (data?.dataUrl) {
          return { dataUrl: data.dataUrl, fatalAuthError: false };
        }
      }

      const retryable = res.status === 429 || res.status >= 500;
      if (attempt < maxRetry && retryable) {
        await delay(retryDelays[attempt] ?? 1200, signal);
        continue;
      }
      if (!retryable) break;
    } catch {
      if (signal?.aborted) return { dataUrl: null, fatalAuthError: false };
      if (attempt < maxRetry) {
        await delay(retryDelays[attempt] ?? 900, signal);
        continue;
      }
    }
  }

  return { dataUrl: null, fatalAuthError: false };
}

export async function fillMissingStoryNarration(
  apiBase: string,
  story: StoryItem,
  onProgress?: (percent: number, label: string) => void,
  shouldCancel?: () => boolean,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    maxRetry?: number;
    gapMs?: number;
    maxConsecutiveFailures?: number;
  }
): Promise<{
  story: StoryItem;
  filledCount: number;
  missingCount: number;
  fatalAuthError: boolean;
}> {
  const missingIndices = story.scenes
    .map((sc, i) => (!sc.audioUrl && sc.narration?.trim() ? i : -1))
    .filter((i) => i >= 0);

  if (missingIndices.length === 0) {
    return { story, filledCount: 0, missingCount: 0, fatalAuthError: false };
  }

  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? 22000;
  const maxRetry = options?.maxRetry ?? 2;
  const gapMs = options?.gapMs ?? 650;
  const maxConsecutiveFailures = options?.maxConsecutiveFailures ?? 4;

  const nextScenes = [...story.scenes];
  let filledCount = 0;
  const canNative = nativeCanSynthesizeTts();
  let useNativeOnly = !navigator.onLine && canNative;
  let consecutiveFailures = 0;
  let fatalAuthError = false;

  for (let k = 0; k < missingIndices.length; k++) {
    if (shouldCancel?.() || signal?.aborted) break;
    const i = missingIndices[k];
    const pct = Math.round(((k + 1) / missingIndices.length) * 100);
    onProgress?.(
      Math.max(5, Math.min(98, pct)),
      useNativeOnly
        ? `Merekam suara narator perangkat adegan ${i + 1}/${story.scenes.length}...`
        : `Suara narator adegan ${i + 1}/${story.scenes.length}...`
    );

    if (k > 0 && gapMs > 0 && !useNativeOnly) {
      await delay(gapMs, signal);
      if (shouldCancel?.() || signal?.aborted) break;
    }

    let audioDataUrl: string | null = null;
    if (!useNativeOnly && navigator.onLine) {
      const res = await fetchTtsWithRetry(
        apiBase,
        nextScenes[i].narration,
        maxRetry,
        timeoutMs,
        signal
      );
      if (res.dataUrl) {
        audioDataUrl = res.dataUrl;
        consecutiveFailures = 0;
      } else if (res.fatalAuthError) {
        fatalAuthError = true;
        if (canNative) {
          useNativeOnly = true;
        } else {
          break;
        }
      } else {
        consecutiveFailures++;
        if (consecutiveFailures >= maxConsecutiveFailures) {
          if (canNative) {
            useNativeOnly = true;
          } else {
            break;
          }
        }
      }
    }

    // Automatic offline Android Indonesian voice fallback whenever Gemini TTS is unavailable/full
    if (!audioDataUrl && canNative && !shouldCancel?.() && !signal?.aborted) {
      onProgress?.(
        Math.max(5, Math.min(98, pct)),
        `Merekam suara narator Bahasa Indonesia adegan ${i + 1}/${story.scenes.length}...`
      );
      audioDataUrl = await nativeSynthesizeTtsWav(nextScenes[i].narration, 15000);
    }

    if (audioDataUrl) {
      nextScenes[i] = { ...nextScenes[i], audioUrl: audioDataUrl };
      filledCount++;
    }
  }

  const remainingMissing = nextScenes.filter(
    (sc) => !sc.audioUrl && sc.narration?.trim()
  ).length;

  return {
    story: filledCount > 0 ? { ...story, scenes: nextScenes } : story,
    filledCount,
    missingCount: remainingMissing,
    fatalAuthError,
  };
}

export async function generateScenesSvgParallel(options: {
  apiBase: string;
  title: string;
  mainCharacter: string;
  characterAppearance?: string;
  artStyle: ArtStyle;
  scenes: SceneItem[];
  targetAspect: ExportAspect;
  concurrency?: number;
  signal?: AbortSignal;
  shouldCancel?: () => boolean;
  onProgress?: (completed: number, total: number, currentSceneNum: number) => void;
  onSceneUpdate?: (updatedScenes: SceneItem[]) => void;
}): Promise<{
  scenes: SceneItem[];
  generatedCount: number;
  fallbackCount: number;
  fallbackIndices: number[];
  fatalAuthError: boolean;
}> {
  const {
    apiBase,
    title,
    mainCharacter,
    characterAppearance,
    artStyle,
    scenes,
    targetAspect,
    concurrency = 1,
    signal,
    shouldCancel,
    onProgress,
    onSceneUpdate,
  } = options;

  const nextScenes = [...scenes];
  const todoIndices = nextScenes
    .map((sc, idx) => (!sc.imageUrl ? idx : -1))
    .filter((idx) => idx >= 0);

  if (todoIndices.length === 0) {
    return {
      scenes: nextScenes,
      generatedCount: 0,
      fallbackCount: 0,
      fallbackIndices: [],
      fatalAuthError: false,
    };
  }

  let cursor = 0;
  let completed = 0;
  let generatedCount = 0;
  let fallbackCount = 0;
  const fallbackIndices: number[] = [];
  let fatalAuthError = false;

  const runWorker = async () => {
    while (cursor < todoIndices.length) {
      if (fatalAuthError || shouldCancel?.() || signal?.aborted) break;
      const idx = todoIndices[cursor++];
      const sc = nextScenes[idx];
      if (completed > 0 && concurrency === 1) {
        await delay(400, signal);
        if (fatalAuthError || shouldCancel?.() || signal?.aborted) break;
      }
      onProgress?.(completed, todoIndices.length, sc.sceneNumber);

      const res = await fetchSceneSvgAsImage(
        apiBase,
        {
          title,
          mainCharacter,
          characterAppearance: characterAppearance || mainCharacter,
          scenePrompt: sc.imagePrompt,
          narration: sc.narration,
          role: sc.role,
          sceneNumber: sc.sceneNumber,
          totalScenes: nextScenes.length,
          artStyle,
          effectType: sc.effectType,
        },
        targetAspect,
        1,
        signal
      );

      nextScenes[idx] = {
        ...sc,
        imageUrl: res.dataUrl,
        imageObjectPosition: "50% 45%",
        imageScale: 1.0,
        usedFallback: res.usedFallback,
      };

      if (res.usedFallback) {
        fallbackCount++;
        fallbackIndices.push(idx);
      } else {
        generatedCount++;
      }
      if (res.fatalAuthError) fatalAuthError = true;

      completed++;
      onSceneUpdate?.([...nextScenes]);
      onProgress?.(completed, todoIndices.length, sc.sceneNumber);
    }
  };

  const workers = Array.from(
    { length: Math.min(concurrency, todoIndices.length) },
    () => runWorker()
  );
  await Promise.all(workers);

  // Automatic second recovery pass for any scenes that fell back during pass 1
  if (fallbackIndices.length > 0 && !fatalAuthError && !shouldCancel?.() && !signal?.aborted) {
    const toRetry = [...fallbackIndices];
    const stillFailed: number[] = [];
    await delay(2500, signal);

    for (let k = 0; k < toRetry.length; k++) {
      if (fatalAuthError || shouldCancel?.() || signal?.aborted) {
        stillFailed.push(...toRetry.slice(k));
        break;
      }
      const idx = toRetry[k];
      const sc = nextScenes[idx];
      onProgress?.(todoIndices.length - (toRetry.length - k), todoIndices.length, sc.sceneNumber);

      if (k > 0) {
        await delay(900, signal);
        if (fatalAuthError || shouldCancel?.() || signal?.aborted) {
          stillFailed.push(...toRetry.slice(k));
          break;
        }
      }

      const retryRes = await fetchSceneSvgAsImage(
        apiBase,
        {
          title,
          mainCharacter,
          characterAppearance: characterAppearance || mainCharacter,
          scenePrompt: sc.imagePrompt,
          narration: sc.narration,
          role: sc.role,
          sceneNumber: sc.sceneNumber,
          totalScenes: nextScenes.length,
          artStyle,
          effectType: sc.effectType,
        },
        targetAspect,
        1,
        signal
      );

      if (!retryRes.usedFallback) {
        nextScenes[idx] = {
          ...sc,
          imageUrl: retryRes.dataUrl,
          imageObjectPosition: "50% 45%",
          imageScale: 1.0,
          usedFallback: false,
        };
        generatedCount++;
        fallbackCount = Math.max(0, fallbackCount - 1);
        onSceneUpdate?.([...nextScenes]);
      } else {
        nextScenes[idx] = {
          ...nextScenes[idx],
          usedFallback: true,
        };
        stillFailed.push(idx);
        if (retryRes.fatalAuthError) fatalAuthError = true;
      }
    }

    return {
      scenes: nextScenes,
      generatedCount,
      fallbackCount: stillFailed.length,
      fallbackIndices: stillFailed,
      fatalAuthError,
    };
  }

  return { scenes: nextScenes, generatedCount, fallbackCount, fallbackIndices, fatalAuthError };
}

export async function regenerateStorySvgIllustrations(
  apiBase: string,
  story: StoryItem,
  targetAspect: ExportAspect,
  onProgress?: (percent: number, label: string) => void,
  shouldCancel?: () => boolean,
  signal?: AbortSignal,
  onlyMissing = false
): Promise<{
  story: StoryItem;
  generatedCount: number;
  fallbackCount: number;
  fatalAuthError: boolean;
}> {
  const preparedScenes = story.scenes.map((sc) => {
    if (onlyMissing && sc.imageUrl && !sc.usedFallback) {
      return sc;
    }
    return { ...sc, imageUrl: "" };
  });
  const res = await generateScenesSvgParallel({
    apiBase,
    title: story.title,
    mainCharacter: story.mainCharacter,
    characterAppearance: story.characterAppearance || story.mainCharacter,
    artStyle: story.artStyle as ArtStyle,
    scenes: preparedScenes,
    targetAspect,
    concurrency: 1,
    signal,
    shouldCancel,
    onProgress: (done, total, scNum) => {
      const pct = Math.max(5, Math.min(98, Math.round(((done + 0.5) / Math.max(1, total)) * 100)));
      onProgress?.(pct, `AI menggambar kartun adegan ${scNum}/${story.scenes.length}...`);
    },
  });

  // Never overwrite an existing real scene image if the redraw call fell back or was canceled
  const fallbackSet = new Set(res.fallbackIndices);
  const mergedScenes = res.scenes.map((newSc, i) => {
    const oldSc = story.scenes[i];
    if ((!newSc.imageUrl || fallbackSet.has(i)) && oldSc?.imageUrl && !oldSc.usedFallback) {
      return { ...newSc, imageUrl: oldSc.imageUrl, usedFallback: false };
    }
    return newSc;
  });

  const nextCover = mergedScenes[0]?.imageUrl || story.coverUrl;
  return {
    story: {
      ...story,
      coverUrl: nextCover,
      characterSheetUrl: nextCover,
      imageSourceMode: "story_svg",
      scenes: mergedScenes,
    },
    generatedCount: res.generatedCount,
    fallbackCount: res.fallbackCount,
    fatalAuthError: res.fatalAuthError,
  };
}
