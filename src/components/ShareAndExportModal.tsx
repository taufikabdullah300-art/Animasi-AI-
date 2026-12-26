import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Film,
  FolderDown,
  Image as ImageIcon,
  ImagePlus,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { ExportAspect, ExportQuality, StoryItem, WatermarkSettings } from "../types";
import {
  estimateVideoSizeMb,
  exportStoryFolderZip,
  generatePdfBlob,
  getStoryMp4FileName,
  renderPlainNarratorVideoBlob,
  renderStoryVideoBlob,
  sanitizeFolderName,
  triggerDownload,
} from "../lib/exporter";
import { renderWatermarkedJpegBlob } from "../lib/watermark";
import {
  APP_ICON_URL,
  formatDurationLabel,
  getPlatformPreset,
  getResolutionLabel,
} from "../lib/constants";
import {
  isNativeAndroid,
  nativeCanSynthesizeTts,
  nativeSaveFile,
  nativeShareContent,
} from "../lib/nativeBridge";
import { saveStory } from "../lib/storage";
import {
  fillMissingStoryNarration,
  getStoryApiBase,
  regenerateStorySvgIllustrations,
} from "../lib/storyMedia";

interface ShareAndExportModalProps {
  story: StoryItem;
  watermarkSettings?: WatermarkSettings;
  initialMode?: "share" | "export";
  onClose: () => void;
  onStoryUpdated?: (story: StoryItem) => void;
  onEditScenes?: (story: StoryItem) => void;
}

