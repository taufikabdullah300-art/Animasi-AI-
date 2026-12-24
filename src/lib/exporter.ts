import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { ExportAspect, ExportQuality, SceneItem, StoryItem } from "../types";
import { getDirectoryHandle } from "./storage";
import { isNativeAndroid, nativeSaveFile } from "./nativeBridge";

export function sanitizeFolderName(title: string, isoDate?: string): string {
  const cleanTitle = title
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join("_");
  const datePart = (isoDate ? new Date(isoDate) : new Date()).toISOString().slice(0, 10);
  return `${cleanTitle || "Dongeng_AI"}_${datePart}`;
}

function formatSrtTime(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  const ms = Math.floor((totalSeconds % 1) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function generateSrtContent(story: StoryItem): string {
  let cursor = 0;
  return story.scenes
    .map((sc, i) => {
      const start = cursor;
      const dur = Math.max(3, sc.durationSec || story.sceneDurationSec || 5);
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

async function dataUrlToJpegBlob(dataUrl: string, quality = 0.92): Promise<Blob> {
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

function getVideoDimensions(quality: ExportQuality, aspect: ExportAspect): { width: number; height: number } {
  const base = quality === "1080p" ? 1080 : 720;
  if (aspect === "9:16") {
    return { width: base, height: Math.round((base * 16) / 9) };
  }
  if (aspect === "1:1") {
    return { width: base, height: base };
  }
  return { width: Math.round((base * 16) / 9), height: base };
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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
  panX: number
) {
  const imgRatio = (img.naturalWidth || 16) / (img.naturalHeight || 9);
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  if (imgRatio > canvasRatio) {
    drawH = h * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgRatio;
  }
  const x = (w - drawW) / 2 + panX;
  const y = (h - drawH) / 2;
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

export async function renderStoryVideoBlob(options: {
  story: StoryItem;
  quality: ExportQuality;
  aspect: ExportAspect;
  signal?: AbortSignal;
  onProgress?: (percent: number, label: string) => void;
}): Promise<{ blob: Blob; ext: "mp4" | "webm"; mimeType: string }> {
  const { story, quality, aspect, signal, onProgress } = options;
  const { width, height } = getVideoDimensions(quality, aspect);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas video tidak tersedia di peramban ini.");

  const fps = 24;
  const stream = canvas.captureStream(fps);

  // Add soft synthesized lullaby music track via Web Audio into MediaStreamDestination
  let audioCtx: AudioContext | null = null;
  try {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.08;
    masterGain.connect(dest);

    const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 523.25];
    const totalSec = story.scenes.reduce((s, sc) => s + Math.min(sc.durationSec || 5, 6), 0) + 3;
    const now = audioCtx.currentTime;
    let t = now;
    let ni = 0;
    while (t < now + totalSec) {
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

    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  } catch {
    // Continue video-only if AudioContext blocked
  }

  const preferredTypes = [
    { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" as const },
    { mime: "video/mp4", ext: "mp4" as const },
    { mime: "video/webm;codecs=vp9,opus", ext: "webm" as const },
    { mime: "video/webm", ext: "webm" as const },
  ];

  const chosen = preferredTypes.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
    mime: "video/webm",
    ext: "webm" as const,
  };

  const bitrate = quality === "1080p" ? 4_200_000 : 2_200_000;
  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: bitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const loadedImages: Array<HTMLImageElement | null> = [];
  for (let i = 0; i < story.scenes.length; i++) {
    onProgress?.(5, `Menyiapkan gambar adegan ${i + 1} dari ${story.scenes.length}...`);
    const img = await loadImageElement(story.scenes[i].imageUrl || story.coverUrl);
    loadedImages.push(img);
  }

  recorder.start(250);

  const sceneDurs = story.scenes.map((sc) => Math.max(2.5, Math.min(sc.durationSec || 4, 5)));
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
        const t = f / frames;
        ctx.fillStyle = "#1E1638";
        ctx.fillRect(0, 0, width, height);

        if (img) {
          const zoom = 1.0 + t * 0.08;
          const pan = (sIdx % 2 === 0 ? -1 : 1) * (t - 0.5) * width * 0.03;
          drawCoverImage(ctx, img, width, height, zoom, pan);
        }

        // Subtle atmospheric stars for moral/bintang scenes
        if (sc.effectType === "bintang" || sc.role === "Pesan Moral") {
          for (let st = 0; st < 12; st++) {
            const sx = ((st * 173 + f * 0.4) % width);
            const sy = ((st * 97) % (height * 0.55));
            const alpha = 0.4 + 0.5 * Math.sin(t * Math.PI * 4 + st);
            ctx.fillStyle = `rgba(255, 201, 61, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(3, width * 0.004), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Bottom dark scrim for subtitle legibility
        const scrim = ctx.createLinearGradient(0, height * 0.62, 0, height);
        scrim.addColorStop(0, "rgba(25, 16, 40, 0)");
        scrim.addColorStop(1, "rgba(25, 16, 40, 0.86)");
        ctx.fillStyle = scrim;
        ctx.fillRect(0, height * 0.62, width, height * 0.38);

        // Top scene indicator
        ctx.fillStyle = "rgba(35, 22, 60, 0.72)";
        ctx.font = `700 ${Math.round(height * 0.032)}px Nunito, sans-serif`;
        const tag = `Adegan ${sc.sceneNumber} dari ${story.scenes.length}`;
        const tw = ctx.measureText(tag).width + 32;
        ctx.fillRect(24, 24, tw, Math.round(height * 0.06));
        ctx.fillStyle = "#FFC93D";
        ctx.fillText(tag, 40, 24 + Math.round(height * 0.042));

        // Speech bubble dialogue pop
        if (sc.dialogue && t > 0.12 && t < 0.92) {
          const bFont = Math.round(height * 0.032);
          ctx.font = `700 ${bFont}px Nunito, sans-serif`;
          const maxBW = width * 0.52;
          const bLines = wrapCanvasText(ctx, `${sc.speaker}: "${sc.dialogue}"`, maxBW - 36);
          const bH = bLines.length * (bFont * 1.35) + 28;
          const bW = Math.min(maxBW, width * 0.72);
          const bx = width - bW - 28;
          const by = 28;
          ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
          ctx.beginPath();
          ctx.roundRect(bx, by, bW, bH, 20);
          ctx.fill();
          ctx.fillStyle = "#33261A";
          bLines.forEach((ln, idx) => {
            ctx.fillText(ln, bx + 18, by + 20 + (idx + 0.75) * bFont * 1.25);
          });
        }

        // Karaoke word-by-word yellow subtitle
        const subFont = Math.round(height * (aspect === "9:16" ? 0.034 : 0.042));
        ctx.font = `800 ${subFont}px Nunito, sans-serif`;
        const activeWordIdx = Math.min(words.length - 1, Math.floor(t * words.length));
        const subLines = wrapCanvasText(ctx, sc.narration, width * 0.84);
        let wordCursor = 0;
        const startY = height - Math.max(46, subLines.length * subFont * 1.32 + 26);

        subLines.forEach((line, lIdx) => {
          const lWords = line.split(/\s+/);
          const fullW = ctx.measureText(line).width;
          let drawX = (width - fullW) / 2;
          const drawY = startY + (lIdx + 0.8) * subFont * 1.3;
          lWords.forEach((wd) => {
            ctx.fillStyle = wordCursor === activeWordIdx ? "#FFC93D" : "#FFFFFF";
            ctx.fillText(wd, drawX, drawY);
            drawX += ctx.measureText(`${wd} `).width;
            wordCursor++;
          });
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
    return { blob: finalBlob, ext: chosen.ext, mimeType: chosen.mime };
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
  onProgress?: (label: string) => void;
}): Promise<string> {
  const { story, videoBlob, videoExt = "webm", onProgress } = options;
  const folder = story.folderName || sanitizeFolderName(story.title, story.createdAt);
  const zip = new JSZip();
  const root = zip.folder(folder)!;

  onProgress?.("Menulis file cerita TXT dan subtitle SRT...");
  root.file("cerita.txt", generateTxtContent(story));
  root.file("subtitle.srt", generateSrtContent(story));

  onProgress?.("Membuat buku cerita PDF...");
  const pdfBlob = await generatePdfBlob(story);
  root.file("cerita.pdf", pdfBlob);

  onProgress?.("Menyimpan sampul dan gambar adegan JPG...");
  const coverData = await fetchImageAsDataUrl(story.coverUrl);
  if (coverData) {
    root.file("sampul.jpg", await dataUrlToJpegBlob(coverData));
  }

  for (const sc of story.scenes) {
    const imgData = await fetchImageAsDataUrl(sc.imageUrl);
    if (imgData) {
      root.file(`adegan_${String(sc.sceneNumber).padStart(2, "0")}.jpg`, await dataUrlToJpegBlob(imgData));
    }
    if (sc.audioUrl?.startsWith("data:audio/")) {
      const b64 = sc.audioUrl.split(",")[1];
      if (b64) {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        root.file(`narator_adegan_${String(sc.sceneNumber).padStart(2, "0")}.wav`, bytes);
      }
    }
  }

  if (videoBlob) {
    root.file(`video_dongeng.${videoExt}`, videoBlob);
  }

  if (isNativeAndroid()) {
    onProgress?.("Menyimpan seluruh file cerita ke penyimpanan HP...");
    const saved = await Promise.all([
      nativeSaveFile(folder, "cerita.txt", new Blob([generateTxtContent(story)], { type: "text/plain" }), "text/plain"),
      nativeSaveFile(folder, "subtitle.srt", new Blob([generateSrtContent(story)], { type: "text/plain" }), "application/x-subrip"),
      nativeSaveFile(folder, "cerita.pdf", pdfBlob, "application/pdf"),
    ]);

    if (coverData) {
      await nativeSaveFile(folder, "sampul.jpg", await dataUrlToJpegBlob(coverData), "image/jpeg");
    }

    for (const sc of story.scenes) {
      const imgData = await fetchImageAsDataUrl(sc.imageUrl);
      if (imgData) {
        await nativeSaveFile(
          folder,
          `adegan_${String(sc.sceneNumber).padStart(2, "0")}.jpg`,
          await dataUrlToJpegBlob(imgData),
          "image/jpeg"
        );
      }
      if (sc.audioUrl?.startsWith("data:audio/")) {
        const b64 = sc.audioUrl.split(",")[1];
        if (b64) {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          await nativeSaveFile(
            folder,
            `narator_adegan_${String(sc.sceneNumber).padStart(2, "0")}.wav`,
            new Blob([bytes], { type: "audio/wav" }),
            "audio/wav"
          );
        }
      }
    }

    if (videoBlob) {
      const vMime = videoExt === "mp4" ? "video/mp4" : "video/webm";
      await nativeSaveFile(folder, `video_dongeng.${videoExt}`, videoBlob, vMime);
    }

    if (saved.some(Boolean)) {
      return `Semua file tersimpan di folder DongengAnimasiAI/${folder}`;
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
        for (const [name, entry] of Object.entries(root.files)) {
          if (entry.dir) continue;
          const shortName = name.replace(`${folder}/`, "");
          const fh = await subDir.getFileHandle(shortName, { create: true });
          const writable = await fh.createWritable();
          const blob = await entry.async("blob");
          await writable.write(blob);
          await writable.close();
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
