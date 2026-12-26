import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { ExportAspect, ExportQuality, SceneItem, StoryItem, WatermarkSettings } from "../types";
import { getDirectoryHandle } from "./storage";
import { isNativeAndroid, nativeSaveFile } from "./nativeBridge";
import { dataUrlToArrayBuffer } from "./storyMedia";
import { drawWatermarkOnCanvas, renderWatermarkedJpegBlob } from "./watermark";

function formatDurationSlug(durationSec: number): string {
  if (!durationSec || durationSec < 60) {
    return `${Math.max(10, Math.round(durationSec || 30))}-detik`;
  }
  const mins = Math.round(durationSec / 60);
  return `${mins}-menit`;
}

export function slugifyStoryTitle(title: string): string {
  const cleaned = title
    .replace(/[^a-zA-Z0-9\s-]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join("-");
  return cleaned || "Dongeng-AI";
}

export function sanitizeFolderName(title: string, isoDate?: string, durationSec?: number): string {
  const datePart = (isoDate ? new Date(isoDate) : new Date()).toISOString().slice(0, 10);
  const titleSlug = slugifyStoryTitle(title);
  if (durationSec && durationSec > 0) {
    return `${datePart}_${titleSlug}_${formatDurationSlug(durationSec)}`;
  }
  return `${datePart}_${titleSlug}`;
}

export function buildUniqueStoryFolderName(
  title: string,
  durationSec: number,
  isoDate?: string,
  existingFolderNames: string[] = []
): string {
  const base = sanitizeFolderName(title, isoDate, durationSec);
  const existingSet = new Set(existingFolderNames.map((n) => n.toLowerCase()));
  if (!existingSet.has(base.toLowerCase())) {
    return base;
  }
  let counter = 2;
  while (existingSet.has(`${base}_${counter}`.toLowerCase())) {
    counter++;
  }
  return `${base}_${counter}`;
}

export function getStoryMp4FileName(title: string, ext: "mp4" | "webm" = "mp4"): string {
  return `${slugifyStoryTitle(title)}.${ext}`;
}

function formatSrtTime(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  const ms = Math.floor((totalSeconds % 1) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function computeSynchronizedSceneDurations(
  story: StoryItem,
  audioDurations?: Array<number | null>,
  maxTotalDurationSec?: number
): number[] {
  const count = story.scenes.length;
  if (count === 0) return [];

  // 1. Start from each scene's real duration (never arbitrarily clamp to 5s!)
  const fallbackDur = story.sceneDurationSec || (story.durationSec ? story.durationSec / count : 5);
  let durs = story.scenes.map((sc) => {
    const raw = Number(sc.durationSec) || fallbackDur;
    return Math.max(2, raw);
  });

  // 2. If sum differs significantly from story.durationSec and no custom audio forced it, normalize
  const sumBase = durs.reduce((a, b) => a + b, 0);
  if (story.durationSec > 0 && Math.abs(sumBase - story.durationSec) > 0.5) {
    const scale = story.durationSec / sumBase;
    durs = durs.map((d) => Math.max(2, Number((d * scale).toFixed(2))));
  }

  // 3. Never cut off recorded narration audio mid-sentence
  if (audioDurations) {
    durs = durs.map((d, i) => {
      const aDur = audioDurations[i];
      if (aDur && aDur > 0) {
        return Math.max(d, Number((aDur + 0.3).toFixed(2)));
      }
      return d;
    });
  }

  // 4. Optional target cap (e.g., exact 30s for WhatsApp Status)
  if (maxTotalDurationSec && maxTotalDurationSec > 0) {
    const currentSum = durs.reduce((a, b) => a + b, 0);
    if (currentSum > maxTotalDurationSec + 0.05) {
      const scale = maxTotalDurationSec / currentSum;
      durs = durs.map((d) => Math.max(1.8, Number((d * scale).toFixed(2))));
      // Adjust final scene to hit exact total without rounding drift
      const sumSoFar = durs.slice(0, -1).reduce((a, b) => a + b, 0);
      if (durs.length > 0 && maxTotalDurationSec - sumSoFar >= 1.5) {
        durs[durs.length - 1] = Number((maxTotalDurationSec - sumSoFar).toFixed(2));
      }
    }
  }

  return durs;
}

export function generateSrtContent(story: StoryItem, customSceneDurs?: number[]): string {
  const durs =
    customSceneDurs && customSceneDurs.length === story.scenes.length
      ? customSceneDurs
      : computeSynchronizedSceneDurations(story);
  let cursor = 0;
  return story.scenes
    .map((sc, i) => {
      const start = cursor;
      const dur = durs[i] || sc.durationSec || story.sceneDurationSec || 5;
      const end = start + dur;
      cursor = end;
      return `${i + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${sc.narration}\n`;
    })
    .join("\n");
}

export function generateTxtContent(story: StoryItem): string {
  const lines: string[] = [
    `DONGENG ANIMASI AI`,
    `========================================`,
    `Judul        : ${story.title}`,
    `Karakter     : ${story.mainCharacter}`,
    `Umur Anak    : ${story.ageGroup}`,
    `Durasi       : ${story.durationSec} detik (${story.scenes.length} adegan)`,
    `Gaya Gambar  : ${story.artStyle}`,
    `Tanggal      : ${new Date(story.createdAt).toLocaleDateString("id-ID")}`,
    ``,
    `ISI CERITA`,
    `----------------------------------------`,
  ];

  for (const sc of story.scenes) {
    lines.push(``);
    lines.push(`[Adegan ${sc.sceneNumber} — ${sc.role}]`);
    lines.push(`Narasi : ${sc.narration}`);
    if (sc.dialogue) {
      lines.push(`${sc.speaker || story.mainCharacter}: "${sc.dialogue}"`);
    }
    lines.push(`Musik  : ${sc.musicMood}`);
  }

  lines.push(``);
  lines.push(`----------------------------------------`);
  lines.push(`PESAN MORAL:`);
  lines.push(story.moralMessage);
  return lines.join("\n");
}

async function fetchImageAsDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function dataUrlToJpegBlob(dataUrl: string, quality = 0.9): Promise<Blob> {
  // Skip slow canvas re-encoding when the image is already a JPEG data URL
  if (dataUrl.startsWith("data:image/jpeg")) {
    const buf = dataUrlToArrayBuffer(dataUrl);
    if (buf && buf.byteLength > 0) {
      return new Blob([buf], { type: "image/jpeg" });
    }
  }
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
    img.src = dataUrl;
  });
}

export async function generatePdfBlob(story: StoryItem): Promise<Blob> {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Cover page
  doc.setFillColor(255, 248, 236);
  doc.rect(0, 0, pageW, pageH, "F");
  doc.setFillColor(108, 76, 241);
  doc.rect(0, 0, pageW, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text("Dongeng Animasi AI", 16, 15);

  const coverData = await fetchImageAsDataUrl(story.coverUrl);
  if (coverData) {
    try {
      doc.addImage(coverData, "JPEG", 20, 34, 150, 84);
    } catch {
      // skip if unsupported image encoding
    }
  }

  doc.setTextColor(51, 38, 26);
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(story.title, 100);
  doc.text(titleLines, 182, 54);
  doc.setFontSize(12);
  doc.setTextColor(110, 93, 78);
  doc.text(`Karakter: ${story.mainCharacter}`, 182, 92);
  doc.text(`Usia: ${story.ageGroup}`, 182, 100);
  doc.text(`Durasi: ${story.durationSec} detik (${story.scenes.length} adegan)`, 182, 108);
  doc.text(`Gaya: ${story.artStyle}`, 182, 116);

  // Scene pages
  for (const sc of story.scenes) {
    doc.addPage();
    doc.setFillColor(255, 248, 236);
    doc.rect(0, 0, pageW, pageH, "F");
    doc.setFillColor(255, 201, 61);
    doc.rect(0, 0, pageW, 18, "F");
    doc.setTextColor(51, 38, 26);
    doc.setFontSize(13);
    doc.text(`Adegan ${sc.sceneNumber} dari ${story.scenes.length}  ·  ${sc.role}`, 16, 12);

    const imgData = await fetchImageAsDataUrl(sc.imageUrl);
    if (imgData) {
      try {
        doc.addImage(imgData, "JPEG", 16, 26, 165, 93);
      } catch {
        // skip
      }
    }

    doc.setFontSize(14);
    doc.setTextColor(51, 38, 26);
    const narLines = doc.splitTextToSize(sc.narration, 92);
    doc.text(narLines, 190, 42);

    if (sc.dialogue) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(188, 92, 94, 34, 4, 4, "F");
      doc.setFontSize(11);
      doc.setTextColor(108, 76, 241);
      doc.text(`${sc.speaker || story.mainCharacter}:`, 193, 100);
      doc.setTextColor(51, 38, 26);
      const dlgLines = doc.splitTextToSize(`"${sc.dialogue}"`, 84);
      doc.text(dlgLines, 193, 108);
    }

    doc.setFontSize(10);
    doc.setTextColor(110, 93, 78);
    doc.text(`Suasana musik: ${sc.musicMood}`, 16, 195);
  }

  // Moral page
  doc.addPage();
  doc.setFillColor(108, 76, 241);
  doc.rect(0, 0, pageW, pageH, "F");
  doc.setTextColor(255, 201, 61);
  doc.setFontSize(22);
  doc.text("Pesan Moral Cerita", pageW / 2, 74, { align: "center" });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  const moralLines = doc.splitTextToSize(story.moralMessage, 210);
  doc.text(moralLines, pageW / 2, 98, { align: "center" });
  doc.setFontSize(12);
  doc.text("Dibuat dengan Dongeng Animasi AI", pageW / 2, 180, { align: "center" });

  return doc.output("blob");
}

function toEven(n: number): number {
  return Math.max(2, Math.floor(n / 2) * 2);
}

function getVideoDimensions(quality: ExportQuality, aspect: ExportAspect): { width: number; height: number } {
  const base = quality === "1080p" ? 1080 : 720;
  if (aspect === "9:16") {
    return { width: toEven(base), height: toEven(Math.round((base * 16) / 9)) };
  }
  if (aspect === "1:1") {
    return { width: toEven(base), height: toEven(base) };
  }
  return { width: toEven(Math.round((base * 16) / 9)), height: toEven(base) };
}

export function estimateVideoSizeMb(
  durationSec: number,
  quality: ExportQuality,
  aspect: ExportAspect
): number {
  const baseRate = quality === "1080p" ? 0.55 : 0.3;
  const aspectFactor = aspect === "1:1" ? 0.8 : 1;
  return Math.max(2, Math.round(durationSec * baseRate * aspectFactor));
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function parseObjectPosition(pos?: string): { ax: number; ay: number } {
  if (!pos) return { ax: 0.5, ay: 0.5 };
  const parts = pos.trim().split(/\s+/);
  const parsePart = (p?: string): number => {
    if (!p) return 0.5;
    if (p === "left" || p === "top") return 0;
    if (p === "right" || p === "bottom") return 1;
    if (p === "center") return 0.5;
    const m = p.match(/^([0-9.]+)%$/);
    if (m) return Math.max(0, Math.min(1, Number(m[1]) / 100));
    return 0.5;
  };
  return { ax: parsePart(parts[0]), ay: parsePart(parts[1] ?? "50%") };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
  panX: number,
  objectPosition?: string,
  extraScale?: number
) {
  const imgRatio = (img.naturalWidth || 16) / (img.naturalHeight || 9);
  const canvasRatio = w / h;
  const totalZoom = zoom * Math.max(1, extraScale || 1);
  let drawW = w;
  let drawH = h;
  if (imgRatio > canvasRatio) {
    drawH = h * totalZoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * totalZoom;
    drawH = drawW / imgRatio;
  }
  const { ax, ay } = parseObjectPosition(objectPosition);
  const x = (w - drawW) * ax + panX;
  const y = (h - drawH) * ay;
  ctx.drawImage(img, x, y, drawW, drawH);
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function renderStoryFrame(options: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  story: StoryItem;
  sc: SceneItem;
  sIdx: number;
  img: HTMLImageElement | null;
  prevImg: HTMLImageElement | null;
  prevSc: SceneItem | null;
  words: string[];
  t: number;
  f: number;
  sceneDurSec: number;
  aspect: ExportAspect;
  watermark?: WatermarkSettings | null;
}) {
  const {
    ctx,
    width,
    height,
    story,
    sc,
    sIdx,
    img,
    prevImg,
    prevSc,
    words,
    t,
    f,
    sceneDurSec,
    aspect,
    watermark,
  } = options;
  const isVertical = aspect === "9:16";
  const isSquare = aspect === "1:1";
  const sidePad = Math.round(width * (isVertical ? 0.06 : 0.04));

  ctx.fillStyle = "#1E1638";
  ctx.fillRect(0, 0, width, height);

  // Smooth cross-fade transition (0.35s) from previous scene image so slide shifts never jar or cut abruptly
  const fadeWindowSec = Math.min(0.4, sceneDurSec * 0.14);
  const elapsedSec = t * sceneDurSec;
  const fadeAlpha =
    sIdx > 0 && prevImg && elapsedSec < fadeWindowSec
      ? Math.max(0, Math.min(1, elapsedSec / Math.max(0.05, fadeWindowSec)))
      : 1;

  if (fadeAlpha < 1 && prevImg && prevSc) {
    ctx.save();
    ctx.globalAlpha = 1;
    drawCoverImage(
      ctx,
      prevImg,
      width,
      height,
      1.08,
      (sIdx - 1) % 2 === 0 ? -width * 0.012 : width * 0.012,
      prevSc.imageObjectPosition,
      prevSc.imageScale
    );
    ctx.restore();
  }

  if (img) {
    ctx.save();
    ctx.globalAlpha = fadeAlpha;
    const zoom = 1.0 + t * 0.07;
    const pan = (sIdx % 2 === 0 ? -1 : 1) * (t - 0.5) * width * 0.022;
    drawCoverImage(ctx, img, width, height, zoom, pan, sc.imageObjectPosition, sc.imageScale);
    ctx.restore();
  }

  // Subtle atmospheric stars for moral/bintang scenes
  if (sc.effectType === "bintang" || sc.role === "Pesan Moral") {
    for (let st = 0; st < 12; st++) {
      const sx = (st * 173 + f * 0.4) % width;
      const sy = (st * 97) % (height * 0.52);
      const alpha = 0.4 + 0.5 * Math.sin(t * Math.PI * 4 + st);
      ctx.fillStyle = `rgba(255, 201, 61, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3, width * 0.004), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bottom dark gradient scrim scaled safely to aspect ratio
  const scrimTop = height * (isVertical ? 0.56 : 0.6);
  const scrim = ctx.createLinearGradient(0, scrimTop, 0, height);
  scrim.addColorStop(0, "rgba(20, 14, 34, 0)");
  scrim.addColorStop(1, "rgba(20, 14, 34, 0.88)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimTop, width, height - scrimTop);

  // Top safe area (clears WhatsApp Status bar & Reels/Shorts top header)
  const topY = Math.round(height * (isVertical ? 0.075 : 0.035));
  const tagFont = Math.max(18, Math.round(height * (isVertical ? 0.022 : 0.032)));
  ctx.font = `700 ${tagFont}px Nunito, sans-serif`;
  const tag = `Adegan ${sc.sceneNumber} dari ${story.scenes.length}`;
  const tagPadX = Math.round(tagFont * 0.85);
  const tagH = Math.round(tagFont * 1.9);
  const tagW = Math.min(width - sidePad * 2, ctx.measureText(tag).width + tagPadX * 2);
  ctx.fillStyle = "rgba(35, 22, 60, 0.78)";
  ctx.beginPath();
  ctx.roundRect(sidePad, topY, tagW, tagH, Math.round(tagH / 2));
  ctx.fill();
  ctx.fillStyle = "#FFC93D";
  ctx.fillText(tag, sidePad + tagPadX, topY + tagH * 0.68);

  // Speech bubble dialogue pop (never overlaps scene tag or clips edges)
  if (sc.dialogue && t > 0.1 && t < 0.92) {
    const bFont = Math.max(18, Math.round(height * (isVertical ? 0.022 : 0.03)));
    ctx.font = `700 ${bFont}px Nunito, sans-serif`;
    const isStacked = isVertical || isSquare;
    const maxBW = isStacked ? width - sidePad * 2 : Math.min(width * 0.54, width - sidePad * 3 - tagW);
    if (maxBW > 160) {
      const bPadX = Math.round(bFont * 0.85);
      const bPadY = Math.round(bFont * 0.55);
      const bLines = wrapCanvasText(
        ctx,
        `${sc.speaker}: "${sc.dialogue}"`,
        maxBW - bPadX * 2
      ).slice(0, 3);
      const maxLineW = Math.max(...bLines.map((l) => ctx.measureText(l).width), 80);
      const bW = Math.min(maxBW, Math.ceil(maxLineW + bPadX * 2));
      const bLineH = bFont * 1.28;
      const bH = Math.ceil(bLines.length * bLineH + bPadY * 2);
      const bx = isStacked ? sidePad : width - sidePad - bW;
      const by = isStacked ? topY + tagH + Math.round(height * 0.014) : topY;

      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bW, bH, Math.round(bFont * 0.9));
      ctx.fill();
      ctx.fillStyle = "#33261A";
      bLines.forEach((ln, idx) => {
        ctx.fillText(ln, bx + bPadX, by + bPadY + (idx + 0.82) * bLineH);
      });
    }
  }

  // Karaoke word-by-word subtitle inside safe bottom zone with auto-fit font scaling (never cut off!)
  const safeBottom = Math.round(height * (isVertical ? 0.14 : 0.055));
  const subMaxW = Math.round(width - sidePad * 2);
  const subPadX = Math.round(width * 0.032);
  const subPadY = Math.round(height * 0.016);
  const maxLines = isVertical ? 5 : 3;

  let subFont = Math.max(20, Math.round(height * (isVertical ? 0.027 : 0.04)));
  let subLines: string[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    ctx.font = `800 ${subFont}px Nunito, sans-serif`;
    subLines = wrapCanvasText(ctx, sc.narration, subMaxW - subPadX * 2);
    if (subLines.length <= maxLines || subFont <= 18) break;
    subFont = Math.max(18, Math.round(subFont * 0.86));
  }

  const lineH = Math.round(subFont * 1.32);
  const boxH = subLines.length * lineH + subPadY * 2;
  const maxSubLineW = Math.max(...subLines.map((l) => ctx.measureText(l).width), 120);
  const boxW = Math.min(subMaxW, Math.ceil(maxSubLineW + subPadX * 2));
  const boxX = Math.round((width - boxW) / 2);
  const boxY = Math.max(Math.round(height * 0.5), height - safeBottom - boxH);

  ctx.fillStyle = "rgba(18, 12, 32, 0.72)";
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(subFont * 0.7));
  ctx.fill();

  // Slightly lead/pace highlight across 92% of slide duration so last word lights cleanly before slide cut
  const speechProgress = Math.min(1, t / 0.92);
  const activeWordIdx = Math.min(Math.max(0, words.length - 1), Math.floor(speechProgress * words.length));
  let wordCursor = 0;

  subLines.forEach((line, lIdx) => {
    const lWords = line.split(/\s+/).filter(Boolean);
    const fullW = ctx.measureText(line).width;
    let drawX = (width - fullW) / 2;
    const drawY = boxY + subPadY + (lIdx + 0.82) * lineH;
    lWords.forEach((wd) => {
      ctx.fillStyle = wordCursor === activeWordIdx ? "#FFC93D" : "#FFFFFF";
      ctx.fillText(wd, drawX, drawY);
      drawX += ctx.measureText(`${wd} `).width;
      wordCursor++;
    });
  });

  // Burn permanent watermark safely away from subtitles and top scene tag
  drawWatermarkOnCanvas(ctx, width, height, watermark, {
    reserveSubtitleBottomPx: height - boxY + Math.round(height * 0.018),
    sidePadPx: sidePad,
    topPadPx: topY,
  });
}

export async function decodeSceneAudioBuffers(
  story: StoryItem
): Promise<Array<AudioBuffer | null>> {
  const results: Array<AudioBuffer | null> = story.scenes.map(() => null);
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return results;

  let tempCtx: AudioContext | null = null;
  try {
    tempCtx = new AudioCtx();
    for (let i = 0; i < story.scenes.length; i++) {
      const audioUrl = story.scenes[i].audioUrl;
      if (!audioUrl) continue;
      try {
        let arr: ArrayBuffer | null = null;
        if (audioUrl.startsWith("data:")) {
          arr = dataUrlToArrayBuffer(audioUrl);
        } else {
          const resp = await fetch(audioUrl);
          arr = await resp.arrayBuffer();
        }
        if (!arr || arr.byteLength === 0) continue;
        // Pass a fresh slice so decodeAudioData can never fail on a detached buffer
        results[i] = await tempCtx.decodeAudioData(arr.slice(0));
      } catch {
        results[i] = null;
      }
    }
  } catch {
    // ignore decode failures
  } finally {
    tempCtx?.close().catch(() => undefined);
  }
  return results;
}

async function renderLullabyAudioBuffer(
  decodedScenes: Array<AudioBuffer | null>,
  sceneDurs: number[],
  sampleRate = 48000,
  numChannels = 2
): Promise<AudioBuffer | null> {
  try {
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!OfflineCtx) return null;
    const totalSec = Math.max(2, sceneDurs.reduce((a, b) => a + b, 0));
    const offline = new OfflineCtx(numChannels, Math.ceil(totalSec * sampleRate), sampleRate);
    const hasNarration = decodedScenes.some((b) => Boolean(b));

    // Gentle background lullaby melody (louder when no narration track is present)
    const masterGain = offline.createGain();
    masterGain.gain.value = hasNarration ? 0.065 : 0.18;
    masterGain.connect(offline.destination);
    const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 523.25];
    let t = 0;
    let ni = 0;
    while (t < totalSec) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = "triangle";
      osc.frequency.value = notes[ni % notes.length];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.55, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(Math.min(totalSec, t + 1.2));
      t += 1.25;
      ni++;
    }

    // Mix recorded scene narration audio synchronized cleanly inside each slide
    let cursor = 0;
    for (let i = 0; i < decodedScenes.length; i++) {
      const decoded = decodedScenes[i];
      const slotDur = sceneDurs[i] || 5;
      if (decoded) {
        try {
          const src = offline.createBufferSource();
          src.buffer = decoded;
          // Gently speed up only if slide was capped (e.g. fit to 30s WA Status) so speech is never clipped
          if (decoded.duration > slotDur - 0.15) {
            const neededRate = decoded.duration / Math.max(0.5, slotDur - 0.15);
            src.playbackRate.value = Math.min(1.3, neededRate);
          }
          const ng = offline.createGain();
          ng.gain.value = 1.15;
          src.connect(ng);
          ng.connect(offline.destination);
          src.start(cursor);
        } catch {
          // Skip invalid audio chunk cleanly
        }
      }
      cursor += slotDur;
    }

    return await offline.startRendering();
  } catch {
    return null;
  }
}

async function renderStoryVideoMp4WebCodecs(options: {
  story: StoryItem;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  aspect: ExportAspect;
  loadedImages: Array<HTMLImageElement | null>;
  decodedScenes: Array<AudioBuffer | null>;
  sceneDurs: number[];
  watermark?: WatermarkSettings | null;
  signal?: AbortSignal;
  onProgress?: (percent: number, label: string) => void;
}): Promise<{ blob: Blob; ext: "mp4"; mimeType: "video/mp4" } | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }

  const {
    story,
    canvas,
    ctx,
    width,
    height,
    fps,
    bitrate,
    aspect,
    loadedImages,
    decodedScenes,
    sceneDurs,
    watermark,
    signal,
    onProgress,
  } = options;

  // Pick a widely compatible H.264 Baseline/Main AVC codec string
  const codecCandidates =
    Math.max(width, height) > 1280
      ? ["avc1.420028", "avc1.4d0028", "avc1.640028", "avc1.42E01F"]
      : ["avc1.42001f", "avc1.42E01F", "avc1.4d001f", "avc1.64001f"];

  let supportedVideoConfig: VideoEncoderConfig | null = null;
  for (const codec of codecCandidates) {
    try {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      };
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) {
        supportedVideoConfig = support.config || cfg;
        break;
      }
    } catch {
      // try next codec
    }
  }

  if (!supportedVideoConfig) {
    return null;
  }

  // Negotiate AAC audio encoding config (stereo 48kHz/44.1kHz works most reliably on Android WebView)
  const audioCandidates: Array<{ sampleRate: number; numberOfChannels: number; bitrate: number }> = [
    { sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 },
    { sampleRate: 44100, numberOfChannels: 2, bitrate: 128_000 },
    { sampleRate: 48000, numberOfChannels: 1, bitrate: 96_000 },
    { sampleRate: 44100, numberOfChannels: 1, bitrate: 96_000 },
  ];
  let chosenAudioCfg: { sampleRate: number; numberOfChannels: number; bitrate: number } | null = null;
  let audioBuffer: AudioBuffer | null = null;
  let useAudio = false;
  if (typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined") {
    for (const cand of audioCandidates) {
      try {
        const aSupport = await AudioEncoder.isConfigSupported({
          codec: "mp4a.40.2",
          numberOfChannels: cand.numberOfChannels,
          sampleRate: cand.sampleRate,
          bitrate: cand.bitrate,
        });
        if (aSupport.supported) {
          chosenAudioCfg = cand;
          break;
        }
      } catch {
        // try next candidate
      }
    }
    if (chosenAudioCfg) {
      onProgress?.(8, "Menyiapkan musik latar & narasi MP4...");
      audioBuffer = await renderLullabyAudioBuffer(
        decodedScenes,
        sceneDurs,
        chosenAudioCfg.sampleRate,
        chosenAudioCfg.numberOfChannels
      );
      if (audioBuffer) {
        // Verify rendered audio buffer is not completely silent zeros
        const ch0 = audioBuffer.getChannelData(0);
        let peak = 0;
        const step = Math.max(1, Math.floor(ch0.length / 2000));
        for (let i = 0; i < ch0.length; i += step) {
          const v = Math.abs(ch0[i]);
          if (v > peak) peak = v;
        }
        useAudio = peak > 0.0005;
      }
    }
  }

  // Never ship a silent MP4 via WebCodecs if AudioEncoder isn't available — let MediaRecorder try OS audio
  if (!useAudio || !chosenAudioCfg || !audioBuffer) {
    return null;
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
      frameRate: fps,
    },
    audio: {
      codec: "aac",
      numberOfChannels: chosenAudioCfg.numberOfChannels,
      sampleRate: chosenAudioCfg.sampleRate,
    },
    fastStart: "in-memory",
  });

  let encodeError: Error | null = null;
  let audioEncodeError: Error | null = null;
  let audioChunkCount = 0;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  videoEncoder.configure(supportedVideoConfig);

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      audioChunkCount++;
      muxer.addAudioChunk(chunk, meta);
    },
    error: (e) => {
      audioEncodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  audioEncoder.configure({
    codec: "mp4a.40.2",
    numberOfChannels: chosenAudioCfg.numberOfChannels,
    sampleRate: chosenAudioCfg.sampleRate,
    bitrate: chosenAudioCfg.bitrate,
  });

  const totalFrames = Math.round(sceneDurs.reduce((a, b) => a + b, 0) * fps);
  let frameIndex = 0;

  try {
    for (let sIdx = 0; sIdx < story.scenes.length; sIdx++) {
      if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");
      if (encodeError) throw encodeError;

      const sc = story.scenes[sIdx];
      const img = loadedImages[sIdx];
      const frames = Math.round(sceneDurs[sIdx] * fps);
      const words = sc.narration.split(/\s+/).filter(Boolean);

      for (let f = 0; f < frames; f++) {
        if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");
        if (encodeError) throw encodeError;

        renderStoryFrame({
          ctx,
          width,
          height,
          story,
          sc,
          sIdx,
          img,
          prevImg: sIdx > 0 ? loadedImages[sIdx - 1] : null,
          prevSc: sIdx > 0 ? story.scenes[sIdx - 1] : null,
          words,
          t: f / Math.max(1, frames),
          f,
          sceneDurSec: sceneDurs[sIdx],
          aspect,
          watermark,
        });

        const timestampUs = Math.round((frameIndex * 1_000_000) / fps);
        const durationUs = Math.round(1_000_000 / fps);
        const videoFrame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
        videoEncoder.encode(videoFrame, { keyFrame: frameIndex % (fps * 2) === 0 });
        videoFrame.close();

        // Keep encoder queue bounded so mobile RAM stays low
        while (videoEncoder.encodeQueueSize > 8) {
          await new Promise((r) => setTimeout(r, 4));
        }

        frameIndex++;
        if (f % 6 === 0) {
          const pct = Math.min(92, 10 + Math.round((frameIndex / totalFrames) * 82));
          onProgress?.(pct, `Merender video MP4 adegan ${sIdx + 1} dari ${story.scenes.length}...`);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    }

    onProgress?.(94, "Menyelesaikan trek video & audio MP4...");
    await videoEncoder.flush();

    if (audioEncoder && audioBuffer && chosenAudioCfg) {
      const chCount = chosenAudioCfg.numberOfChannels;
      const sr = chosenAudioCfg.sampleRate;
      const totalSamples = audioBuffer.length;
      const chunkFrames = 1024;
      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");
        if (audioEncodeError) throw audioEncodeError;
        const len = Math.min(chunkFrames, totalSamples - offset);
        // f32-planar lays out channels sequentially: [ch0 samples..., ch1 samples...]
        const planar = new Float32Array(len * chCount);
        for (let c = 0; c < chCount; c++) {
          const chData = audioBuffer.getChannelData(Math.min(c, audioBuffer.numberOfChannels - 1));
          planar.set(chData.subarray(offset, offset + len), c * len);
        }
        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate: sr,
          numberOfFrames: len,
          numberOfChannels: chCount,
          timestamp: Math.round((offset * 1_000_000) / sr),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        while (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 2));
        }
      }
      await audioEncoder.flush();
    }

    if (audioChunkCount === 0 || audioEncodeError) {
      throw audioEncodeError || new Error("Trek audio MP4 kosong.");
    }

    muxer.finalize();
    const mp4Blob = new Blob([target.buffer], { type: "video/mp4" });
    if (mp4Blob.size < 1024) {
      throw new Error("Hasil MP4 kosong.");
    }
    onProgress?.(100, "Video MP4 bersuara selesai dirender!");
    return { blob: mp4Blob, ext: "mp4", mimeType: "video/mp4" };
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn("WebCodecs MP4 gagal, beralih ke MediaRecorder:", err);
    return null;
  } finally {
    try {
      if (videoEncoder.state !== "closed") videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
    } catch {
      // ignore
    }
  }
}

export async function renderStoryVideoBlob(options: {
  story: StoryItem;
  quality: ExportQuality;
  aspect: ExportAspect;
  watermark?: WatermarkSettings | null;
  maxTotalDurationSec?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, label: string) => void;
}): Promise<{
  blob: Blob;
  ext: "mp4" | "webm";
  mimeType: string;
  durationSec: number;
  sceneDurs: number[];
  narratedCount: number;
}> {
  const { story, quality, aspect, watermark, maxTotalDurationSec, signal, onProgress } = options;
  const { width, height } = getVideoDimensions(quality, aspect);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas video tidak tersedia di peramban ini.");

  const fps = 24;
  const bitrate = quality === "1080p" ? 3_500_000 : 2_000_000;

  // Decode recorded narration audio first so slide timings never cut off speech
  onProgress?.(3, "Menyelaraskan durasi slide & narasi...");
  const decodedScenes = await decodeSceneAudioBuffers(story);
  const narratedCount = decodedScenes.filter((b) => Boolean(b)).length;
  const sceneDurs = computeSynchronizedSceneDurations(
    story,
    decodedScenes.map((b) => (b ? b.duration : null)),
    maxTotalDurationSec
  );
  const totalDurationSec = Number(sceneDurs.reduce((a, b) => a + b, 0).toFixed(1));

  const loadedImages: Array<HTMLImageElement | null> = [];
  for (let i = 0; i < story.scenes.length; i++) {
    onProgress?.(5, `Menyiapkan gambar adegan ${i + 1} dari ${story.scenes.length}...`);
    const img = await loadImageElement(story.scenes[i].imageUrl || story.coverUrl);
    loadedImages.push(img);
  }

  // 1. Prefer real H.264 + AAC MP4 via WebCodecs + mp4-muxer (playable on Gallery, WA, IG, FB, YT)
  const mp4Result = await renderStoryVideoMp4WebCodecs({
    story,
    canvas,
    ctx,
    width,
    height,
    fps,
    bitrate,
    aspect,
    loadedImages,
    decodedScenes,
    sceneDurs,
    watermark,
    signal,
    onProgress,
  });
  if (mp4Result) {
    return { ...mp4Result, durationSec: totalDurationSec, sceneDurs, narratedCount };
  }

  if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");

  // 2. Fallback: MediaRecorder (prefers video/mp4 when browser supports it, else webm)
  const stream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => undefined);
      }
      const dest = audioCtx.createMediaStreamDestination();
      const masterGain = audioCtx.createGain();
      masterGain.gain.value = narratedCount > 0 ? 0.065 : 0.18;
      masterGain.connect(dest);

      const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 523.25];
      const totalSec = sceneDurs.reduce((a, b) => a + b, 0) + 1.5;
      const startAt = audioCtx.currentTime + 0.05;
      let t = startAt;
      let ni = 0;
      while (t < startAt + totalSec) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.value = notes[ni % notes.length];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 1.2);
        t += 1.25;
        ni++;
      }

      // Schedule every scene's recorded narration buffer at its exact slide offset
      let cursor = startAt;
      for (let i = 0; i < decodedScenes.length; i++) {
        const decoded = decodedScenes[i];
        const slotDur = sceneDurs[i] || 5;
        if (decoded) {
          try {
            const src = audioCtx.createBufferSource();
            src.buffer = decoded;
            if (decoded.duration > slotDur - 0.15) {
              const neededRate = decoded.duration / Math.max(0.5, slotDur - 0.15);
              src.playbackRate.value = Math.min(1.3, neededRate);
            }
            const ng = audioCtx.createGain();
            ng.gain.value = 0.95;
            src.connect(ng);
            ng.connect(dest);
            src.start(cursor);
          } catch {
            // Skip invalid audio chunk cleanly
          }
        }
        cursor += slotDur;
      }

      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
  } catch {
    // Continue video-only if AudioContext blocked
  }

  const preferredTypes = [
    { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" as const },
    { mime: "video/mp4", ext: "mp4" as const },
    { mime: "video/webm;codecs=vp9,opus", ext: "webm" as const },
    { mime: "video/webm", ext: "webm" as const },
  ];

  const chosen = preferredTypes.find((c) => {
    try {
      return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mime);
    } catch {
      return false;
    }
  }) || {
    mime: "video/webm",
    ext: "webm" as const,
  };

  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: bitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start(250);
  const totalFrames = Math.round(sceneDurs.reduce((a, b) => a + b, 0) * fps);
  let renderedFrames = 0;

  try {
    for (let sIdx = 0; sIdx < story.scenes.length; sIdx++) {
      if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");
      const sc: SceneItem = story.scenes[sIdx];
      const img = loadedImages[sIdx];
      const frames = Math.round(sceneDurs[sIdx] * fps);
      const words = sc.narration.split(/\s+/).filter(Boolean);

      for (let f = 0; f < frames; f++) {
        if (signal?.aborted) throw new Error("Render dibatalkan oleh pengguna.");
        renderStoryFrame({
          ctx,
          width,
          height,
          story,
          sc,
          sIdx,
          img,
          prevImg: sIdx > 0 ? loadedImages[sIdx - 1] : null,
          prevSc: sIdx > 0 ? story.scenes[sIdx - 1] : null,
          words,
          t: f / Math.max(1, frames),
          f,
          sceneDurSec: sceneDurs[sIdx],
          aspect,
          watermark,
        });

        renderedFrames++;
        if (f % 4 === 0) {
          const pct = Math.min(96, 10 + Math.round((renderedFrames / totalFrames) * 86));
          onProgress?.(pct, `Merender adegan ${sIdx + 1} dari ${story.scenes.length}...`);
        }

        await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
      }
    }

    onProgress?.(98, "Menyelesaikan file video...");
    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: chosen.mime }));
      };
    });
    recorder.stop();
    const finalBlob = await done;
    audioCtx?.close().catch(() => undefined);
    onProgress?.(100, "Video selesai dirender!");
    return {
      blob: finalBlob,
      ext: chosen.ext,
      mimeType: chosen.mime,
      durationSec: totalDurationSec,
      sceneDurs,
      narratedCount,
    };
  } catch (err) {
    if (recorder.state !== "inactive") recorder.stop();
    audioCtx?.close().catch(() => undefined);
    throw err;
  }
}

/**
 * Merge all scene narrator AudioBuffers into a single 16-bit PCM mono WAV aligned
 * precisely to `sceneDurs` so `audio-narator.wav` stays 100% synced with `subtitle.srt`.
 */
export function mergeSceneAudioToWavBlob(
  decodedScenes: Array<AudioBuffer | null>,
  sceneDurs: number[],
  sampleRate = 24000
): Blob | null {
  const hasAny = decodedScenes.some((b) => Boolean(b));
  if (!hasAny) return null;

  const totalSec = Math.max(
    1,
    sceneDurs.reduce((a, b) => a + Math.max(0.5, b || 0), 0)
  );
  const totalSamples = Math.max(sampleRate, Math.ceil(totalSec * sampleRate));
  const mixed = new Float32Array(totalSamples);

  let cursorSec = 0;
  for (let i = 0; i < decodedScenes.length; i++) {
    const buf = decodedScenes[i];
    const slotDur = Math.max(0.5, sceneDurs[i] || 5);
    if (buf && buf.length > 0) {
      const chCount = Math.max(1, buf.numberOfChannels);
      const srcRate = buf.sampleRate;
      const startSample = Math.min(totalSamples, Math.round(cursorSec * sampleRate));
      const maxSlotSamples = Math.max(1, Math.round(slotDur * sampleRate));
      const outLen = Math.min(
        totalSamples - startSample,
        Math.round((buf.length / srcRate) * sampleRate),
        maxSlotSamples
      );
      const ratio = buf.length / Math.max(1, Math.round((buf.length / srcRate) * sampleRate));

      const channels: Float32Array[] = [];
      for (let c = 0; c < chCount; c++) {
        channels.push(buf.getChannelData(c));
      }

      for (let n = 0; n < outLen; n++) {
        const srcPos = n * ratio;
        const idx0 = Math.floor(srcPos);
        const idx1 = Math.min(buf.length - 1, idx0 + 1);
        const frac = srcPos - idx0;
        let sample = 0;
        for (let c = 0; c < chCount; c++) {
          const s0 = channels[c][idx0] ?? 0;
          const s1 = channels[c][idx1] ?? s0;
          sample += s0 + (s1 - s0) * frac;
        }
        mixed[startSample + n] = sample / chCount;
      }
    }
    cursorSec += slotDur;
  }

  // Encode 16-bit PCM RIFF WAV
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = totalSamples * blockAlign;
  const wavBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuf);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  let outOffset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const s = Math.max(-1, Math.min(1, mixed[i]));
    view.setInt16(outOffset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
    outOffset += 2;
  }

  return new Blob([wavBuf], { type: "audio/wav" });
}

function renderPlainNarratorFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  sc: SceneItem;
  words: string[];
  t: number;
  aspect: ExportAspect;
  watermark?: WatermarkSettings | null;
}): void {
  const { ctx, width, height, sc, words, t, aspect, watermark } = params;
  const isVertical = aspect === "9:16";
  const sidePad = Math.round(width * (isVertical ? 0.08 : 0.07));

  // Pure clean solid black background (zero images, ideal for standalone audio+subtitle or overlay)
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);

  const text = (sc.narration || "").trim();
  if (text) {
    const maxW = Math.max(120, width - sidePad * 2);
    const maxLines = isVertical ? 8 : 5;
    let fontSize = Math.max(24, Math.round(Math.min(width, height) * (isVertical ? 0.058 : 0.06)));
    let lines: string[] = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      ctx.font = `800 ${fontSize}px Nunito, sans-serif`;
      lines = wrapCanvasText(ctx, text, maxW);
      if (lines.length <= maxLines || fontSize <= 20) break;
      fontSize = Math.max(20, Math.round(fontSize * 0.86));
    }

    const lineH = Math.round(fontSize * 1.38);
    const blockH = lines.length * lineH;
    const startY = Math.round((height - blockH) / 2);

    const speechProgress = Math.min(1, t / 0.92);
    const activeWordIdx = Math.min(
      Math.max(0, words.length - 1),
      Math.floor(speechProgress * words.length)
    );
    let wordCursor = 0;

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    lines.forEach((line, lIdx) => {
      const lWords = line.split(/\s+/).filter(Boolean);
      const fullW = ctx.measureText(line).width;
      let drawX = (width - fullW) / 2;
      const drawY = startY + (lIdx + 0.5) * lineH;
      lWords.forEach((wd) => {
        ctx.fillStyle = wordCursor === activeWordIdx ? "#FFC93D" : "#FFFFFF";
        ctx.fillText(wd, drawX, drawY);
        drawX += ctx.measureText(`${wd} `).width;
        wordCursor++;
      });
    });
  }

  // Optional permanent watermark kept cleanly near edge
  drawWatermarkOnCanvas(ctx, width, height, watermark, {
    sidePadPx: sidePad,
    topPadPx: Math.round(height * (isVertical ? 0.06 : 0.04)),
  });
}

async function renderNarratorOnlyAudioBuffer(
  decodedScenes: Array<AudioBuffer | null>,
  sceneDurs: number[],
  sampleRate = 48000,
  numChannels = 1
): Promise<AudioBuffer | null> {
  try {
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) return null;
    const totalSec = Math.max(1, sceneDurs.reduce((a, b) => a + b, 0));
    const offline = new OfflineCtx(numChannels, Math.ceil(totalSec * sampleRate), sampleRate);

    let cursor = 0;
    for (let i = 0; i < decodedScenes.length; i++) {
      const decoded = decodedScenes[i];
      const slotDur = sceneDurs[i] || 5;
      if (decoded) {
        try {
          const src = offline.createBufferSource();
          src.buffer = decoded;
          if (decoded.duration > slotDur - 0.1) {
            const neededRate = decoded.duration / Math.max(0.5, slotDur - 0.1);
            src.playbackRate.value = Math.min(1.28, neededRate);
          }
          const ng = offline.createGain();
          ng.gain.value = 1.05;
          src.connect(ng);
          ng.connect(offline.destination);
          src.start(cursor);
        } catch {
          // ignore broken chunk
        }
      }
      cursor += slotDur;
    }

    return await offline.startRendering();
  } catch {
    return null;
  }
}

/**
 * Render a clean, lightweight video with NO background image (solid black canvas),
 * containing ONLY synchronized narrator audio + crisp subtitle text (+ optional watermark).
 */
export async function renderPlainNarratorVideoBlob(options: {
  story: StoryItem;
  aspect: ExportAspect;
  decodedScenes?: Array<AudioBuffer | null>;
  sceneDurs?: number[];
  watermark?: WatermarkSettings | null;
  signal?: AbortSignal;
  onProgress?: (percent: number, label: string) => void;
}): Promise<{
  blob: Blob;
  ext: "mp4" | "webm";
  mimeType: string;
  durationSec: number;
  sceneDurs: number[];
  narratedCount: number;
}> {
  const { story, aspect, watermark, signal, onProgress } = options;
  const { width, height } = getVideoDimensions("720p", aspect);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas video tidak tersedia di peramban ini.");

  const fps = 12;
  const bitrate = 1_200_000;

  onProgress?.(5, "Menyelaraskan suara narator & subtitle...");
  const decodedScenes = options.decodedScenes ?? (await decodeSceneAudioBuffers(story));
  const narratedCount = decodedScenes.filter((b) => Boolean(b)).length;
  const sceneDurs =
    options.sceneDurs && options.sceneDurs.length === story.scenes.length
      ? options.sceneDurs
      : computeSynchronizedSceneDurations(
          story,
          decodedScenes.map((b) => (b ? b.duration : null))
        );
  const totalDurationSec = Number(sceneDurs.reduce((a, b) => a + b, 0).toFixed(1));

  // 1. Prefer WebCodecs H.264 + AAC MP4 (fast, clean, universally playable)
  if (typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined") {
    let supportedVideoConfig: VideoEncoderConfig | null = null;
    for (const codec of ["avc1.42001f", "avc1.42E01F", "avc1.4d001f", "avc1.64001f"]) {
      try {
        const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps };
        const sup = await VideoEncoder.isConfigSupported(cfg);
        if (sup.supported) {
          supportedVideoConfig = sup.config || cfg;
          break;
        }
      } catch {
        // try next
      }
    }

    if (supportedVideoConfig) {
      let chosenAudioCfg: { sampleRate: number; numberOfChannels: number; bitrate: number } | null =
        null;
      let audioBuffer: AudioBuffer | null = null;
      if (
        narratedCount > 0 &&
        typeof AudioEncoder !== "undefined" &&
        typeof AudioData !== "undefined"
      ) {
        for (const cand of [
          { sampleRate: 48000, numberOfChannels: 1, bitrate: 96_000 },
          { sampleRate: 44100, numberOfChannels: 1, bitrate: 96_000 },
          { sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 },
        ]) {
          try {
            const aSup = await AudioEncoder.isConfigSupported({
              codec: "mp4a.40.2",
              numberOfChannels: cand.numberOfChannels,
              sampleRate: cand.sampleRate,
              bitrate: cand.bitrate,
            });
            if (aSup.supported) {
              chosenAudioCfg = cand;
              break;
            }
          } catch {
            // try next
          }
        }
        if (chosenAudioCfg) {
          audioBuffer = await renderNarratorOnlyAudioBuffer(
            decodedScenes,
            sceneDurs,
            chosenAudioCfg.sampleRate,
            chosenAudioCfg.numberOfChannels
          );
        }
      }

      const useAudio = Boolean(chosenAudioCfg && audioBuffer);
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: { codec: "avc", width, height },
        ...(useAudio && chosenAudioCfg
          ? {
              audio: {
                codec: "aac",
                numberOfChannels: chosenAudioCfg.numberOfChannels,
                sampleRate: chosenAudioCfg.sampleRate,
              },
            }
          : {}),
        fastStart: "in-memory",
      });

      let videoErr: Error | null = null;
      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => {
          videoErr = e instanceof Error ? e : new Error(String(e));
        },
      });

      let audioErr: Error | null = null;
      let audioEncoder: AudioEncoder | null = null;
      if (useAudio && chosenAudioCfg) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            audioErr = e instanceof Error ? e : new Error(String(e));
          },
        });
      }

      try {
        videoEncoder.configure(supportedVideoConfig);
        if (audioEncoder && chosenAudioCfg) {
          audioEncoder.configure({
            codec: "mp4a.40.2",
            sampleRate: chosenAudioCfg.sampleRate,
            numberOfChannels: chosenAudioCfg.numberOfChannels,
            bitrate: chosenAudioCfg.bitrate,
          });
        }

        const totalFrames = Math.max(
          1,
          sceneDurs.reduce((acc, d) => acc + Math.max(1, Math.round(d * fps)), 0)
        );
        let frameIndex = 0;

        for (let sIdx = 0; sIdx < story.scenes.length; sIdx++) {
          if (signal?.aborted) throw new Error("Proses dibatalkan.");
          const sc = story.scenes[sIdx];
          const frames = Math.max(1, Math.round(sceneDurs[sIdx] * fps));
          const words = (sc.narration || "").split(/\s+/).filter(Boolean);

          for (let f = 0; f < frames; f++) {
            if (signal?.aborted) throw new Error("Proses dibatalkan.");
            if (videoErr) throw videoErr;

            renderPlainNarratorFrame({
              ctx,
              width,
              height,
              sc,
              words,
              t: f / Math.max(1, frames),
              aspect,
              watermark,
            });

            const vf = new VideoFrame(canvas, {
              timestamp: Math.round((frameIndex * 1_000_000) / fps),
              duration: Math.round(1_000_000 / fps),
            });
            videoEncoder.encode(vf, { keyFrame: frameIndex % (fps * 2) === 0 });
            vf.close();

            frameIndex++;
            if (frameIndex % 8 === 0 || frameIndex === totalFrames) {
              const pct = Math.min(82, 10 + Math.round((frameIndex / totalFrames) * 72));
              onProgress?.(pct, `Membuat video polos adegan ${sIdx + 1}/${story.scenes.length}...`);
              while (videoEncoder.encodeQueueSize > 8) {
                await new Promise((r) => setTimeout(r, 2));
              }
            }
          }
        }

        await videoEncoder.flush();

        if (audioEncoder && audioBuffer && chosenAudioCfg) {
          onProgress?.(88, "Memasukkan suara narator ke video...");
          const chCount = chosenAudioCfg.numberOfChannels;
          const sr = chosenAudioCfg.sampleRate;
          const totalSamples = audioBuffer.length;
          const chunkFrames = 1024;
          for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
            if (signal?.aborted) throw new Error("Proses dibatalkan.");
            if (audioErr) throw audioErr;
            const len = Math.min(chunkFrames, totalSamples - offset);
            const planar = new Float32Array(len * chCount);
            for (let c = 0; c < chCount; c++) {
              const chData = audioBuffer.getChannelData(
                Math.min(c, audioBuffer.numberOfChannels - 1)
              );
              planar.set(chData.subarray(offset, offset + len), c * len);
            }
            const ad = new AudioData({
              format: "f32-planar",
              sampleRate: sr,
              numberOfFrames: len,
              numberOfChannels: chCount,
              timestamp: Math.round((offset * 1_000_000) / sr),
              data: planar,
            });
            audioEncoder.encode(ad);
            ad.close();
            while (audioEncoder.encodeQueueSize > 16) {
              await new Promise((r) => setTimeout(r, 2));
            }
          }
          await audioEncoder.flush();
        }

        muxer.finalize();
        const mp4Blob = new Blob([target.buffer], { type: "video/mp4" });
        if (mp4Blob.size > 1024) {
          onProgress?.(100, "Video narator polos MP4 siap!");
          return {
            blob: mp4Blob,
            ext: "mp4",
            mimeType: "video/mp4",
            durationSec: totalDurationSec,
            sceneDurs,
            narratedCount,
          };
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        console.warn("WebCodecs plain video gagal, beralih ke MediaRecorder:", err);
      } finally {
        try {
          if (videoEncoder.state !== "closed") videoEncoder.close();
        } catch {
          // ignore
        }
        try {
          if (audioEncoder && audioEncoder.state !== "closed") audioEncoder.close();
        } catch {
          // ignore
        }
      }
    }
  }

  // 2. Fallback: MediaRecorder (real-time lightweight plain background)
  const stream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx && narratedCount > 0) {
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => undefined);
      }
      const dest = audioCtx.createMediaStreamDestination();
      const startAt = audioCtx.currentTime + 0.05;
      let cursor = startAt;
      for (let i = 0; i < decodedScenes.length; i++) {
        const decoded = decodedScenes[i];
        const slotDur = sceneDurs[i] || 5;
        if (decoded) {
          try {
            const src = audioCtx.createBufferSource();
            src.buffer = decoded;
            if (decoded.duration > slotDur - 0.1) {
              src.playbackRate.value = Math.min(
                1.28,
                decoded.duration / Math.max(0.5, slotDur - 0.1)
              );
            }
            const ng = audioCtx.createGain();
            ng.gain.value = 1.0;
            src.connect(ng);
            ng.connect(dest);
            src.start(cursor);
          } catch {
            // ignore
          }
        }
        cursor += slotDur;
      }
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
  } catch {
    // proceed video-only if audio capture restricted
  }

  const chosen = [
    { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" as const },
    { mime: "video/mp4", ext: "mp4" as const },
    { mime: "video/webm;codecs=vp9,opus", ext: "webm" as const },
    { mime: "video/webm", ext: "webm" as const },
  ].find((c) => {
    try {
      return typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mime);
    } catch {
      return false;
    }
  }) || { mime: "video/webm", ext: "webm" as const };

  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: bitrate,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start(250);

  const totalFrames = Math.max(
    1,
    sceneDurs.reduce((acc, d) => acc + Math.max(1, Math.round(d * fps)), 0)
  );
  let rendered = 0;

  try {
    for (let sIdx = 0; sIdx < story.scenes.length; sIdx++) {
      if (signal?.aborted) throw new Error("Proses dibatalkan.");
      const sc = story.scenes[sIdx];
      const frames = Math.max(1, Math.round(sceneDurs[sIdx] * fps));
      const words = (sc.narration || "").split(/\s+/).filter(Boolean);
      for (let f = 0; f < frames; f++) {
        if (signal?.aborted) throw new Error("Proses dibatalkan.");
        renderPlainNarratorFrame({
          ctx,
          width,
          height,
          sc,
          words,
          t: f / Math.max(1, frames),
          aspect,
          watermark,
        });
        rendered++;
        if (f % 4 === 0) {
          onProgress?.(
            Math.min(96, 10 + Math.round((rendered / totalFrames) * 86)),
            `Membuat video polos adegan ${sIdx + 1}/${story.scenes.length}...`
          );
        }
        await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
      }
    }
    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: chosen.mime }));
    });
    recorder.stop();
    const finalBlob = await done;
    audioCtx?.close().catch(() => undefined);
    onProgress?.(100, "Video narator polos siap!");
    return {
      blob: finalBlob,
      ext: chosen.ext,
      mimeType: chosen.mime,
      durationSec: totalDurationSec,
      sceneDurs,
      narratedCount,
    };
  } catch (err) {
    if (recorder.state !== "inactive") recorder.stop();
    audioCtx?.close().catch(() => undefined);
    throw err;
  }
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function exportStoryFolderZip(options: {
  story: StoryItem;
  videoBlob?: Blob;
  videoExt?: "mp4" | "webm";
  sceneDurs?: number[];
  watermark?: WatermarkSettings | null;
  onProgress?: (label: string) => void;
}): Promise<string> {
  const { story, videoBlob, videoExt = "mp4", sceneDurs, watermark, onProgress } = options;
  const folder = story.folderName || sanitizeFolderName(story.title, story.createdAt, story.durationSec);
  const mp4Name = getStoryMp4FileName(story.title, videoExt);
  const zip = new JSZip();
  const root = zip.folder(folder)!;
  const sceneImgFolder = root.folder("gambar-adegan")!;

  onProgress?.("Menulis file cerita TXT dan subtitle SRT...");
  const txtContent = generateTxtContent(story);
  const srtContent = generateSrtContent(story, sceneDurs);
  root.file("cerita.txt", txtContent);
  root.file("subtitle.srt", srtContent);

  onProgress?.("Membuat buku cerita PDF...");
  const pdfBlob = await generatePdfBlob(story);
  root.file("cerita.pdf", pdfBlob);

  onProgress?.("Menyimpan sampul, acuan karakter, dan gambar adegan JPG...");
  const coverData = await fetchImageAsDataUrl(story.coverUrl);
  let coverJpgBlob: Blob | null = null;
  if (coverData) {
    coverJpgBlob = await renderWatermarkedJpegBlob(coverData, watermark).catch(() =>
      dataUrlToJpegBlob(coverData)
    );
    root.file("sampul.jpg", coverJpgBlob);
  }

  let charRefBlob: Blob | null = null;
  const charRefData = await fetchImageAsDataUrl(story.characterSheetUrl);
  if (charRefData) {
    charRefBlob = await dataUrlToJpegBlob(charRefData).catch(() => null);
    if (charRefBlob) root.file("karakter-acuan.jpg", charRefBlob);
  }

  const sceneBlobs: Array<{ num: number; jpg?: Blob; wav?: Blob }> = [];
  const decodedForMerge = await decodeSceneAudioBuffers(story);
  const resolvedDurs =
    sceneDurs && sceneDurs.length === story.scenes.length
      ? sceneDurs
      : computeSynchronizedSceneDurations(
          story,
          decodedForMerge.map((b) => (b ? b.duration : null))
        );
  const fullNarratorWav = mergeSceneAudioToWavBlob(decodedForMerge, resolvedDurs);
  if (fullNarratorWav) {
    root.file("audio-narator.wav", fullNarratorWav);
  }

  for (const sc of story.scenes) {
    const imgData =
      story.imageSourceMode === "narator_only" ? null : await fetchImageAsDataUrl(sc.imageUrl);
    let jpg: Blob | undefined;
    if (imgData) {
      jpg = await renderWatermarkedJpegBlob(imgData, watermark).catch(() =>
        dataUrlToJpegBlob(imgData)
      );
      sceneImgFolder.file(`adegan-${String(sc.sceneNumber).padStart(2, "0")}.jpg`, jpg);
    }
    let wav: Blob | undefined;
    if (sc.audioUrl?.startsWith("data:audio/")) {
      const b64 = sc.audioUrl.split(",")[1];
      if (b64) {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        wav = new Blob([bytes], { type: "audio/wav" });
        sceneImgFolder.file(`audio-adegan-${String(sc.sceneNumber).padStart(2, "0")}.wav`, wav);
      }
    }
    sceneBlobs.push({ num: sc.sceneNumber, jpg, wav });
  }

  if (videoBlob) {
    root.file(mp4Name, videoBlob);
  }

  if (isNativeAndroid()) {
    onProgress?.("Menyimpan video dan file cerita ke folder HP...");
    let videoSaved = false;
    let savedCount = 0;

    if (videoBlob) {
      const vMime = videoExt === "mp4" ? "video/mp4" : "video/webm";
      onProgress?.(`Menyimpan ${mp4Name} ke folder HP...`);
      videoSaved = await nativeSaveFile(folder, mp4Name, videoBlob, vMime);
      if (videoSaved) savedCount++;
    }

    if (await nativeSaveFile(folder, "cerita.txt", new Blob([txtContent], { type: "text/plain" }), "text/plain")) savedCount++;
    if (await nativeSaveFile(folder, "subtitle.srt", new Blob([srtContent], { type: "text/plain" }), "application/x-subrip")) savedCount++;
    if (await nativeSaveFile(folder, "cerita.pdf", pdfBlob, "application/pdf")) savedCount++;

    if (coverJpgBlob) {
      if (await nativeSaveFile(folder, "sampul.jpg", coverJpgBlob, "image/jpeg")) savedCount++;
    }
    if (charRefBlob) {
      if (await nativeSaveFile(folder, "karakter-acuan.jpg", charRefBlob, "image/jpeg")) savedCount++;
    }

    if (fullNarratorWav) {
      if (await nativeSaveFile(folder, "audio-narator.wav", fullNarratorWav, "audio/wav")) savedCount++;
    }

    for (const item of sceneBlobs) {
      if (item.jpg) {
        const ok = await nativeSaveFile(
          `${folder}/gambar-adegan`,
          `adegan-${String(item.num).padStart(2, "0")}.jpg`,
          item.jpg,
          "image/jpeg"
        );
        if (ok) savedCount++;
      }
      if (item.wav) {
        const ok = await nativeSaveFile(
          `${folder}/gambar-adegan`,
          `audio-adegan-${String(item.num).padStart(2, "0")}.wav`,
          item.wav,
          "audio/wav"
        );
        if (ok) savedCount++;
      }
    }

    if (savedCount > 0) {
      if (videoBlob && videoSaved) {
        return `Video ${mp4Name} dan ${savedCount - 1} file lainnya tersimpan di folder aktif (${folder}).`;
      }
      if (videoBlob && !videoSaved) {
        return `${savedCount} file tersimpan, tetapi ${mp4Name} gagal ditulis ke folder. Coba pilih folder lain atau gunakan Render Video Saja.`;
      }
      return `${savedCount} file cerita (PDF, TXT, SRT, JPG) tersimpan di folder aktif (${folder}).`;
    }
  }

  // Try writing directly to user-selected real folder (File System Access API) if granted
  try {
    const handle = await getDirectoryHandle();
    if (handle) {
      const perm = await (handle as unknown as { queryPermission?: (o: { mode: string }) => Promise<string> }).queryPermission?.({
        mode: "readwrite",
      });
      if (perm === "granted") {
        onProgress?.("Menyimpan langsung ke folder pilihan Anda...");
        const subDir = await handle.getDirectoryHandle(folder, { create: true });
        const imgDir = await subDir.getDirectoryHandle("gambar-adegan", { create: true });
        for (const [name, entry] of Object.entries(root.files)) {
          if (entry.dir) continue;
          const rel = name.replace(`${folder}/`, "");
          const blob = await entry.async("blob");
          if (rel.startsWith("gambar-adegan/")) {
            const fh = await imgDir.getFileHandle(rel.replace("gambar-adegan/", ""), { create: true });
            const writable = await fh.createWritable();
            await writable.write(blob);
            await writable.close();
          } else {
            const fh = await subDir.getFileHandle(rel, { create: true });
            const writable = await fh.createWritable();
            await writable.write(blob);
            await writable.close();
          }
        }
        return `Tersimpan langsung ke folder ${handle.name}/${folder}`;
      }
    }
  } catch {
    // Fallback to standard browser ZIP download
  }

  onProgress?.("Membungkus folder cerita menjadi ZIP...");
  const zipBlob = await zip.generateAsync({ type: "blob" });
  triggerDownload(zipBlob, `${folder}.zip`);
  return `Folder ${folder}.zip berhasil diunduh`;
}

export async function saveStoryPartsToMasterFolder(
  story: StoryItem,
  onProgress?: (label: string) => void,
  watermark?: WatermarkSettings | null,
  options?: {
    videoBlob?: Blob;
    videoExt?: "mp4" | "webm";
    sceneDurs?: number[];
    decodedScenes?: Array<AudioBuffer | null>;
    fullNarratorWav?: Blob | null;
  }
): Promise<number> {
  const folder = story.folderName || sanitizeFolderName(story.title, story.createdAt, story.durationSec);
  const skipImages = story.imageSourceMode === "narator_only";
  const decoded = options?.decodedScenes ?? (await decodeSceneAudioBuffers(story));
  const sceneDurs =
    options?.sceneDurs && options.sceneDurs.length === story.scenes.length
      ? options.sceneDurs
      : computeSynchronizedSceneDurations(
          story,
          decoded.map((b) => (b ? b.duration : null))
        );
  const fullNarratorWav =
    options?.fullNarratorWav !== undefined
      ? options.fullNarratorWav
      : mergeSceneAudioToWavBlob(decoded, sceneDurs);
  const srtBlob = new Blob([generateSrtContent(story, sceneDurs)], {
    type: "application/x-subrip",
  });
  const txtBlob = new Blob([generateTxtContent(story)], { type: "text/plain" });
  const videoName = options?.videoBlob
    ? getStoryMp4FileName(story.title, options.videoExt || "mp4")
    : "";
  let savedCount = 0;

  // Fast write of every story part into MasterFolder/<folder>/ on Android APK
  if (isNativeAndroid()) {
    onProgress?.(`Menyimpan narator & subtitle ke folder ${folder}...`);
    if (await nativeSaveFile(folder, "cerita.txt", txtBlob, "text/plain")) savedCount++;
    if (await nativeSaveFile(folder, "subtitle.srt", srtBlob, "application/x-subrip")) savedCount++;
    if (fullNarratorWav) {
      if (await nativeSaveFile(folder, "audio-narator.wav", fullNarratorWav, "audio/wav")) {
        savedCount++;
      }
    }
    if (options?.videoBlob && videoName) {
      const vMime = options.videoExt === "webm" ? "video/webm" : "video/mp4";
      if (await nativeSaveFile(folder, videoName, options.videoBlob, vMime)) {
        savedCount++;
      }
    }

    if (!skipImages) {
      const coverData = await fetchImageAsDataUrl(story.coverUrl);
      if (coverData) {
        const coverBlob = await renderWatermarkedJpegBlob(coverData, watermark).catch(() =>
          dataUrlToJpegBlob(coverData)
        );
        if (await nativeSaveFile(folder, "sampul.jpg", coverBlob, "image/jpeg")) {
          savedCount++;
        }
      }

      const charRefData = await fetchImageAsDataUrl(story.characterSheetUrl);
      if (charRefData) {
        const charBlob = await dataUrlToJpegBlob(charRefData).catch(() => null);
        if (charBlob && (await nativeSaveFile(folder, "karakter-acuan.jpg", charBlob, "image/jpeg"))) {
          savedCount++;
        }
      }
    }

    const audioSubDir = skipImages ? "audio-adegan" : "gambar-adegan";
    for (const sc of story.scenes) {
      if (!skipImages) {
        const imgData = await fetchImageAsDataUrl(sc.imageUrl);
        if (imgData) {
          const sceneBlob = await renderWatermarkedJpegBlob(imgData, watermark).catch(() =>
            dataUrlToJpegBlob(imgData)
          );
          const ok = await nativeSaveFile(
            `${folder}/gambar-adegan`,
            `adegan-${String(sc.sceneNumber).padStart(2, "0")}.jpg`,
            sceneBlob,
            "image/jpeg"
          );
          if (ok) savedCount++;
        }
      }
      if (sc.audioUrl?.startsWith("data:audio/")) {
        const buf = dataUrlToArrayBuffer(sc.audioUrl);
        if (buf && buf.byteLength > 0) {
          const wavBlob = new Blob([buf], { type: "audio/wav" });
          const ok = await nativeSaveFile(
            `${folder}/${audioSubDir}`,
            `audio-adegan-${String(sc.sceneNumber).padStart(2, "0")}.wav`,
            wavBlob,
            "audio/wav"
          );
          if (ok) savedCount++;
        }
      }
    }
    return savedCount;
  }

  // On desktop Chromium, write straight into the granted Master Folder handle if available
  try {
    const handle = await getDirectoryHandle();
    if (handle) {
      const perm = await (
        handle as unknown as { queryPermission?: (o: { mode: string }) => Promise<string> }
      ).queryPermission?.({ mode: "readwrite" });
      if (perm === "granted") {
        const subDir = await handle.getDirectoryHandle(folder, { create: true });
        const partDir = await subDir.getDirectoryHandle(
          skipImages ? "audio-adegan" : "gambar-adegan",
          { create: true }
        );
        const writePart = async (dir: FileSystemDirectoryHandle, name: string, blob: Blob) => {
          const fh = await dir.getFileHandle(name, { create: true });
          const w = await fh.createWritable();
          await w.write(blob);
          await w.close();
          savedCount++;
        };
        await writePart(subDir, "cerita.txt", txtBlob);
        await writePart(subDir, "subtitle.srt", srtBlob);
        if (fullNarratorWav) {
          await writePart(subDir, "audio-narator.wav", fullNarratorWav);
        }
        if (options?.videoBlob && videoName) {
          await writePart(subDir, videoName, options.videoBlob);
        }
        if (!skipImages) {
          const coverData = await fetchImageAsDataUrl(story.coverUrl);
          if (coverData) {
            const coverBlob = await renderWatermarkedJpegBlob(coverData, watermark).catch(() =>
              dataUrlToJpegBlob(coverData)
            );
            await writePart(subDir, "sampul.jpg", coverBlob);
          }
          const charRefData = await fetchImageAsDataUrl(story.characterSheetUrl);
          if (charRefData) {
            const charBlob = await dataUrlToJpegBlob(charRefData).catch(() => null);
            if (charBlob) await writePart(subDir, "karakter-acuan.jpg", charBlob);
          }
        }
        for (const sc of story.scenes) {
          if (!skipImages) {
            const imgData = await fetchImageAsDataUrl(sc.imageUrl);
            if (imgData) {
              const sceneBlob = await renderWatermarkedJpegBlob(imgData, watermark).catch(() =>
                dataUrlToJpegBlob(imgData)
              );
              await writePart(partDir, `adegan-${String(sc.sceneNumber).padStart(2, "0")}.jpg`, sceneBlob);
            }
          }
          if (sc.audioUrl?.startsWith("data:audio/")) {
            const buf = dataUrlToArrayBuffer(sc.audioUrl);
            if (buf && buf.byteLength > 0) {
              const wavBlob = new Blob([buf], { type: "audio/wav" });
              await writePart(partDir, `audio-adegan-${String(sc.sceneNumber).padStart(2, "0")}.wav`, wavBlob);
            }
          }
        }
      }
    }
  } catch {
    // ignore if browser doesn't support File System Access API
  }
  return savedCount;
}