export function ShareAndExportModal({
  story,
  watermarkSettings,
  initialMode = "share",
  onClose,
  onStoryUpdated,
  onEditScenes,
}: ShareAndExportModalProps) {
  const [activeStory, setActiveStory] = useState<StoryItem>(story);
  useEffect(() => {
    setActiveStory(story);
  }, [story]);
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
  const [isFillingVoice, setIsFillingVoice] = useState(false);
  const [renderPercent, setRenderPercent] = useState(0);
  const [renderLabel, setRenderLabel] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const voiceAbortRef = useRef<AbortController | null>(null);
  const videoCacheRef = useRef<{
    key: string;
    result: {
      blob: Blob;
      ext: "mp4" | "webm";
      mimeType: string;
      durationSec: number;
      sceneDurs: number[];
      narratedCount: number;
    };
  } | null>(null);

  const effectiveDurationSec =
    fitTo30Sec && story.durationSec > 30 ? 30 : story.durationSec;
  const estimatedMb = estimateVideoSizeMb(effectiveDurationSec, quality, aspect);
  const resLabel = getResolutionLabel(quality, aspect);

  const needsStoryArtUpgrade =
    !activeStory.isSample &&
    activeStory.imageSourceMode !== "narator_only" &&
    activeStory.imageSourceMode !== "story_svg" &&
    activeStory.imageSourceMode !== "ai" &&
    activeStory.imageSourceMode !== "upload" &&
    activeStory.characterSheetUrl === APP_ICON_URL;

  const missingUploadCount = activeStory.scenes.filter((sc) => !sc.imageUrl).length;
  const filledImgCount = activeStory.scenes.length - missingUploadCount;

  const missingAudioCount = activeStory.scenes.filter(
    (sc) => !sc.audioUrl && sc.narration?.trim()
  ).length;

  const getOrRenderVideo = async (
    signal: AbortSignal
  ): Promise<{
    blob: Blob;
    ext: "mp4" | "webm";
    mimeType: string;
    durationSec: number;
    sceneDurs: number[];
    narratedCount: number;
  }> => {
    let workingStory = activeStory;

    // Always fill missing narration audio (Gemini TTS when online, automatic offline Android Indonesian TTS fallback!)
    if (
      (navigator.onLine || nativeCanSynthesizeTts()) &&
      workingStory.scenes.some((sc) => !sc.audioUrl && sc.narration?.trim())
    ) {
      const voiceAc = new AbortController();
      voiceAbortRef.current = voiceAc;
      setIsFillingVoice(true);
      setRenderPercent(3);
      setRenderLabel("Melengkapi suara narator (cepat)...");
      try {
        const filled = await fillMissingStoryNarration(
          getStoryApiBase(),
          workingStory,
          (pct, lbl) => {
            setRenderPercent(Math.max(3, Math.round(pct * 0.14)));
            setRenderLabel(lbl);
          },
          () => signal.aborted || voiceAc.signal.aborted,
          {
            signal: voiceAc.signal,
            timeoutMs: 8000,
            maxRetry: 0,
            gapMs: 350,
            maxConsecutiveFailures: 1,
          }
        );
        if (signal.aborted) {
          throw new Error("Render dibatalkan oleh pengguna.");
        }
        if (filled.filledCount > 0) {
          workingStory = filled.story;
          setActiveStory(workingStory);
          await saveStory(workingStory);
          onStoryUpdated?.(workingStory);
          videoCacheRef.current = null;
        }
      } finally {
        setIsFillingVoice(false);
        voiceAbortRef.current = null;
      }
    }

    const maxDur = fitTo30Sec && workingStory.durationSec > 30 ? 30 : undefined;
    const wmKey = watermarkSettings
      ? `${watermarkSettings.enabled}_${watermarkSettings.text}_${watermarkSettings.position}_${watermarkSettings.size}_${watermarkSettings.opacity}_${watermarkSettings.color}_${watermarkSettings.showBackground}`
      : "none";
    const cacheKey = `${workingStory.id}_${quality}_${aspect}_${maxDur || "full"}_${
      workingStory.scenes.filter((s) => Boolean(s.audioUrl)).length
    }_${workingStory.imageSourceMode || ""}_${wmKey}`;
    if (videoCacheRef.current?.key === cacheKey) {
      return videoCacheRef.current.result;
    }
    const video =
      workingStory.imageSourceMode === "narator_only"
        ? await renderPlainNarratorVideoBlob({
            story: workingStory,
            aspect,
            watermark: watermarkSettings,
            signal,
            onProgress: (pct, lbl) => {
              setRenderPercent(pct);
              setRenderLabel(lbl);
            },
          })
        : await renderStoryVideoBlob({
            story: workingStory,
            quality,
            aspect,
            watermark: watermarkSettings,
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

  const handleUpgradeStoryArt = async (onlyMissing = false) => {
    if (!navigator.onLine) {
      setStatusNote("Sambungkan internet terlebih dahulu untuk membuat gambar AI sesuai cerita.");
      return;
    }
    setStatusNote("");
    setIsRendering(true);
    setRenderPercent(5);
    setRenderLabel(
      onlyMissing
        ? "Melengkapi adegan yang belum punya karakter AI..."
        : "Membuat ilustrasi kartun AI sesuai tokoh & alur cerita..."
    );
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const upgraded = await regenerateStorySvgIllustrations(
        getStoryApiBase(),
        activeStory,
        aspect,
        (pct, lbl) => {
          setRenderPercent(pct);
          setRenderLabel(lbl);
        },
        () => ac.signal.aborted,
        ac.signal,
        onlyMissing
      );
      if (ac.signal.aborted) {
        setStatusNote("Pembaruan ilustrasi dibatalkan.");
        return;
      }
      setActiveStory(upgraded.story);
      await saveStory(upgraded.story);
      onStoryUpdated?.(upgraded.story);
      videoCacheRef.current = null;
      setStatusNote(
        upgraded.generatedCount > 0
          ? `Berhasil mengganti ${upgraded.generatedCount} adegan dengan ilustrasi AI sesuai cerita!`
          : "Server ilustrasi sedang sibuk. Coba lagi sebentar."
      );
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : "Gagal memperbarui ilustrasi.");
    } finally {
      setIsRendering(false);
      abortRef.current = null;
    }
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
    const folder = activeStory.folderName || sanitizeFolderName(activeStory.title);
    if (shareItemType === "pdf") {
      setStatusNote("Menyiapkan file buku cerita PDF...");
      const pdf = await generatePdfBlob(activeStory);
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
      const blob = await renderWatermarkedJpegBlob(activeStory.coverUrl, watermarkSettings).catch(
        async () => (await fetch(activeStory.coverUrl)).blob()
      );
      if (isNativeAndroid()) {
        await nativeSaveFile(folder, "sampul.jpg", blob, "image/jpeg");
        setStatusNote(`Gambar sampul ber-watermark tersimpan di folder ${folder}.`);
      } else {
        triggerDownload(blob, `${folder}-sampul.jpg`);
        setStatusNote("Gambar sampul ber-watermark berhasil diunduh.");
      }
      return;
    }
    await handleRenderVideo(false);
  };

  const handlePlatformShare = async (platform: string) => {
    setStatusNote("");
    const shareTitle = platform === "YouTube" ? ytTitle : activeStory.title;
    const shareText = platform === "YouTube" ? `${ytTitle}\n\n${ytDesc}` : caption;
    const folder = activeStory.folderName || sanitizeFolderName(activeStory.title, activeStory.createdAt, activeStory.durationSec);

    if (isNativeAndroid()) {
      try {
        let blob: Blob | null = null;
        let fileName = "";
        let mimeType = "";

        if (shareItemType === "pdf") {
          setStatusNote(`Menyiapkan PDF untuk ${platform}...`);
          blob = await generatePdfBlob(activeStory);
          fileName = `${folder}.pdf`;
          mimeType = "application/pdf";
        } else if (shareItemType === "cover") {
          setStatusNote(`Menyiapkan sampul untuk ${platform}...`);
          blob = await renderWatermarkedJpegBlob(activeStory.coverUrl, watermarkSettings).catch(
            async () => (await fetch(activeStory.coverUrl)).blob()
          );
          fileName = `${folder}-sampul.jpg`;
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
      const folder = activeStory.folderName || sanitizeFolderName(activeStory.title, activeStory.createdAt, activeStory.durationSec);
      const mp4Name = getStoryMp4FileName(activeStory.title, video.ext);
      const sizeMb = Math.max(0.1, Number((video.blob.size / (1024 * 1024)).toFixed(1)));

      if (saveFullFolderZip) {
        const resultMsg = await exportStoryFolderZip({
          story: activeStory,
          videoBlob: video.blob,
          videoExt: video.ext,
          sceneDurs: video.sceneDurs,
          watermark: watermarkSettings,
          onProgress: (lbl) => setRenderLabel(lbl),
        });
        setStatusNote(resultMsg);
      } else if (isNativeAndroid()) {
        setRenderLabel(`Menyimpan ${mp4Name} ke folder HP...`);
        const saved = await nativeSaveFile(
          folder,
          mp4Name,
          video.blob,
          video.mimeType
        );
        if (saved) {
          const voiceNote =
            video.narratedCount > 0
              ? `${video.narratedCount}/${activeStory.scenes.length} suara narator`
              : "musik latar saja (suara AI sedang penuh/offline)";
          setStatusNote(
            `Berhasil! File ${mp4Name} (${resLabel}, ${video.durationSec} detik, ${sizeMb} MB, ${voiceNote}) tersimpan di ${activeStory.folderLocation || "Master Folder"}/${folder}/${mp4Name}`
          );
        } else {
          setStatusNote(
            "Gagal menyimpan video ke folder aktif. Coba pilih ulang folder penyimpanan di Perpustakaan."
          );
        }
      } else {
        triggerDownload(video.blob, mp4Name);
        const voiceNote =
          video.narratedCount > 0
            ? `${video.narratedCount}/${activeStory.scenes.length} suara narator`
            : "musik latar saja (suara AI sedang penuh/offline)";
        setStatusNote(
          `Video ${mp4Name} (${resLabel}, ${video.durationSec} detik, ${sizeMb} MB, ${voiceNote}) berhasil diunduh!`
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
            {isFillingVoice && (
              <button
                type="button"
                onClick={() => voiceAbortRef.current?.abort()}
                className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-[12px] bg-[#6C4CF1] px-3 text-[13px] font-bold text-white hover:bg-[#5436D6]"
              >
                Lewati &amp; Render MP4 Sekarang
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                voiceAbortRef.current?.abort();
                abortRef.current?.abort();
              }}
              className="mt-1 flex min-h-[46px] w-full items-center justify-center rounded-[12px] border border-red-200 bg-white text-[14px] font-bold text-red-700"
            >
              Batal Render
            </button>
          </div>
        )}

        {mode === "share" ? (
          <div className="space-y-5">
            {(!activeStory.isSample || missingAudioCount > 0 || missingUploadCount > 0) && !isRendering && (
              <div className="space-y-2 rounded-[14px] bg-[#6C4CF1]/8 p-3.5 border border-[#6C4CF1]/20">
                {onEditScenes && !activeStory.isSample && (
                  <button
                    type="button"
                    onClick={() => onEditScenes(activeStory)}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-[14px] font-bold ${
                      activeStory.imageSourceMode === "upload" || missingUploadCount > 0
                        ? "bg-[#FF8A3D] text-white hover:bg-[#EA7121]"
                        : "border border-[#6C4CF1]/25 bg-white text-[#6C4CF1] hover:bg-[#6C4CF1]/5"
                    }`}
                  >
                    <ImagePlus className="h-4 w-4 shrink-0" />
                    <span>
                      {missingUploadCount > 0
                        ? `Upload Gambar Adegan (${filledImgCount}/${activeStory.scenes.length})`
                        : "Upload / Ganti Gambar Adegan"}
                    </span>
                  </button>
                )}
                {needsStoryArtUpgrade ? (
                  <>
                    <p className="text-[13px] text-[#33261A]">
                      Cerita ini masih memakai gambar contoh Miko. Ganti agar semua adegan cocok dengan cerita <strong>{activeStory.mainCharacter}</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleUpgradeStoryArt(false)}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white hover:bg-[#5436D6]"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Ganti ke Ilustrasi AI Sesuai Cerita</span>
                    </button>
                  </>
                ) : !activeStory.isSample && activeStory.imageSourceMode === "story_svg" ? (
                  <div className="space-y-2">
                    {activeStory.scenes.some((sc) => Boolean(sc.usedFallback)) && (
                      <button
                        type="button"
                        onClick={() => void handleUpgradeStoryArt(true)}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#6C4CF1] px-4 text-[13px] font-bold text-white hover:bg-[#5436D6]"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>
                          Lengkapi {activeStory.scenes.filter((sc) => Boolean(sc.usedFallback)).length} Adegan yang Kosong
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleUpgradeStoryArt(false)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] border border-[#6C4CF1]/25 bg-white px-4 text-[13px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/5"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Gambar Ulang Semua Kartun AI</span>
                    </button>
                  </div>
                ) : null}
                {missingAudioCount > 0 && (
                  <p className="text-[12px] font-semibold text-[#5C4B3B]">
                    {missingAudioCount} adegan belum punya rekaman suara — otomatis dilengkapi saat menyimpan Video MP4.
                  </p>
                )}
              </div>
            )}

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
                  { name: "TikTok", color: "bg-[#1F1F1F]" },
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
                {activeStory.coverUrl ? (
                  <img
                    src={activeStory.coverUrl}
                    alt="Thumbnail YouTube"
                    className="h-20 w-32 shrink-0 rounded-[10px] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-20 w-32 shrink-0 items-center justify-center rounded-[10px] bg-black text-[11px] font-bold text-[#FFC93D]">
                    Video Polos
                  </div>
                )}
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
