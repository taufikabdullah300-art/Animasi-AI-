import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Film,
  RotateCcw,
  Save,
  Stamp,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { WatermarkSettings } from "../types";
import { MIKO_IMAGES } from "../lib/constants";
import {
  DEFAULT_WATERMARK_SETTINGS,
  WATERMARK_COLORS,
  WATERMARK_POSITIONS,
  WATERMARK_SIZES,
  exportVideoWithWatermark,
  getWatermarkFontClass,
  getWatermarkPositionClasses,
  getWatermarkTextHex,
} from "../lib/watermark";
import { triggerDownload } from "../lib/exporter";
import { isNativeAndroid, nativeSaveFile } from "../lib/nativeBridge";

interface WatermarkTabProps {
  settings: WatermarkSettings;
  onSave: (next: WatermarkSettings) => void;
}

export function WatermarkTab({ settings, onSave }: WatermarkTabProps) {
  const [draft, setDraft] = useState<WatermarkSettings>(settings);
  const [savedNotice, setSavedNotice] = useState("");
  const [uploadedVideo, setUploadedVideo] = useState<File | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string>("");
  const [videoMeta, setVideoMeta] = useState<{
    width: number;
    height: number;
    durationSec: number;
  } | null>(null);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoProgressLabel, setVideoProgressLabel] = useState("");
  const [videoNotice, setVideoNotice] = useState("");
  const [videoError, setVideoError] = useState("");
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (uploadedVideoUrl) {
        URL.revokeObjectURL(uploadedVideoUrl);
      }
      exportAbortRef.current?.abort();
    };
  }, [uploadedVideoUrl]);

  const handlePickVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.mp4$|\.mov$|\.webm$/i.test(file.name)) {
      setVideoError("Pilih file video berformat MP4.");
      return;
    }
    if (uploadedVideoUrl) {
      URL.revokeObjectURL(uploadedVideoUrl);
    }
    const url = URL.createObjectURL(file);
    setUploadedVideo(file);
    setUploadedVideoUrl(url);
    setVideoMeta(null);
    setVideoNotice("");
    setVideoError("");
    setVideoProgress(0);
    setVideoProgressLabel("");
  };

  const handleRemoveVideo = () => {
    exportAbortRef.current?.abort();
    if (uploadedVideoUrl) {
      URL.revokeObjectURL(uploadedVideoUrl);
    }
    setUploadedVideo(null);
    setUploadedVideoUrl("");
    setVideoMeta(null);
    setVideoNotice("");
    setVideoError("");
    setVideoProgress(0);
    setVideoProgressLabel("");
    setIsExportingVideo(false);
  };

  const handleExportWatermarkedVideo = async () => {
    if (!uploadedVideo || isExportingVideo) return;
    if (!draft.enabled) {
      setVideoError("Aktifkan opsi Watermark dulu sebelum menempel ke video.");
      return;
    }
    const cleanSettings: WatermarkSettings = {
      ...draft,
      text: draft.text.trim() || DEFAULT_WATERMARK_SETTINGS.text,
      opacity: Math.max(20, Math.min(100, Math.round(draft.opacity))),
    };
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExportingVideo(true);
    setVideoError("");
    setVideoNotice("");
    setVideoProgress(2);
    setVideoProgressLabel("Menyiapkan video...");

    try {
      const result = await exportVideoWithWatermark({
        file: uploadedVideo,
        settings: cleanSettings,
        onProgress: (pct, label) => {
          setVideoProgress(pct);
          setVideoProgressLabel(label);
        },
        signal: controller.signal,
      });

      const baseName = uploadedVideo.name.replace(/\.[^.]+$/, "") || "video-watermark";
      const safeBase = baseName
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      const outName = `${safeBase || "video"}-watermark.${result.ext}`;

      if (isNativeAndroid()) {
        const ok = await nativeSaveFile("Video-Watermark", outName, result.blob, result.mimeType);
        if (ok) {
          setVideoNotice(
            `Berhasil disimpan ke folder Video-Watermark: ${outName} (${(
              result.blob.size /
              (1024 * 1024)
            ).toFixed(1)} MB)`
          );
        } else {
          triggerDownload(result.blob, outName);
          setVideoNotice(`Video selesai diproses dan diunduh: ${outName}`);
        }
      } else {
        triggerDownload(result.blob, outName);
        setVideoNotice(
          `Video ber-watermark berhasil diunduh: ${outName} (${(
            result.blob.size /
            (1024 * 1024)
          ).toFixed(1)} MB)`
        );
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setVideoNotice("Proses watermark video dibatalkan.");
      } else {
        setVideoError(
          err instanceof Error ? err.message : "Gagal menempel watermark pada video MP4."
        );
      }
    } finally {
      setIsExportingVideo(false);
      exportAbortRef.current = null;
    }
  };

  const handleSave = () => {
    const clean: WatermarkSettings = {
      ...draft,
      text: draft.text.trim() || DEFAULT_WATERMARK_SETTINGS.text,
      opacity: Math.max(20, Math.min(100, Math.round(draft.opacity))),
    };
    setDraft(clean);
    onSave(clean);
    setSavedNotice(
      clean.enabled
        ? `Watermark "${clean.text}" berhasil disimpan dan otomatis terpasang di video MP4 serta gambar cerita berikutnya.`
        : "Watermark dinonaktifkan untuk video MP4 dan gambar cerita berikutnya."
    );
  };

  const handleReset = () => {
    const reset = { ...DEFAULT_WATERMARK_SETTINGS };
    setDraft(reset);
    onSave(reset);
    setSavedNotice("Watermark dikembalikan ke bawaan: DongengMiko.");
  };

  const previewText = draft.text.trim() || DEFAULT_WATERMARK_SETTINGS.text;
  const previewTextColor = getWatermarkTextHex(draft.color);
  const previewBgClass = draft.showBackground
    ? draft.color === "black"
      ? "bg-white/75 rounded-full"
      : "bg-[#18112A]/65 rounded-full"
    : "";

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-8">
      <div>
        <h1 className="font-display text-[24px] sm:text-[26px] font-bold leading-tight text-[#33261A]">
          Watermark
        </h1>
        <p className="mt-1 text-[15px] text-[#6E5D4E]">
          Pasang tanda nama permanen di video MP4, sampul, dan gambar adegan. Foto asli tetap tersimpan bersih di aplikasi.
        </p>
      </div>

      {/* Live Preview */}
      <section className="overflow-hidden rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Stamp className="h-5 w-5 shrink-0 text-[#6C4CF1]" />
            <h2 className="truncate font-display text-[18px] font-bold text-[#33261A]">
              Pratinjau Langsung (16:9)
            </h2>
          </div>
          <span className="shrink-0 text-[13px] font-bold text-[#6C4CF1] tabular-nums">
            {draft.enabled ? `${draft.opacity}%` : "Mati"}
          </span>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-[16px] bg-[#1B1433]">
          <img
            src={MIKO_IMAGES.scene1}
            alt="Pratinjau watermark pada gambar Miko"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />

          {/* Simulated subtitle safe bar so user sees watermark stays clear */}
          <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-center">
            <div className="max-w-[92%] rounded-[10px] bg-black/65 px-3 py-1.5 text-center text-[12px] sm:text-[13px] font-bold text-white">
              Contoh subtitle: Miko melihat dompet kecil di jalan.
            </div>
          </div>

          {draft.enabled && (
            <div
              className={`pointer-events-none absolute z-10 max-w-[78%] truncate font-extrabold transition-all ${getWatermarkPositionClasses(
                draft.position,
                draft.position.startsWith("bottom")
              )} ${getWatermarkFontClass(draft.size, true)} ${previewBgClass}`}
              style={{
                color: previewTextColor,
                opacity: draft.opacity / 100,
                bottom:
                  draft.position.startsWith("bottom") ? "48px" : undefined,
                textShadow: draft.showBackground
                  ? undefined
                  : draft.color === "black"
                  ? "0 1px 4px rgba(255,255,255,0.75)"
                  : "0 1px 4px rgba(0,0,0,0.75)",
              }}
            >
              {previewText}
            </div>
          )}
        </div>
        <p className="mt-2 text-[13px] text-[#6E5D4E]">
          Posisi bawah otomatis naik sedikit di atas subtitle agar tidak saling menutupi teks cerita atau wajah tokoh.
        </p>
      </section>

      {savedNotice && (
        <div className="flex items-start gap-2.5 rounded-[16px] border border-emerald-200 bg-emerald-50 p-3.5 text-[14px] font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Upload Video MP4 Mandiri */}
      <section className="space-y-3.5 rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border-2 border-[#6C4CF1]/25">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#6C4CF1] text-white shadow-xs">
            <Film className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[18px] sm:text-[19px] font-bold leading-snug text-[#33261A]">
              Watermark Video MP4 Mandiri
            </h2>
            <p className="text-[13px] text-[#6E5D4E]">
              Punya video <strong>.mp4</strong> dari sumber lain? Upload di sini untuk diberi watermark permanen langsung di perangkat.
            </p>
          </div>
        </div>

        <input
          ref={videoFileInputRef}
          type="file"
          accept="video/mp4,video/*"
          className="hidden"
          onChange={handlePickVideo}
        />

        {!uploadedVideoUrl ? (
          <button
            type="button"
            onClick={() => videoFileInputRef.current?.click()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14.5px] font-bold text-white shadow-xs hover:bg-[#5436D6]"
          >
            <Upload className="h-5 w-5 shrink-0" />
            <span>Upload Video MP4</span>
          </button>
        ) : (
          <div className="space-y-3">
            <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[16px] bg-[#1B1433]">
              <video
                src={uploadedVideoUrl}
                controls
                playsInline
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  setVideoMeta({
                    width: v.videoWidth || 0,
                    height: v.videoHeight || 0,
                    durationSec: Number.isFinite(v.duration) ? v.duration : 0,
                  });
                }}
                className="max-h-[380px] w-full object-contain"
              />
              {draft.enabled && (
                <div
                  className={`pointer-events-none absolute z-10 max-w-[78%] truncate font-extrabold transition-all ${getWatermarkPositionClasses(
                    draft.position,
                    false
                  )} ${getWatermarkFontClass(draft.size, true)} ${previewBgClass}`}
                  style={{
                    color: previewTextColor,
                    opacity: draft.opacity / 100,
                    bottom: draft.position.startsWith("bottom") ? "46px" : undefined,
                    textShadow: draft.showBackground
                      ? undefined
                      : draft.color === "black"
                      ? "0 1px 4px rgba(255,255,255,0.75)"
                      : "0 1px 4px rgba(0,0,0,0.75)",
                  }}
                >
                  {previewText}
                </div>
              )}
            </div>

            {uploadedVideo && (
              <div className="rounded-[12px] bg-[#FFF8EC] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#33261A] tabular-nums">
                <p className="truncate font-bold">{uploadedVideo.name}</p>
                <p className="mt-0.5 text-[#6E5D4E]">
                  {(uploadedVideo.size / (1024 * 1024)).toFixed(1)} MB
                  {videoMeta && videoMeta.width > 0
                    ? ` · ${videoMeta.width}×${videoMeta.height}`
                    : ""}
                  {videoMeta && videoMeta.durationSec > 0
                    ? ` · ${Math.round(videoMeta.durationSec)} dtk`
                    : ""}
                </p>
              </div>
            )}

            {isExportingVideo && (
              <div className="space-y-2 rounded-[14px] bg-[#6C4CF1]/10 p-3.5 border border-[#6C4CF1]/20">
                <div className="flex items-center justify-between gap-2 text-[13px] font-bold text-[#6C4CF1] tabular-nums">
                  <span className="truncate">{videoProgressLabel || "Memproses video..."}</span>
                  <span className="shrink-0">{videoProgress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-[#6C4CF1] transition-all duration-200"
                    style={{ width: `${Math.max(2, Math.min(100, videoProgress))}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => exportAbortRef.current?.abort()}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-red-200 bg-white text-[13px] font-bold text-red-700"
                >
                  <X className="h-4 w-4" />
                  <span>Batal</span>
                </button>
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isExportingVideo}
                onClick={() => void handleExportWatermarkedVideo()}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#FF8A3D] px-4 text-[14px] font-bold text-white shadow-xs hover:bg-[#EA7121] disabled:opacity-60"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>
                  {isExportingVideo ? "Memproses..." : "Terapkan Watermark & Simpan"}
                </span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={() => videoFileInputRef.current?.click()}
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-[14px] border border-[#6C4CF1]/25 bg-white px-2.5 text-[13px] font-bold text-[#6C4CF1] hover:bg-[#FFF8EC] disabled:opacity-60"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Ganti</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={handleRemoveVideo}
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-[14px] border border-red-200 bg-white px-2.5 text-[13px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {videoNotice && (
          <div className="flex items-start gap-2 rounded-[14px] border border-emerald-200 bg-emerald-50 p-3 text-[13px] font-semibold text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{videoNotice}</span>
          </div>
        )}

        {videoError && (
          <div className="rounded-[14px] border border-red-200 bg-red-50 p-3 text-[13px] font-semibold text-red-800">
            {videoError}
          </div>
        )}

        <p className="text-[12px] text-[#6E5D4E]">
          Semua proses berjalan lokal di HP/browser (audio asli tetap dipertahankan saat perangkat mendukung). Pengaturan teks, posisi, ukuran, warna &amp; transparansi di bawah langsung ikut diterapkan.
        </p>
      </section>

      {/* Settings Card */}
      <section className="space-y-5 rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        {/* Enable/disable */}
        <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#FFF8EC] px-4 py-3 border border-[#33261A]/10">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#33261A]">Aktifkan Watermark</p>
            <p className="text-[13px] text-[#6E5D4E]">
              Tempel otomatis pada ekspor MP4 dan file JPG cerita.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => {
              setDraft({ ...draft, enabled: e.target.checked });
              setSavedNotice("");
            }}
            className="h-6 w-6 shrink-0 accent-[#6C4CF1]"
          />
        </label>

        {/* Text input */}
        <div>
          <label
            htmlFor="watermark-text-input"
            className="mb-2 block font-display text-[17px] font-bold text-[#33261A]"
          >
            Teks Watermark
          </label>
          <input
            id="watermark-text-input"
            type="text"
            maxLength={32}
            value={draft.text}
            onChange={(e) => {
              setDraft({ ...draft, text: e.target.value });
              setSavedNotice("");
            }}
            placeholder="DongengMiko"
            className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] font-bold text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
          />
          <p className="mt-1 text-[13px] text-[#6E5D4E]">
            Bawaan: DongengMiko. Maksimal 32 huruf agar tetap rapi di layar HP.
          </p>
        </div>

        {/* Position FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Posisi</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_POSITIONS.map((pos) => {
              const active = draft.position === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, position: pos.id });
                    setSavedNotice("");
                  }}
                  className={`min-h-[48px] rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#6C4CF1] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  {pos.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Size FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Ukuran Tulisan</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_SIZES.map((sz) => {
              const active = draft.size === sz.id;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, size: sz.id });
                    setSavedNotice("");
                  }}
                  className={`min-h-[48px] flex-1 min-w-[90px] rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#2FA8FF] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#2FA8FF]/15"
                  }`}
                >
                  {sz.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Opacity Slider */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="watermark-opacity-slider"
              className="font-display text-[17px] font-bold text-[#33261A]"
            >
              Transparansi
            </label>
            <span className="text-[15px] font-bold text-[#6C4CF1] tabular-nums">
              {draft.opacity}%
            </span>
          </div>
          <input
            id="watermark-opacity-slider"
            type="range"
            min={20}
            max={100}
            step={5}
            value={draft.opacity}
            onChange={(e) => {
              setDraft({ ...draft, opacity: Number(e.target.value) });
              setSavedNotice("");
            }}
            className="h-3 w-full cursor-pointer accent-[#6C4CF1]"
          />
          <div className="mt-1 flex justify-between text-[13px] font-semibold text-[#6E5D4E] tabular-nums">
            <span>20% (Halus)</span>
            <span>60% (Bawaan)</span>
            <span>100% (Pekat)</span>
          </div>
        </div>

        {/* Color FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Warna Tulisan</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_COLORS.map((col) => {
              const active = draft.color === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, color: col.id });
                    setSavedNotice("");
                  }}
                  className={`flex min-h-[48px] flex-1 min-w-[96px] items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition border ${
                    active
                      ? "bg-[#6C4CF1] text-white border-[#6C4CF1] shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-[#33261A]/25"
                    style={{ backgroundColor: col.hex }}
                  />
                  <span>{col.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Background pill toggle */}
        <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#FFF8EC] px-4 py-3 border border-[#33261A]/10">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#33261A]">Latar Belakang Transparan</p>
            <p className="text-[13px] text-[#6E5D4E]">
              Memberi kotak membulat lembut agar tulisan mudah terbaca di gambar terang atau gelap.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.showBackground}
            onChange={(e) => {
              setDraft({ ...draft, showBackground: e.target.checked });
              setSavedNotice("");
            }}
            className="h-6 w-6 shrink-0 accent-[#6C4CF1]"
          />
        </label>

        {/* Actions */}
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleSave}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-5 text-[16px] font-bold text-white shadow-sm hover:bg-[#EA7121]"
          >
            <Save className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">Simpan</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] border border-[#6C4CF1]/25 bg-white px-4 text-[14px] sm:text-[15px] font-bold text-[#6C4CF1] hover:bg-[#FFF8EC]"
          >
            <RotateCcw className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">Kembalikan ke DongengMiko</span>
          </button>
        </div>
      </section>
    </div>
  );
}
