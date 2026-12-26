import React, { useMemo, useState } from "react";
import {
  Calendar,
  Download,
  Folder,
  FolderOpen,
  Heart,
  History,
  ImagePlus,
  Mic,
  Play,
  Search,
  Share2,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { FolderSettings, StoryItem, WatermarkSettings } from "../types";
import {
  APP_ICON_URL,
  formatDurationLabel,
  getPlatformPreset,
} from "../lib/constants";
import { exportStoryFolderZip } from "../lib/exporter";
import { saveDirectoryHandle, saveFolderSettings } from "../lib/storage";
import {
  isNativeAndroid,
  nativeGetActiveFolder,
  nativeOpenFolder,
  nativePickFolder,
} from "../lib/nativeBridge";

interface LibraryTabProps {
  stories: StoryItem[];
  folderSettings: FolderSettings;
  watermarkSettings?: WatermarkSettings;
  onFolderSettingsChange: (next: FolderSettings) => void;
  onPlay: (story: StoryItem) => void;
  onShare: (story: StoryItem) => void;
  onExport: (story: StoryItem) => void;
  onToggleFavorite: (story: StoryItem) => void;
  onDelete: (id: string) => void;
  onCreateNew: () => void;
  onEditScenes?: (story: StoryItem) => void;
}

function getLocalDateKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "unknown";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateHeading(dateKey: string): string {
  if (dateKey === "unknown") return "Tanggal Tidak Diketahui";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const todayKey = getLocalDateKey(new Date().toISOString());
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yestKey = getLocalDateKey(yest.toISOString());
  const formatted = dt.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  if (dateKey === todayKey) return `Hari ini · ${formatted}`;
  if (dateKey === yestKey) return `Kemarin · ${formatted}`;
  return formatted;
}

function formatTimeLabel(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function LibraryTab({
  stories,
  folderSettings,
  watermarkSettings,
  onFolderSettingsChange,
  onPlay,
  onShare,
  onExport,
  onToggleFavorite,
  onDelete,
  onCreateNew,
  onEditScenes,
}: LibraryTabProps) {
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StoryItem | null>(null);
  const [folderMsg, setFolderMsg] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...stories]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .filter((s) => {
        if (onlyFavorites && !s.isFavorite) return false;
        if (dateFilter && getLocalDateKey(s.createdAt) !== dateFilter) return false;
        if (!q) return true;
        const dateText = formatDateHeading(getLocalDateKey(s.createdAt)).toLowerCase();
        return (
          s.title.toLowerCase().includes(q) ||
          s.mainCharacter.toLowerCase().includes(q) ||
          dateText.includes(q)
        );
      });
  }, [stories, query, dateFilter, onlyFavorites]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, StoryItem[]>();
    for (const st of filtered) {
      const key = getLocalDateKey(st.createdAt);
      const list = groups.get(key) || [];
      list.push(st);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const totalUniqueDates = useMemo(() => {
    return new Set(stories.map((s) => getLocalDateKey(s.createdAt))).size;
  }, [stories]);

  const handlePickFolder = async () => {
    setFolderMsg("");

    if (isNativeAndroid()) {
      const ok = nativePickFolder((folderName) => {
        const display = folderName || nativeGetActiveFolder() || "Folder Pilihan";
        const next: FolderSettings = {
          mode: "custom",
          activeFolderPath: display,
        };
        saveFolderSettings(next);
        onFolderSettingsChange(next);
        setFolderMsg(`Folder penyimpanan aktif diganti ke "${display}".`);
      });
      if (ok) return;
    }

    const picker = (window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;

    if (picker) {
      try {
        const handle = await picker();
        await saveDirectoryHandle(handle);
        const next: FolderSettings = {
          mode: "custom",
          activeFolderPath: handle.name,
        };
        saveFolderSettings(next);
        onFolderSettingsChange(next);
        setFolderMsg(`Folder penyimpanan aktif diganti ke "${handle.name}".`);
        return;
      } catch {
        setFolderMsg("Pemilihan folder dibatalkan.");
        return;
      }
    }

    setFolderMsg(
      "File otomatis disimpan ke folder Download / Documents/DongengAnimasiAI di HP Anda."
    );
  };

  const handleOpenFolder = async (story: StoryItem) => {
    setFolderMsg("Menyiapkan seluruh isi folder cerita...");
    try {
      const msg = await exportStoryFolderZip({
        story,
        watermark: watermarkSettings,
        onProgress: (lbl) => setFolderMsg(lbl),
      });
      setFolderMsg(msg);
      if (isNativeAndroid()) {
        nativeOpenFolder(story.folderName);
      }
    } catch {
      setFolderMsg("Tidak dapat membuka atau menyimpan folder cerita.");
    }
  };

  const hasActiveFilter = Boolean(query.trim() || dateFilter || onlyFavorites);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[#33261A]">
            Perpustakaan &amp; Riwayat Animasi
          </h1>
          <p className="text-[15px] text-[#6E5D4E]">
            Riwayat animasi yang sudah dibuat diurutkan berdasarkan tanggal.
          </p>
        </div>
        {stories.length > 0 && (
          <div className="flex items-center gap-2 rounded-[14px] bg-white px-3.5 py-2 text-[13px] font-bold text-[#33261A] border border-[#33261A]/10 tabular-nums">
            <History className="h-4 w-4 text-[#6C4CF1]" />
            <span>
              {stories.length} animasi · {totalUniqueDates} tanggal
            </span>
          </div>
        )}
      </div>

      {/* Active folder panel */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#2FA8FF]/15 text-[#2FA8FF]">
            <Folder className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-[#6E5D4E]">Folder Master Aktif</p>
            <p className="truncate text-[15px] font-bold text-[#33261A]">
              {folderSettings.activeFolderPath}
            </p>
            <p className="text-[12px] text-[#6E5D4E]">
              Setiap cerita baru otomatis membuat subfolder sendiri di dalam Folder Master ini.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handlePickFolder}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border border-[#6C4CF1]/25 bg-[#FFF8EC] px-4 text-[14px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/8"
        >
          <FolderOpen className="h-4 w-4" />
          <span>Ganti Folder Master</span>
        </button>
      </div>

      {folderMsg && (
        <div className="rounded-[14px] bg-[#FFF1B8]/70 px-4 py-3 text-[14px] font-semibold text-[#33261A]">
          {folderMsg}
        </div>
      )}

      {/* Search text, Date search & Favorite filter */}
      <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6E5D4E]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul animasi, karakter, atau tanggal..."
            className="h-[54px] w-full rounded-[16px] border border-[#33261A]/15 bg-white pl-11 pr-10 text-[15px] outline-none focus:border-[#6C4CF1]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="relative flex items-center">
          <Calendar className="pointer-events-none absolute left-3.5 h-5 w-5 text-[#6C4CF1]" />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Cari berdasarkan tanggal"
            className="h-[54px] w-full rounded-[16px] border border-[#33261A]/15 bg-white pl-11 pr-10 text-[15px] font-semibold text-[#33261A] outline-none focus:border-[#6C4CF1] md:w-[215px]"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              aria-label="Hapus filter tanggal"
              className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOnlyFavorites((v) => !v)}
          className={`flex min-h-[54px] items-center justify-center gap-2 rounded-[16px] px-5 text-[15px] font-bold transition ${
            onlyFavorites
              ? "bg-[#FF8A3D] text-white"
              : "border border-[#33261A]/15 bg-white text-[#33261A]"
          }`}
        >
          <Heart className={`h-5 w-5 ${onlyFavorites ? "fill-current" : ""}`} />
          <span>Favorit Saja</span>
        </button>
      </div>

      {hasActiveFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[13px] text-[#6E5D4E]">
          <span>
            Menampilkan <strong className="text-[#33261A]">{filtered.length}</strong> animasi
            {dateFilter ? ` pada tanggal ${formatDateHeading(dateFilter)}` : ""}
          </span>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setDateFilter("");
              setOnlyFavorites(false);
            }}
            className="font-bold text-[#6C4CF1] underline underline-offset-2"
          >
            Tampilkan Semua
          </button>
        </div>
      )}

      {groupedByDate.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] bg-white px-6 py-12 text-center shadow-sm border border-[#33261A]/10">
          <img
            src={APP_ICON_URL}
            alt="Belum ada cerita"
            className="mb-4 h-24 w-24 rounded-[20px] object-cover opacity-90"
            referrerPolicy="no-referrer"
          />
          <p className="font-display text-[20px] font-bold text-[#33261A]">
            {stories.length === 0
              ? "Belum ada animasi. Yuk buat animasi pertamamu"
              : "Animasi yang dicari belum ditemukan"}
          </p>
          <p className="mt-1 text-[14px] text-[#6E5D4E]">
            {stories.length === 0
              ? "Tekan tombol di bawah untuk mulai membuat dongeng animasi pertamamu."
              : "Coba ubah kata kunci pencarian, tanggal, atau matikan filter favorit."}
          </p>
          {stories.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-5 flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[16px] font-bold text-white"
            >
              <span>Buat Cerita Baru</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDate.map(([dateKey, items]) => (
            <section key={dateKey} className="space-y-3">
              {/* Date Group Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[#33261A]/10 pb-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#6C4CF1]" />
                  <h2 className="font-display text-[18px] font-bold text-[#33261A]">
                    {formatDateHeading(dateKey)}
                  </h2>
                </div>
                <span className="rounded-lg bg-[#FFF1B8] px-2.5 py-1 text-[12px] font-bold text-[#33261A] tabular-nums">
                  {items.length} animasi
                </span>
              </div>

              {/* History List Rows with Save & Preview right beside description */}
              <div className="space-y-3">
                {items.map((story) => {
                  const narratedCount = story.scenes.filter((sc) => Boolean(sc.audioUrl)).length;
                  const filledImgCount = story.scenes.filter((sc) => Boolean(sc.imageUrl)).length;
                  const missingImgCount = story.scenes.length - filledImgCount;
                  const platformLabel = story.targetPlatform
                    ? getPlatformPreset(story.targetPlatform).shortLabel
                    : "Video";
                  const aspectLabel = story.targetAspect || "16:9";
                  const timeStr = formatTimeLabel(story.createdAt);

                  return (
                    <article
                      key={story.id}
                      className="rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        {/* Thumbnail */}
                        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[14px] bg-[#0B0B10] sm:w-44">
                          {story.imageSourceMode === "narator_only" && !story.coverUrl ? (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-black text-white">
                              <Mic className="h-7 w-7 text-[#FFC93D]" />
                              <span className="text-[11px] font-bold tracking-wide text-white/90">
                                Narator + Subtitle
                              </span>
                            </div>
                          ) : (
                            <img
                              src={story.coverUrl || APP_ICON_URL}
                              alt={story.title}
                              className="h-full w-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(story)}
                            className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs hover:bg-black/70"
                            aria-label="Favoritkan cerita"
                          >
                            <Heart
                              className={`h-4 w-4 ${
                                story.isFavorite ? "fill-[#FFC93D] text-[#FFC93D]" : ""
                              }`}
                            />
                          </button>
                        </div>

                        {/* Video Description / Keterangan */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="font-display text-[19px] font-bold leading-snug text-[#33261A] line-clamp-2">
                            {story.title}
                          </h3>
                          <p className="text-[14px] font-semibold text-[#5C4B3B]">
                            Tokoh: {story.mainCharacter}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#6E5D4E] tabular-nums">
                            {timeStr && <span>Jam {timeStr}</span>}
                            <span>· {formatDurationLabel(story.durationSec)}</span>
                            <span>· {story.scenes.length} adegan</span>
                            <span>
                              · {platformLabel} ({aspectLabel})
                            </span>
                            <span>· {story.estimatedSizeMb} MB</span>
                          </p>
                          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
                            <span className="inline-flex items-center gap-1 font-bold text-[#6C4CF1] tabular-nums">
                              <Volume2 className="h-3.5 w-3.5" />
                              {narratedCount}/{story.scenes.length} suara narator
                            </span>
                            {missingImgCount > 0 && (
                              <span className="inline-flex items-center gap-1 font-bold text-[#FF8A3D] tabular-nums">
                                <ImagePlus className="h-3.5 w-3.5" />
                                Upload {filledImgCount}/{story.scenes.length} gambar
                              </span>
                            )}
                            <span className="truncate text-[#6E5D4E]">
                              Folder: {story.folderLocation || folderSettings.activeFolderPath}/{story.folderName}
                            </span>
                          </p>
                        </div>

                        {/* Primary side-by-side Preview & Save buttons */}
                        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-col sm:w-[136px]">
                          <button
                            type="button"
                            onClick={() => onPlay(story)}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white hover:bg-[#5436D6]"
                          >
                            <Play className="h-4 w-4 fill-current" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onExport(story)}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[14px] bg-[#FF8A3D] px-4 text-[14px] font-bold text-white hover:bg-[#EA7121]"
                          >
                            <Download className="h-4 w-4" />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>

                      {/* Secondary actions */}
                      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#33261A]/8 pt-3">
                        {onEditScenes && (
                          <button
                            type="button"
                            onClick={() => onEditScenes(story)}
                            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-bold ${
                              missingImgCount > 0
                                ? "bg-[#FF8A3D] text-white hover:bg-[#EA7121]"
                                : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                            }`}
                          >
                            <ImagePlus
                              className={`h-4 w-4 ${missingImgCount > 0 ? "text-white" : "text-[#FF8A3D]"}`}
                            />
                            <span>{missingImgCount > 0 ? `Gambar (${filledImgCount}/${story.scenes.length})` : "Gambar"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onShare(story)}
                          className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] bg-[#FFF8EC] px-3.5 text-[13px] font-bold text-[#33261A] hover:bg-[#FFF1B8]"
                        >
                          <Share2 className="h-4 w-4 text-[#6C4CF1]" />
                          <span>Bagikan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenFolder(story)}
                          className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] bg-[#FFF8EC] px-3.5 text-[13px] font-bold text-[#33261A] hover:bg-[#FFF1B8]"
                        >
                          <FolderOpen className="h-4 w-4 text-[#2FA8FF]" />
                          <span>Buka Folder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(story)}
                          className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] px-3 text-[13px] font-bold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-xl text-center">
            <h3 className="font-display text-[20px] font-bold text-[#33261A]">Hapus animasi ini?</h3>
            <p className="mt-2 text-[14px] text-[#6E5D4E]">
              &ldquo;{confirmDelete.title}&rdquo; akan dihapus dari riwayat perangkat ini.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[50px] rounded-[14px] border border-[#33261A]/20 text-[14px] font-bold text-[#33261A]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(confirmDelete.id);
                  setConfirmDelete(null);
                }}
                className="min-h-[50px] rounded-[14px] bg-red-600 text-[14px] font-bold text-white"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
