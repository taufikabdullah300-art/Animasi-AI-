import { ArtStyle, ExportAspect, SceneItem, StoryItem } from "../types";
import { isNativeAndroid } from "./nativeBridge";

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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
        resolve(canvas.toDataURL("image/jpeg", 0.9));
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
    ["#6FC3FF", "#D9F1FF", "#4E9F58", "#2E6F38"], // cheerful morning
    ["#FFB56B", "#FFE7B8", "#5E8F4E", "#3B6633"], // warm afternoon adventure
    ["#8B6CE8", "#FFD1A9", "#4A725A", "#2C4B3B"], // golden sunset
    ["#2B3478", "#6C4CF1", "#2D4759", "#1B2E3C"], // calm starry night
  ];
  const idx = params.effectType === "bintang" ? 3 : (params.sceneNumber - 1) % palettes.length;
  const [skyTop, skyBot, hillFar, hillNear] = palettes[idx];

  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  sky.addColorStop(0, skyTop);
  sky.addColorStop(1, skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Sun or moon
  const orbX = width * (0.2 + ((params.sceneNumber * 19) % 60) / 100);
  const orbY = height * 0.22;
  const orbR = Math.min(width, height) * 0.085;
  ctx.fillStyle = idx === 3 ? "#FFF4C2" : "#FFD95A";
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  // Layered rolling hills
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

  // Soft decorative clouds or stars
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

  return canvas.toDataURL("image/jpeg", 0.85);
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
  maxRetry = 1
): Promise<{ dataUrl: string; usedFallback: boolean; fatalAuthError: boolean }> {
  const { width, height } = getAspectDimensions(targetAspect);

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    try {
      const res = await fetch(`${apiBase}/api/ai/scene-svg`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          aspectRatio: targetAspect,
        }),
      });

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

      const retryable = res.status === 429 || res.status >= 500;
      if (attempt < maxRetry && retryable) {
        await delay(1300 * (attempt + 1));
        continue;
      }
      if (!retryable) break;
    } catch {
      if (attempt < maxRetry) {
        await delay(1200 * (attempt + 1));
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
  maxRetry = 2
): Promise<{ dataUrl: string | null; fatalAuthError: boolean }> {
  const cleanText = text.trim();
  if (!cleanText) return { dataUrl: null, fatalAuthError: false };

  const retryDelays = [1600, 3000];
  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    try {
      const res = await fetch(`${apiBase}/api/ai/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText }),
      });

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
        await delay(retryDelays[attempt] ?? 2500);
        continue;
      }
      if (!retryable) break;
    } catch {
      if (attempt < maxRetry) {
        await delay(retryDelays[attempt] ?? 2000);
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
  shouldCancel?: () => boolean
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

  const nextScenes = [...story.scenes];
  let filledCount = 0;
  let fatalAuthError = false;

  for (let k = 0; k < missingIndices.length; k++) {
    if (shouldCancel?.()) break;
    const i = missingIndices[k];
    const pct = Math.round(((k + 1) / missingIndices.length) * 100);
    onProgress?.(
      Math.max(5, Math.min(98, pct)),
      `Melengkapi suara narator adegan ${i + 1} dari ${story.scenes.length}...`
    );

    if (k > 0) {
      await delay(1200);
    }

    const res = await fetchTtsWithRetry(apiBase, nextScenes[i].narration, 2);
    if (res.dataUrl) {
      nextScenes[i] = { ...nextScenes[i], audioUrl: res.dataUrl };
      filledCount++;
    } else if (res.fatalAuthError) {
      fatalAuthError = true;
      break;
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

export async function regenerateStorySvgIllustrations(
  apiBase: string,
  story: StoryItem,
  targetAspect: ExportAspect,
  onProgress?: (percent: number, label: string) => void,
  shouldCancel?: () => boolean
): Promise<{
  story: StoryItem;
  generatedCount: number;
  fallbackCount: number;
  fatalAuthError: boolean;
}> {
  const nextScenes = [...story.scenes];
  let generatedCount = 0;
  let fallbackCount = 0;
  let fatalAuthError = false;

  for (let i = 0; i < nextScenes.length; i++) {
    if (shouldCancel?.()) break;
    const pct = Math.round(((i + 1) / nextScenes.length) * 100);
    onProgress?.(
      Math.max(5, Math.min(98, pct)),
      `Menggambar ilustrasi adegan ${i + 1} dari ${nextScenes.length}...`
    );

    if (i > 0) {
      await delay(700);
    }

    const sc = nextScenes[i];
    const res = await fetchSceneSvgAsImage(
      apiBase,
      {
        title: story.title,
        mainCharacter: story.mainCharacter,
        characterAppearance: story.characterAppearance || story.mainCharacter,
        scenePrompt: sc.imagePrompt,
        narration: sc.narration,
        role: sc.role,
        sceneNumber: sc.sceneNumber,
        totalScenes: nextScenes.length,
        artStyle: story.artStyle as ArtStyle,
        effectType: sc.effectType,
      },
      targetAspect,
      1
    );

    nextScenes[i] = {
      ...sc,
      imageUrl: res.dataUrl,
      imageObjectPosition: "50% 45%",
      imageScale: 1.0,
    };

    if (res.usedFallback) fallbackCount++;
    else generatedCount++;

    if (res.fatalAuthError) {
      fatalAuthError = true;
      break;
    }
  }

  const nextCover = nextScenes[0]?.imageUrl || story.coverUrl;
  return {
    story: {
      ...story,
      coverUrl: nextCover,
      characterSheetUrl: nextCover,
      imageSourceMode: "story_svg",
      scenes: nextScenes,
    },
    generatedCount,
    fallbackCount,
    fatalAuthError,
  };
}
