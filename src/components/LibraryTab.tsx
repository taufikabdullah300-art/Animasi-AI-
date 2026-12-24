import React, { useMemo, useState } from "react";
import {
  Folder,
  FolderOpen,
  Heart,
  Play,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { FolderSettings, StoryItem } from "../types";
import { APP_ICON_URL, formatDurationLabel } from "../lib/constants";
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
  onFolderSettingsChange: (next: FolderSettings) => void;
  onPlay: (story: StoryItem) => void;
  onShare: (story: StoryItem) => void;
  onExport: (story: StoryItem) => void;
  onToggleFavorite: (story: StoryItem) => void;
  onDelete: (id: string) => void;
  onCreateNew: () => void;
}

export function LibraryTab({
  stories,
  folderSettings,
  onFolderSettingsChange,
  onPlay,
  onShare,
  onExport,
  onToggleFavorite,
  onDelete,
  onCreateNew,
}: LibraryTabProps) {
  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StoryItem | null>(null);
  const [folderMsg, setFolderMsg] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stories.filter((s) => {
      if (onlyFavorites && !s.isFavorite) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.mainCharacter.toLowerCase().includes(q)
      );
    });
  }, [stories, query, onlyFavorites]);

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

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[#33261A]">Perpustakaan Cerita</h1>
          <p className="text-[15px] text-[#6E5D4E]">
            Semua dongeng tersimpan lokal di perangkat dan bisa diputar offline.
          </p>
        </div>
      </div>

      {/* Active folder panel */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#2FA8FF]/15 text-[#2FA8FF]">
            <Folder className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-[#6E5D4E]">Folder Penyimpanan Aktif</p>
            <p className="truncate text-[15px] font-bold text-[#33261A]">
              {folderSettings.activeFolderPath}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handlePickFolder}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border border-[#6C4CF1]/25 bg-[#FFF8EC] px-4 text-[14px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/8"
        >
          <FolderOpen className="h-4 w-4" />
          <span>Ganti Folder</span>
        </button>
      </div>

      {folderMsg && (
        <div className="rounded-[14px] bg-[#FFF1B8]/70 px-4 py-3 text-[14px] font-semibold text-[#33261A]">
          {folderMsg}
        </div>
      )}

      {/* Search & favorite filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6E5D4E]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul cerita atau nama karakter..."
            className="h-[54px] w-full rounded-[16px] border border-[#33261A]/15 bg-white pl-11 pr-4 text-[16px] outline-none focus:border-[#6C4CF1]"
          />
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

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[20px] bg-white px-6 py-12 text-center shadow-sm border border-[#33261A]/10">
          <img
            src={APP_ICON_URL}
            alt="Belum ada cerita"
            className="mb-4 h-24 w-24 rounded-[20px] object-cover opacity-90"
            referrerPolicy="no-referrer"
          />
          <p className="font-display text-[20px] font-bold text-[#33261A]">
            {stories.length === 0
              ? "Belum ada cerita. Yuk buat cerita pertamamu"
              : "Cerita yang dicari belum ditemukan"}
          </p>
          <p className="mt-1 text-[14px] text-[#6E5D4E]">
            {stories.length === 0
              ? "Tekan tombol di bawah untuk mulai membuat dongeng anak pertamamu."
              : "Coba ubah kata kunci pencarian atau matikan filter favorit."}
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
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map((story) => (
            <article
              key={story.id}
              className="flex flex-col overflow-hidden rounded-[20px] bg-white shadow-sm border border-[#33261A]/10"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-[#1E1638]">
                <img
                  src={story.coverUrl}
                  alt={story.title}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <button
                  type="button"
                  onClick={() => onToggleFavorite(story)}
                  className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs hover:bg-black/70"
                  aria-label="Favoritkan cerita"
                >
                  <Heart
                    className={`h-5 w-5 ${story.isFavorite ? "fill-[#FFC93D] text-[#FFC93D]" : ""}`}
                  />
                </button>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <h2 className="font-display text-[20px] font-bold leading-snug text-[#33261A]">
                  {story.title}
                </h2>
                <p className="mt-1.5 text-[14px] text-[#6E5D4E]">
                  {story.mainCharacter}
                </p>
                <p className="mt-2 text-[13px] text-[#6E5D4E] tabular-nums">
                  {formatDurationLabel(story.durationSec)} · {story.scenes.length} adegan ·{" "}
                  {story.estimatedSizeMb} MB ·{" "}
                  {new Date(story.createdAt).toLocaleDateString("id-ID")}
                </p>
                <p className="mt-1 truncate text-[13px] text-[#6C4CF1]">
                  Folder: {story.folderLocation}/{story.folderName}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onPlay(story)}
                    className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] bg-[#6C4CF1] px-3 text-[14px] font-bold text-white hover:bg-[#5436D6]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Putar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShare(story)}
                    className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] bg-[#FF8A3D] px-3 text-[14px] font-bold text-white hover:bg-[#EA7121]"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Bagikan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenFolder(story)}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[14px] bg-[#FFF8EC] px-3 text-[13px] font-bold text-[#33261A] hover:bg-[#FFF1B8]"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <span>Buka Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onExport(story)}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[14px] bg-[#FFF8EC] px-3 text-[13px] font-bold text-[#33261A] hover:bg-[#FFF1B8]"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    <span>Ekspor Ukuran</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmDelete(story)}
                  className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] text-[13px] font-bold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Hapus Cerita</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-[20px] bg-white p-6 shadow-xl text-center">
            <h3 className="font-display text-[20px] font-bold text-[#33261A]">Hapus cerita ini?</h3>
            <p className="mt-2 text-[14px] text-[#6E5D4E]">
              &ldquo;{confirmDelete.title}&rdquo; akan dihapus dari perangkat ini.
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
