import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Folder,
  FolderOpen,
  HelpCircle,
  Home,
  Info,
  Play,
  PlusCircle,
  Share2,
  Sparkles,
  Stamp,
  UserCircle2,
} from "lucide-react";
import {
  AppTab,
  FolderSettings,
  LocalAccount,
  StoryFormDraft,
  StoryItem,
  WatermarkSettings,
} from "./types";
import {
  APP_ICON_URL,
  EXAMPLE_FORM_MIKO,
  SAMPLE_STORY_MIKO,
  formatDurationLabel,
} from "./lib/constants";
import {
  deleteStory,
  ensureSampleStory,
  getAllStories,
  getFolderSettings,
  getLocalAccount,
  isSessionActive,
  saveDirectoryHandle,
  saveFolderSettings,
  saveStory,
  setSessionActive,
} from "./lib/storage";
import { loadWatermarkSettings, saveWatermarkSettings } from "./lib/watermark";
import { isNativeAndroid, nativeGetActiveFolder, nativePickFolder } from "./lib/nativeBridge";
import { AuthGate, ProfileModal, SplashScreen } from "./components/SplashAndAuth";
import { CreateStoryTab } from "./components/CreateStoryTab";
import { LibraryTab } from "./components/LibraryTab";
import { WatermarkTab } from "./components/WatermarkTab";
import { CaraPakaiTab } from "./components/CaraPakaiTab";
import { TentangTab } from "./components/TentangTab";
import { StoryPlayerModal } from "./components/StoryPlayerModal";
import { ShareAndExportModal } from "./components/ShareAndExportModal";
import { SceneImagesEditorModal } from "./components/SceneImagesEditorModal";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";

