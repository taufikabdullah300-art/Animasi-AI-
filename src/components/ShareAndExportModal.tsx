import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Film,
  FolderDown,
  Image as ImageIcon,
  Share2,
  X,
} from "lucide-react";
import { ExportAspect, ExportQuality, StoryItem } from "../types";
import {
  estimateVideoSizeMb,
  exportStoryFolderZip,
  generatePdfBlob,
  renderStoryVideoBlob,
  sanitizeFolderName,
  triggerDownload,
} from "../lib/exporter";
import {
  formatDurationLabel,
  getPlatformPreset,
  getResolutionLabel,
} from "../lib/constants";
import { isNativeAndroid, nativeSaveFile, nativeShareContent } from "../lib/nativeBridge";

interface ShareAndExportModalProps {
  story: StoryItem;
  initialMode?: "share" | "export";
  onClose: () => void;
}

export function ShareAndExportModal({
  story,
  initialMode = "share",
  onClose,
}: ShareAndExportModalProps) {
  const [mode, setMode] = useState<"share" | "export">(initialMode);
  const [caption, setCaption] = useState(
    `${story.title}\n\nPesan moral: ${story.moralMessage}\n\nDibuat dengan Dongeng Animasi AI.`
  );
  const [ytTitle, setYtTitle] = useState(story.title);
  const [ytDesc, setYtDesc] = useState(story.youtubeDescription || caption);
  const [shareItemType, setShareItemType] = useState<"video" | "pdf" | "cover">("video");

  const initialAspect: ExportAspect =
    story.targetAspect || (story.targetPlatform ? getPlatformPreset(story.targetPlatform).aspect : "16:9");
  const [quality, setQuality] = useState<ExportQuality>("720p");
  const [aspect, setAspect] = useState<ExportAspect>(initialAspect);
  const [fitTo30Sec, setFitTo30Sec] = useState<boolean>(
    story.targetPlatform === "wa_status" || (initialAspect === "9:16" && story.durationSec <= 30)
  );
  const [isRendering, setIsRendering] = useState(false);
  const [renderPercent, setRenderPercent] = useState(0);
  const [renderLabel, setRenderLabel] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const videoCacheRef = useRef<{
    key: string;
    result: {
      blob: Blob;
      ext: "mp4" | "webm";
      mimeType: string;
      durationSec: number;
      sceneDurs: number[];
    };
  } | null>(null);

  const effectiveDurationSec =
    fitTo30Sec && story.durationSec > 30 ? 30 : story.durationSec;
  const estimatedMb = estimateVideoSizeMb(effectiveDurationSec, quality, aspect);
  const resLabel = getResolutionLabel(quality, aspect);

  const getOrRenderVideo = async (
    signal: AbortSignal
  ): Promise<{
    blob: Blob;
    ext: "mp4" | "webm";
    mimeType: string;
    durationSec: number;
    sceneDurs: number[];
  }> => {
    const maxDur = fitTo30Sec && story.durationSec > 30 ? 30 : undefined;
    const cacheKey = `${story.id}_${quality}_${aspect}_${maxDur || "full"}`;
    if (videoCacheRef.current?.key === cacheKey) {
      return videoCacheRef.current.result;
    }
    const video = await renderStoryVideoBlob({
      story,
      quality,
      aspect,
      maxTotalDurationSec: maxDur,
      signal,
      onProgress: (pct, lbl) => {
        setRenderPercent(pct);
        setRenderLabel(lbl);
      },
    });
    videoCacheRef.current = { key: cacheKey, result: video };
    return video;
  };

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setStatusNote(`${label} berhasil disalin.`);
    } catch {
      setStatusNote("Teks siap disalin manual dari kolom di atas.");
    }
  };

  const handleDownloadSelected = async () => {
    setStatusNote("");
    const folder = story.folderName || sanitizeFolderName(story.title);
    if (shareItemType === "pdf") {
      setStatusNote("Menyiapkan file buku cerita PDF...");
      const pdf = await generatePdfBlob(story);
      if (isNativeAndroid()) {
        await nativeSaveFile(folder, "cerita.pdf", pdf, "application/pdf");
        setStatusNote(`File PDF tersimpan di folder ${folder}.`);
      } else {
        triggerDownload(pdf, `${folder}.pdf`);
        setStatusNote("File PDF cerita berhasil diunduh.");
      }
      return;
    }
    if (shareItemType === "cover") {
      const res = await fetch(story.coverUrl);
      const blob = await res.blob();
      if (isNativeAndroid()) {
        await nativeSaveFile(folder, "sampul.jpg", blob, "image/jpeg");
        setStatusNote(`Gambar sampul tersimpan di folder ${folder}.`);
      } else {
        triggerDownload(blob, `${folder}.jpg`);
        setStatusNote("Gambar sampul berhasil diunduh.");
      }
      return;
    }
    await handleRenderVideo(false);
  };

  const handlePlatformShare = async (platform: string) => {
    setStatusNote("");
    const shareTitle = platform === "YouTube" ? ytTitle : story.title;
    const shareText = platform === "YouTube" ? `${ytTitle}\n\n${ytDesc}` : caption;
    const folder = story.folderName || sanitizeFolderName(story.title);

    if (isNativeAndroid()) {
      try {
        let blob: Blob | null = null;
        let fileName = "";
        let mimeType = "";

        if (shareItemType === "pdf") {
          setStatusNote(`Menyiapkan PDF untuk ${platform}...`);
          blob = await generatePdfBlob(story);
          fileName = `${folder}.pdf`;
          mimeType = "application/pdf";
        } else if (shareItemType === "cover") {
          setStatusNote(`Menyiapkan sampul untuk ${platform}...`);
          const res = await fetch(story.coverUrl);
          blob = await res.blob();
          fileName = `${folder}.jpg`;
          mimeType = "image/jpeg";
        } else {
          // Render (or reuse cached) real MP4 video before sharing to WA/IG/FB/YouTube
          setIsRendering(true);
          setRenderPercent(2);
          setRenderLabel(`Menyiapkan video MP4 untuk ${platform}...`);
          const ac = new AbortController();
          abortRef.current = ac;
          try {
            const video = await getOrRenderVideo(ac.signal);
            blob = video.blob;
            fileName = `${folder}.${video.ext}`;
            mimeType = video.mimeType;
            setRenderLabel(`Mengirim video ke ${platform}...`);
          } finally {
            setIsRendering(false);
            abortRef.current = null;
          }
        }

        const ok = await nativeShareContent({
          platform,
          title: shareTitle,
          text: shareText,
          blob,
          fileName,
          mimeType,
        });
        if (ok) {
          setStatusNote(`Membuka ${platform}...`);
          return;
        }
      } catch (err) {
        setStatusNote(err instanceof Error ? err.message : `Gagal membuka ${platform}.`);
        return;
      }
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
        });
        setStatusNote(`Menu berbagi untuk ${platform} berhasil dibuka.`);
        return;
      } catch {
        // User cancelled or unsupported payload
      }
    }
    await copyText(shareText, `Teks untuk ${platform}`);
    setStatusNote(
      `Teks pendamping sudah disalin. Gunakan tombol Unduh File Terpilih untuk menyimpan dan membagikan ke ${platform}.`
    );
  };

  const handleRenderVideo = async (saveFullFolderZip: boolean) => {
    setStatusNote("");
    setIsRendering(true);
    setRenderPercent(2);
    setRenderLabel("Memulai proses render video MP4...");
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const video = await getOrRenderVideo(ac.signal);
      const folder = story.folderName || sanitizeFolderName(story.title);
      const baseName = `${folder}_${aspect.replace(":", "x")}_${quality}`;

      if (saveFullFolderZip) {
        const resultMsg = await exportStoryFolderZip({
          story,
          videoBlob: video.blob,
          videoExt: video.ext,
          sceneDurs: video.sceneDurs,
          onProgress: (lbl) => setRenderLabel(lbl),
        });
        setStatusNote(resultMsg);
      } else if (isNativeAndroid()) {
        setRenderLabel(`Menyimpan ${baseName}.${video.ext} ke folder HP...`);
        const saved = await nativeSaveFile(
          folder,
          `video_${aspect.replace(":", "x")}_${quality}.${video.ext}`,
          video.blob,
          video.mimeType
        );
        if (saved) {
          setStatusNote(
            `Video ${folder}_video_${aspect.replace(":", "x")}_${quality}.${video.ext} (${resLabel}, ${video.durationSec} detik) berhasil disimpan ke folder aktif!`
          );
        } else {
          setStatusNote(
            "Gagal menyimpan video ke folder aktif. Coba pilih ulang folder penyimpanan di Perpustakaan."
          );
        }
      } else {
        triggerDownload(video.blob, `${baseName}.${video.ext}`);
        setStatusNote(
          `Video ${baseName}.${video.ext} (${resLabel}, ${video.durationSec} detik) berhasil diunduh!`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Render dibatalkan.";
      setStatusNote(msg);
    } finally {
      setIsRendering(false);
      abortRef.current = null;
    }
  };

  const handleQuickFolderZip = async () => {
    await handleRenderVideo(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-3 pb-[max(env(safe-area-inset-bottom),16px)] pt-[max(env(safe-area-inset-top),16px)] backdrop-blur-sm">
      <div className="max-h-full w-full max-w-2xl overflow-y-auto rounded-[20px] bg-white p-5 sm:p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-[22px] font-bold text-[#33261A]">
              {mode === "share" ? "Bagikan Cerita" : "Ekspor Video & Folder"}
            </h2>
            <p className="truncate text-[13px] text-[#6E5D4E]">{story.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode switch */}
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-[14px] bg-[#FFF8EC] p-1">
          <button
            type="button"
            onClick={() => setMode("share")}
            className={`min-h-[46px] rounded-[11px] text-[14px] font-bold transition ${
              mode === "share" ? "bg-[#6C4CF1] text-white" : "text-[#33261A]"
            }`}
          >
            Bagikan
          </button>
          <button
            type="button"
            onClick={() => setMode("export")}
            className={`min-h-[46px] rounded-[11px] text-[14px] font-bold transition ${
              mode === "export" ? "bg-[#6C4CF1] text-white" : "text-[#33261A]"
            }`}
          >
            Ekspor Ukuran Lain
          </button>
        </div>

        {statusNote && (
          <div className="mb-4 flex items-start gap-2 rounded-[14px] bg-[#FFF1B8]/70 p-3.5 text-[14px] text-[#33261A]">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#6C4CF1]" />
            <span>{statusNote}</span>
          </div>
        )}

        {isRendering && (
          <div className="mb-4 space-y-2 rounded-[14px] bg-[#FFF8EC] p-4 border border-[#33261A]/10">
            <div className="flex justify-between gap-2 text-[14px] font-bold">
              <span className="min-w-0 truncate">{renderLabel}</span>
              <span className="shrink-0 text-[#6C4CF1] tabular-nums">{renderPercent}%</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-[#FFF1B8]">
              <div
                className="h-full bg-[#6C4CF1] transition-all"
                style={{ width: `${renderPercent}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-[12px] border border-red-200 bg-white text-[14px] font-bold text-red-700"
            >
              Batal Render
            </button>
          </div>
        )}

        {mode === "share" ? (
          <div className="space-y-5">
            {/* Pilih isi */}
            <div>
              <p className="mb-2 text-[14px] font-bold text-[#33261A]">Pilih file yang ingin dibagikan</p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "video" as const, label: "Video", icon: Film },
                  { id: "pdf" as const, label: "PDF Cerita", icon: FileText },
                  { id: "cover" as const, label: "Sampul Saja", icon: ImageIcon },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = shareItemType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setShareItemType(opt.id)}
                      className={`flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] text-[14px] font-bold ${
                        active ? "bg-[#2FA8FF] text-white" : "bg-[#FFF8EC] text-[#33261A]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Platform buttons */}
            <div>
              <p className="mb-2 text-[14px] font-bold text-[#33261A]">Bagikan ke aplikasi</p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  { name: "WhatsApp", color: "bg-emerald-600" },
                  { name: "Instagram", color: "bg-pink-600" },
                  { name: "Facebook", color: "bg-blue-600" },
                  { name: "YouTube", color: "bg-red-600" },
                  { name: "Bagikan Lainnya", color: "bg-[#6C4CF1]" },
                ].map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handlePlatformShare(p.name)}
                    className={`flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] px-3 text-[14px] font-bold text-white ${p.color} hover:opacity-90`}
                  >
                    <Share2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Editable companion caption */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[14px] font-bold text-[#33261A]">Teks pendamping (bisa diubah)</label>
                <button
                  type="button"
                  onClick={() => copyText(caption, "Teks pendamping")}
                  className="flex items-center gap-1 text-[13px] font-bold text-[#6C4CF1]"
                >
                  <Copy className="h-4 w-4" />
                  <span>Salin</span>
                </button>
              </div>
              <textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 p-3 text-[14px] outline-none focus:border-[#6C4CF1]"
              />
            </div>

            {/* YouTube metadata */}
            <div className="rounded-[16px] bg-[#FFF8EC] p-4 space-y-2.5 border border-[#33261A]/10">
              <p className="text-[14px] font-bold text-[#33261A]">Siap Upload ke YouTube</p>
              <div className="flex gap-3">
                <img
                  src={story.coverUrl}
                  alt="Thumbnail YouTube"
                  className="h-20 w-32 shrink-0 rounded-[10px] object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-[#33261A]/15 bg-white px-3 text-[13px]"
                    aria-label="Judul YouTube"
                  />
                  <textarea
                    rows={2}
                    value={ytDesc}
                    onChange={(e) => setYtDesc(e.target.value)}
                    className="w-full rounded-[10px] border border-[#33261A]/15 bg-white p-2 text-[12px]"
                    aria-label="Deskripsi YouTube"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isRendering}
                onClick={handleDownloadSelected}
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-4 text-[15px] font-bold text-white hover:bg-[#EA7121] disabled:opacity-60"
              >
                <Download className="h-5 w-5" />
                <span>
                  {shareItemType === "video" ? "Simpan Video MP4" : "Simpan File Terpilih"}
                </span>
              </button>
              <button
                type="button"
                disabled={isRendering}
                onClick={handleQuickFolderZip}
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-[#6C4CF1]/25 bg-white px-4 text-[15px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/5 disabled:opacity-60"
              >
                <FolderDown className="h-5 w-5" />
                <span>Simpan Video MP4 + Folder</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-[14px] font-bold text-[#33261A]">Kualitas Video</p>
              <div className="grid grid-cols-2 gap-2.5">
                {(["720p", "1080p"] as ExportQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuality(q)}
                    className={`min-h-[54px] rounded-[14px] text-[15px] font-bold ${
                      quality === q ? "bg-[#6C4CF1] text-white" : "bg-[#FFF8EC] text-[#33261A]"
                    }`}
                  >
                    {q} {q === "1080p" ? "(Tajam)" : "(Hemat)"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[14px] font-bold text-[#33261A]">Ukuran Rasio Layar</p>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: "16:9" as const, sub: "YouTube" },
                  { id: "9:16" as const, sub: "Status WA / Reels" },
                  { id: "1:1" as const, sub: "Postingan" },
                ].map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAspect(a.id)}
                    className={`flex min-h-[70px] flex-col items-center justify-center rounded-[14px] px-2 text-center ${
                      aspect === a.id ? "bg-[#2FA8FF] text-white" : "bg-[#FFF8EC] text-[#33261A]"
                    }`}
                  >
                    <span className="text-[15px] font-bold tabular-nums">{a.id}</span>
                    <span className="text-[11px] font-semibold opacity-90">{a.sub}</span>
                    <span className="text-[11px] opacity-80 tabular-nums">
                      {getResolutionLabel(quality, a.id)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {aspect === "9:16" && story.durationSec > 30 && (
              <label className="flex cursor-pointer items-start gap-3 rounded-[14px] bg-[#FFF8EC] p-3.5 border border-[#6C4CF1]/20">
                <input
                  type="checkbox"
                  checked={fitTo30Sec}
                  onChange={(e) => setFitTo30Sec(e.target.checked)}
                  className="mt-1 h-5 w-5 accent-[#6C4CF1]"
                />
                <span className="text-[13px] text-[#33261A]">
                  <strong className="block">Paskan ke 30 detik (Status WA)</strong>
                  Otomatis menyesuaikan durasi slide, narasi, dan subtitle agar pas satu Status WhatsApp tanpa terpotong.
                </span>
              </label>
            )}

            <div className="rounded-[14px] bg-[#FFF1B8]/70 px-4 py-3 text-[14px] font-bold text-[#33261A] tabular-nums">
              Resolusi {resLabel} ({aspect}) · Durasi {formatDurationLabel(effectiveDurationSec)} · sekitar{" "}
              {estimatedMb} MB
            </div>

            {!isRendering && (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleRenderVideo(false)}
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-4 text-[15px] font-bold text-white hover:bg-[#EA7121]"
                >
                  <Film className="h-5 w-5" />
                  <span>Render Video Saja</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRenderVideo(true)}
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-4 text-[15px] font-bold text-white hover:bg-[#5436D6]"
                >
                  <FolderDown className="h-5 w-5" />
                  <span>Render + Semua File</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