const NAV_TABS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "beranda", label: "Beranda", icon: Home },
  { id: "buat", label: "Buat Cerita", icon: PlusCircle },
  { id: "perpustakaan", label: "Perpustakaan", icon: BookOpen },
  { id: "watermark", label: "Watermark", icon: Stamp },
  { id: "cara-pakai", label: "Cara Pakai", icon: HelpCircle },
  { id: "tentang", label: "Tentang", icon: Info },
];

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [account, setAccount] = useState<LocalAccount | null>(() => {
    const acc = getLocalAccount();
    return acc && isSessionActive() ? acc : null;
  });

  const [activeTab, setActiveTab] = useState<AppTab>("beranda");
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [folderSettings, setFolderSettings] = useState<FolderSettings>(() => getFolderSettings());
  const [watermarkSettings, setWatermarkSettings] = useState<WatermarkSettings>(() =>
    loadWatermarkSettings()
  );
  const [folderNotice, setFolderNotice] = useState("");
  const [draftForCreate, setDraftForCreate] = useState<StoryFormDraft | null>(null);

  const [showProfile, setShowProfile] = useState(false);
  const [playingStory, setPlayingStory] = useState<StoryItem | null>(null);
  const [shareModal, setShareModal] = useState<{ story: StoryItem; mode: "share" | "export" } | null>(
    null
  );
  const [editingScenesStory, setEditingScenesStory] = useState<StoryItem | null>(null);
  const [lastEditedStory, setLastEditedStory] = useState<StoryItem | null>(null);

  useEffect(() => {
    getAllStories().then(setStories);
  }, []);

  const refreshStories = async () => {
    const list = await getAllStories();
    setStories(list);
  };

  const handleSaveWatermark = (next: WatermarkSettings) => {
    const saved = saveWatermarkSettings(next);
    setWatermarkSettings(saved);
  };

  const handleChangeMasterFolder = async () => {
    setFolderNotice("");
    if (isNativeAndroid()) {
      const ok = nativePickFolder((folderName) => {
        const display = folderName || nativeGetActiveFolder() || "DongengMiko";
        const next: FolderSettings = { mode: "custom", activeFolderPath: display };
        saveFolderSettings(next);
        setFolderSettings(next);
        setFolderNotice(`Master Folder diganti ke "${display}". Cerita baru otomatis disimpan ke folder ini.`);
      });
      if (ok) return;
    }

    const picker = (
      window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }
    ).showDirectoryPicker;
    if (picker) {
      try {
        const handle = await picker();
        await saveDirectoryHandle(handle);
        const next: FolderSettings = { mode: "custom", activeFolderPath: handle.name };
        saveFolderSettings(next);
        setFolderSettings(next);
        setFolderNotice(`Master Folder diganti ke "${handle.name}". Cerita baru otomatis disimpan ke folder ini.`);
        return;
      } catch {
        setFolderNotice("Pemilihan folder dibatalkan.");
        return;
      }
    }

    setFolderNotice(
      `Master Folder aktif: ${folderSettings.activeFolderPath} (disimpan di folder Download / Documents HP).`
    );
  };

  const handleTryExample = async () => {
    await ensureSampleStory();
    await refreshStories();
    setDraftForCreate(EXAMPLE_FORM_MIKO);
    setActiveTab("buat");
  };

  const handlePlaySample = async () => {
    const sample = await ensureSampleStory();
    await refreshStories();
    setPlayingStory(sample);
  };

  const handleToggleFavorite = async (story: StoryItem) => {
    const updated = { ...story, isFavorite: !story.isFavorite };
    await saveStory(updated);
    await refreshStories();
  };

  const handleDeleteStory = async (id: string) => {
    await deleteStory(id);
    await refreshStories();
  };

  const handleLogout = () => {
    setSessionActive(false);
    setAccount(null);
    setShowProfile(false);
  };

  if (showSplash) {
    return <SplashScreen onDone={() => setShowSplash(false)} />;
  }

  if (!account) {
    return <AuthGate onAuthenticated={(acc) => setAccount(acc)} />;
  }

  const firstName = account.fullName.split(" ")[0] || account.fullName;
  const activeWmLabel = watermarkSettings.enabled ? watermarkSettings.text : "Nonaktif";
  const existingFolderNames = stories.map((s) => s.folderName).filter(Boolean);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#FFF8EC] text-[#33261A] flex flex-col">
      {/* Compact Sticky Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#33261A]/10 bg-[#FFF8EC]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-[58px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab("beranda")}
            className="flex min-w-0 items-center gap-2"
          >
            <img
              src={APP_ICON_URL}
              alt="Logo Dongeng Animasi AI"
              className="h-9 w-9 shrink-0 rounded-[10px] object-cover shadow-xs"
              referrerPolicy="no-referrer"
            />
            <span className="truncate font-display text-[17px] sm:text-[19px] font-bold tracking-tight text-[#33261A]">
              Dongeng Animasi AI
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              className="flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#33261A]/15 bg-white px-2.5 sm:px-3.5 text-[13px] font-bold text-[#33261A] hover:bg-[#FFF1B8]/50 whitespace-nowrap shrink-0"
            >
              <UserCircle2 className="h-5 w-5 shrink-0 text-[#6C4CF1]" />
              <span className="max-w-[72px] sm:max-w-[120px] truncate">{firstName}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-full overflow-x-hidden px-4 pb-28 pt-4 sm:px-6">
        {activeTab === "beranda" && (
          <div className="mx-auto max-w-6xl space-y-4">
            {/* Greeting Hero */}
            <section className="rounded-[20px] bg-gradient-to-br from-[#6C4CF1] to-[#2B378F] p-5 text-white shadow-md sm:p-7">
              <div className="grid items-center gap-5 lg:grid-cols-[1.2fr_0.8fr]">
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#FFC93D] truncate">
                    Halo, {account.fullName}
                  </p>
                  <h1 className="mt-1 font-display text-[24px] sm:text-[32px] font-bold leading-tight">
                    Mau buat dongeng apa hari ini?
                  </h1>
                  <p className="mt-2 max-w-xl text-[15px] text-white/90 leading-relaxed">
                    Tulis judul cerita dan karakter favorit anak, lalu AI menyiapkan cerita, gambar konsisten, suara narator, subtitle, dan video MP4 ber-watermark siap bagikan.
                  </p>

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftForCreate(null);
                        setActiveTab("buat");
                      }}
                      className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[15px] sm:text-[16px] font-bold text-white shadow-md hover:bg-[#EA7121]"
                    >
                      <PlusCircle className="h-5 w-5 shrink-0" />
                      <span className="whitespace-nowrap">Buat Cerita Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTryExample}
                      className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] bg-white px-6 text-[15px] sm:text-[16px] font-bold text-[#6C4CF1] hover:bg-[#FFF8EC]"
                    >
                      <Sparkles className="h-5 w-5 shrink-0" />
                      <span className="whitespace-nowrap">Coba Contoh</span>
                    </button>
                  </div>
                </div>

                <div className="hidden lg:block overflow-hidden rounded-[20px] shadow-xl ring-4 ring-white/20">
                  <img
                    src={SAMPLE_STORY_MIKO.coverUrl}
                    alt="Contoh ilustrasi dongeng Miko si kucing oranye"
                    className="aspect-video w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            </section>

            {/* Quick Watermark & Master Folder Cards */}
            <section className="grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setActiveTab("watermark")}
                className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-[20px] bg-white px-4 py-3 text-left shadow-sm border border-[#33261A]/10 hover:bg-[#FFF1B8]/35 transition"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#6C4CF1]/12 text-[#6C4CF1]">
                    <Stamp className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#6E5D4E]">Watermark Aktif</p>
                    <p className="truncate text-[15px] font-bold text-[#33261A]">
                      Watermark: {activeWmLabel}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-bold text-[#6C4CF1] whitespace-nowrap">
                  Ubah
                </span>
              </button>

              <div className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-[20px] bg-white px-4 py-3 shadow-sm border border-[#33261A]/10">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#2FA8FF]/15 text-[#2FA8FF]">
                    <Folder className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#6E5D4E]">Master Folder Aktif</p>
                    <p className="truncate text-[15px] font-bold text-[#33261A]">
                      {folderSettings.activeFolderPath}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleChangeMasterFolder}
                  className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-[#6C4CF1]/25 bg-[#FFF8EC] px-3 text-[13px] font-bold text-[#6C4CF1] whitespace-nowrap hover:bg-[#6C4CF1]/8"
                >
                  <FolderOpen className="h-4 w-4 shrink-0" />
                  <span>Ganti</span>
                </button>
              </div>
            </section>

            {folderNotice && (
              <div className="rounded-[14px] bg-[#FFF1B8]/75 px-4 py-3 text-[13px] font-semibold text-[#33261A]">
                {folderNotice}
              </div>
            )}

            {/* Recent Stories Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[21px] sm:text-[22px] font-bold text-[#33261A]">
                  Cerita Terakhir
                </h2>
                {stories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("perpustakaan")}
                    className="text-[14px] font-bold text-[#6C4CF1] hover:underline whitespace-nowrap"
                  >
                    Lihat Semua
                  </button>
                )}
              </div>

              {stories.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[20px] bg-white px-5 py-10 text-center shadow-sm border border-[#33261A]/10">
                  <div className="mb-4 h-24 w-24 overflow-hidden rounded-[22px] shadow-sm">
                    <img
                      src={APP_ICON_URL}
                      alt="Ilustrasi buku cerita kosong"
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <h3 className="font-display text-[20px] sm:text-[22px] font-bold text-[#33261A]">
                    Belum ada cerita. Yuk buat cerita pertamamu
                  </h3>
                  <p className="mt-2 max-w-md text-[15px] text-[#6E5D4E]">
                    Atau tekan tombol Coba Contoh untuk langsung melihat dan memutar dongeng Miko si kucing oranye.
                  </p>
                  <div className="mt-5 flex w-full max-w-md flex-col gap-3 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => setActiveTab("buat")}
                      className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[15px] font-bold text-white"
                    >
                      <PlusCircle className="h-5 w-5 shrink-0" />
                      <span className="whitespace-nowrap">Buat Cerita Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePlaySample}
                      className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] border border-[#6C4CF1]/25 bg-white px-6 text-[15px] font-bold text-[#6C4CF1]"
                    >
                      <Play className="h-5 w-5 fill-current shrink-0" />
                      <span className="whitespace-nowrap">Putar Contoh</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {stories.slice(0, 6).map((story) => (
                    <article
                      key={story.id}
                      className="flex flex-col overflow-hidden rounded-[20px] bg-white shadow-sm border border-[#33261A]/10"
                    >
                      <img
                        src={story.coverUrl}
                        alt={story.title}
                        className="aspect-video w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex flex-1 flex-col p-4">
                        <h3 className="font-display text-[17px] sm:text-[18px] font-bold leading-snug text-[#33261A] line-clamp-2">
                          {story.title}
                        </h3>
                        <p className="mt-1 text-[13px] text-[#6E5D4E] tabular-nums">
                          {formatDurationLabel(story.durationSec)} · {story.scenes.length} adegan
                        </p>
                        <div className="mt-4 grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setPlayingStory(story)}
                            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] bg-[#6C4CF1] px-2 text-[14px] font-bold text-white whitespace-nowrap hover:bg-[#5436D6]"
                          >
                            <Play className="h-4 w-4 fill-current shrink-0" />
                            <span>Putar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShareModal({ story, mode: "share" })}
                            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] bg-[#FF8A3D] px-2 text-[14px] font-bold text-white whitespace-nowrap hover:bg-[#EA7121]"
                          >
                            <Share2 className="h-4 w-4 shrink-0" />
                            <span>Bagikan</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        <div className={activeTab === "buat" ? "" : "hidden"}>
          <CreateStoryTab
            initialDraft={draftForCreate}
            folderSettings={folderSettings}
            watermarkSettings={watermarkSettings}
            existingFolderNames={existingFolderNames}
            syncedStory={lastEditedStory}
            onOpenWatermark={() => setActiveTab("watermark")}
            onChangeMasterFolder={handleChangeMasterFolder}
            onStoryCreated={async () => {
              await refreshStories();
            }}
            onPlayStory={(story) => setPlayingStory(story)}
            onSaveStory={(story) => setShareModal({ story, mode: "export" })}
            onEditScenes={(story) => setEditingScenesStory(story)}
          />
        </div>

        {activeTab === "perpustakaan" && (
          <LibraryTab
            stories={stories}
            folderSettings={folderSettings}
            watermarkSettings={watermarkSettings}
            onFolderSettingsChange={setFolderSettings}
            onPlay={(story) => setPlayingStory(story)}
            onShare={(story) => setShareModal({ story, mode: "share" })}
            onExport={(story) => setShareModal({ story, mode: "export" })}
            onToggleFavorite={handleToggleFavorite}
            onDelete={handleDeleteStory}
            onCreateNew={() => setActiveTab("buat")}
            onEditScenes={(story) => setEditingScenesStory(story)}
          />
        )}

        {activeTab === "watermark" && (
          <WatermarkTab
            settings={watermarkSettings}
            onSave={handleSaveWatermark}
          />
        )}

        {activeTab === "cara-pakai" && <CaraPakaiTab />}

        {activeTab === "tentang" && (
          <TentangTab
            watermarkSettings={watermarkSettings}
            folderSettings={folderSettings}
            onTryExample={handleTryExample}
            onPlaySample={handlePlaySample}
          />
        )}
      </main>

      {/* Always-visible 6-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Menu Utama"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#33261A]/10 bg-white/95 backdrop-blur-md pb-[max(env(safe-area-inset-bottom),6px)]"
      >
        <div className="mx-auto grid w-full max-w-4xl grid-cols-6 items-center px-0.5 pt-1.5">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex min-w-0 min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-0.5 text-center transition"
              >
                <span
                  className={`flex h-7 w-9 sm:h-8 sm:w-12 items-center justify-center rounded-full transition ${
                    active ? "bg-[#FFF1B8] text-[#6C4CF1]" : "text-[#6E5D4E]"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                </span>
                <span
                  className={`w-full whitespace-nowrap tracking-tight text-[8.8px] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px] sm:text-[11.5px] leading-tight ${
                    active ? "font-extrabold text-[#6C4CF1]" : "font-bold text-[#6E5D4E]"
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {showProfile && (
        <ProfileModal
          account={account}
          onClose={() => setShowProfile(false)}
          onUpdated={(updated) => setAccount(updated)}
          onLogout={handleLogout}
        />
      )}

      {playingStory && (
        <StoryPlayerModal
          story={playingStory}
          watermarkSettings={watermarkSettings}
          onClose={() => setPlayingStory(null)}
          onShare={(story) => {
            setPlayingStory(null);
            setShareModal({ story, mode: "share" });
          }}
          onCreateNew={() => {
            setPlayingStory(null);
            setActiveTab("buat");
          }}
        />
      )}

      {shareModal && (
        <ShareAndExportModal
          story={shareModal.story}
          watermarkSettings={watermarkSettings}
          initialMode={shareModal.mode}
          onClose={() => setShareModal(null)}
          onStoryUpdated={(updated) => {
            setShareModal((prev) => (prev ? { ...prev, story: updated } : null));
            setLastEditedStory(updated);
            void refreshStories();
          }}
          onEditScenes={(story) => {
            setShareModal(null);
            setEditingScenesStory(story);
          }}
        />
      )}

      {editingScenesStory && (
        <SceneImagesEditorModal
          story={editingScenesStory}
          onClose={() => setEditingScenesStory(null)}
          onStoryUpdated={async (updated) => {
            setEditingScenesStory(updated);
            setLastEditedStory(updated);
            await refreshStories();
          }}
          onPlay={(story) => {
            setEditingScenesStory(null);
            setPlayingStory(story);
          }}
          onExport={(story) => {
            setEditingScenesStory(null);
            setShareModal({ story, mode: "export" });
          }}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
