import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Folder,
  FolderOpen,
  ImagePlus,
  MessageCircle,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Stamp,
  Trash2,
  WifiOff,
} from "lucide-react";
import {
  AgeGroup,
  ArtStyle,
  FolderSettings,
  GenerationCheckpoint,
  ImageSourceMode,
  SceneItem,
  StoryFormDraft,
  StoryItem,
  UploadedCharacterPhoto,
  WatermarkSettings,
} from "../types";
import {
  APP_ICON_URL,
  DURATION_OPTIONS,
  MIKO_IMAGES,
  PLATFORM_PRESETS,
  RANDOM_STORY_IDEAS,
  SCENE_COUNT_OPTIONS,
  calculateStoryPlan,
  formatIndonesianNumber,
  getPlatformPreset,
  getResolutionLabel,
} from "../lib/constants";
import { buildUniqueStoryFolderName, saveStoryPartsToMasterFolder } from "../lib/exporter";
import {
  clearUploadedCharacterPhoto,
  getCheckpoint,
  getCheckpointFull,
  getUploadedCharacterPhoto,
  saveCheckpointFull,
  saveStory,
  saveUploadedCharacterPhoto,
} from "../lib/storage";
import { isNativeAndroid } from "../lib/nativeBridge";
import {
  SERVER_URL_KEY,
  fillMissingStoryNarration,
  generateScenesSvgParallel,
  getStoryApiBase,
  regenerateStorySvgIllustrations,
} from "../lib/storyMedia";

const IMAGE_SOURCE_KEY = "dongeng_ai_image_source_v2";

type ImageSource = ImageSourceMode;

const BUILTIN_ART_POOL = [
  MIKO_IMAGES.scene1,
  MIKO_IMAGES.scene2,
  MIKO_IMAGES.scene3,
  MIKO_IMAGES.scene4,
  MIKO_IMAGES.scene5,
];

const BUILTIN_FRAMINGS: Array<{ pos: string; scale: number }> = [
  { pos: "50% 45%", scale: 1.0 },
  { pos: "28% 42%", scale: 1.14 },
  { pos: "72% 45%", scale: 1.12 },
  { pos: "50% 25%", scale: 1.16 },
  { pos: "50% 62%", scale: 1.1 },
];

function applyBuiltInArtToScenes(scenes: SceneItem[]): SceneItem[] {
  return scenes.map((sc, i) => {
    if (sc.imageUrl) return sc;
    const framing = BUILTIN_FRAMINGS[i % BUILTIN_FRAMINGS.length];
    return {
      ...sc,
      imageUrl: BUILTIN_ART_POOL[i % BUILTIN_ART_POOL.length],
      imageObjectPosition: sc.imageObjectPosition || framing.pos,
      imageScale: sc.imageScale || framing.scale,
    };
  });
}

function getSavedImageSource(): ImageSource {
  try {
    const saved = localStorage.getItem(IMAGE_SOURCE_KEY);
    if (
      saved === "story_svg" ||
      saved === "ai" ||
      saved === "builtin" ||
      saved === "upload"
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return "story_svg";
}

function isBillingOrQuotaError(message: string): boolean {
  return /berbayar|billing|kunci api|quota|kuota|429|403/i.test(message);
}

function isConnectionError(message: string): boolean {
  return /belum terhubung|failed to fetch|network|cors|tidak dapat menjangkau/i.test(message);
}

const getApiBase = getStoryApiBase;

interface CreateStoryTabProps {
  initialDraft: StoryFormDraft | null;
  folderSettings: FolderSettings;
  watermarkSettings?: WatermarkSettings;
  existingFolderNames?: string[];
  syncedStory?: StoryItem | null;
  onOpenWatermark?: () => void;
  onChangeMasterFolder?: () => void;
  onStoryCreated: (story: StoryItem) => void;
  onPlayStory: (story: StoryItem) => void;
  onSaveStory?: (story: StoryItem) => void;
  onEditScenes?: (story: StoryItem) => void;
}

const AGE_GROUPS: AgeGroup[] = ["3-5 tahun", "6-8 tahun", "9-12 tahun"];
const ART_STYLES: Array<{ id: ArtStyle; desc: string }> = [
  { id: "Realistis", desc: "Tampilan foto alami seperti asli (terbaik untuk prompt Meta AI WA)." },
  { id: "Kartun 2D", desc: "Garis tebal, warna cerah, mudah dilihat anak." },
  { id: "Buku Cerita", desc: "Ilustrasi cat air hangat seperti dongeng klasik." },
  { id: "3D Lucu", desc: "Tampilan lembut seperti film animasi modern." },
];

const PIPELINE_STAGES = [
  { num: 1, title: "AI menulis cerita anak" },
  { num: 2, title: "Memecah cerita menjadi adegan" },
  { num: 3, title: "Membuat 1 gambar acuan karakter utama" },
  { num: 4, title: "Menggambar semua adegan & sampul" },
  { num: 5, title: "Membuat suara narator & subtitle" },
  { num: 6, title: "Menyimpan paket animasi & folder cerita" },
];

export function CreateStoryTab({
  initialDraft,
  folderSettings,
  watermarkSettings,
  existingFolderNames = [],
  syncedStory,
  onOpenWatermark,
  onChangeMasterFolder,
  onStoryCreated,
  onPlayStory,
  onSaveStory,
  onEditScenes,
}: CreateStoryTabProps) {
  const [form, setForm] = useState<StoryFormDraft>({
    title: "",
    mainCharacter: "",
    ageGroup: "6-8 tahun",
    durationSec: 30,
    artStyle: "Kartun 2D",
    moralMessage: "",
    targetPlatform: "wa_status",
    targetAspect: "9:16",
  });

  const [formError, setFormError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [checkpoint, setCheckpoint] = useState<GenerationCheckpoint | null>(() => getCheckpoint());
  const [stage, setStage] = useState(0);
  const [percent, setPercent] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [finishedStory, setFinishedStory] = useState<StoryItem | null>(null);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBase());
  const [serverStatusMsg, setServerStatusMsg] = useState("");
  const [checkingServer, setCheckingServer] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [imageSource, setImageSource] = useState<ImageSource>(() => getSavedImageSource());
  const [uploadedPhoto, setUploadedPhoto] = useState<UploadedCharacterPhoto | null>(null);
  const [photoNotice, setPhotoNotice] = useState("");
  const [aiPromptInput, setAiPromptInput] = useState("");
  const [aiPromptScenes, setAiPromptScenes] = useState<number>(6);
  const [aiPromptStyle, setAiPromptStyle] = useState<ArtStyle>("Realistis");
  const [aiIdeaLoading, setAiIdeaLoading] = useState(false);
  const [aiIdeaMsg, setAiIdeaMsg] = useState("");
  const [aiIdeaResult, setAiIdeaResult] = useState<{
    title: string;
    mainCharacter: string;
    synopsis: string;
    moralMessage: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRef = useRef(false);

  const handleUploadCharacterPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoNotice("Pilih file gambar (JPG, PNG, atau WebP).");
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Gagal membaca foto."));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
      const photo: UploadedCharacterPhoto = {
        name: file.name || "karakter-acuan.jpg",
        mimeType: file.type || "image/jpeg",
        base64,
        dataUrl,
        updatedAt: new Date().toISOString(),
      };
      await saveUploadedCharacterPhoto(photo);
      setUploadedPhoto(photo);
      setPhotoNotice("Foto karakter tersimpan lokal dan otomatis dipakai untuk cerita berikutnya.");
    } catch {
      setPhotoNotice("Gagal membaca foto karakter. Coba pilih gambar lain.");
    }
  };

  const handleClearUploadedPhoto = async () => {
    await clearUploadedCharacterPhoto();
    setUploadedPhoto(null);
    setPhotoNotice("Foto karakter dihapus. Kembali memakai acuan bawaan.");
  };

  const handleUseDefaultMiko = () => {
    setForm((prev) => ({
      ...prev,
      mainCharacter: "Miko si kucing oranye memakai syal biru",
    }));
    setPhotoNotice("Karakter diatur ke Miko si kucing oranye bawaan.");
  };

  const handleSelectImageSource = (src: ImageSource) => {
    setImageSource(src);
    try {
      localStorage.setItem(IMAGE_SOURCE_KEY, src);
    } catch {
      // ignore
    }
  };

  const handleSaveAndTestServer = async () => {
    const cleaned = serverUrlInput.trim().replace(/\/$/, "");
    if (!cleaned.startsWith("https://")) {
      setServerStatusMsg("Masukkan URL server yang diawali https:// (hasil tombol Publish).");
      return;
    }
    setCheckingServer(true);
    setServerStatusMsg("Memeriksa koneksi ke server AI...");
    try {
      const res = await fetch(`${cleaned}/api/health`);
      const text = await res.text();
      const data = JSON.parse(text) as { ok?: boolean; hasApiKey?: boolean };
      if (!res.ok || !data.ok) {
        throw new Error("Respons server tidak sesuai.");
      }
      localStorage.setItem(SERVER_URL_KEY, cleaned);
      setServerStatusMsg(
        data.hasApiKey
          ? "Terhubung ke server AI! Tekan tombol Lanjutkan untuk membuat cerita."
          : "Server terhubung, tetapi kunci Gemini belum diatur di panel Settings > Secrets."
      );
    } catch {
      setServerStatusMsg(
        "Belum bisa terhubung. Pastikan URL sudah di-Publish ke publik dan bisa dibuka tanpa login."
      );
    } finally {
      setCheckingServer(false);
    }
  };

  const handleFinishWithBuiltInArt = async (targetCp?: GenerationCheckpoint | null) => {
    const cp = targetCp ?? checkpoint;
    if (!cp?.storyMeta || cp.scenes.length === 0) return;
    const activeForm = cp.form;
    const currentPlan = calculateStoryPlan(activeForm.durationSec);
    const enrichedScenes: SceneItem[] = applyBuiltInArtToScenes(cp.scenes);

    const createdAt = new Date().toISOString();
    const folderName = buildUniqueStoryFolderName(
      activeForm.title,
      activeForm.durationSec,
      createdAt,
      existingFolderNames
    );
    const newStory: StoryItem = {
      id: cp.id,
      title: activeForm.title.trim(),
      mainCharacter: activeForm.mainCharacter.trim(),
      characterAppearance: cp.storyMeta.characterAppearance,
      ageGroup: activeForm.ageGroup,
      durationSec: activeForm.durationSec,
      sceneDurationSec: cp.storyMeta.sceneDurationSec,
      artStyle: activeForm.artStyle,
      moralMessage: cp.storyMeta.moralMessage,
      youtubeDescription: cp.storyMeta.youtubeDescription,
      wordCount: cp.storyMeta.wordCount,
      coverUrl: enrichedScenes[0]?.imageUrl || APP_ICON_URL,
      characterSheetUrl: uploadedPhoto?.dataUrl || APP_ICON_URL,
      scenes: enrichedScenes,
      createdAt,
      folderName,
      folderLocation: folderSettings.activeFolderPath,
      estimatedSizeMb: currentPlan.estimatedSizeMb,
      isFavorite: false,
      imageSourceMode: "builtin",
      targetPlatform: activeForm.targetPlatform || "wa_status",
      targetAspect: activeForm.targetAspect || getPlatformPreset(activeForm.targetPlatform).aspect,
    };

    await saveStory(newStory);
    await saveCheckpointFull(null);
    setCheckpoint(null);
    setErrorBanner("");
    setStage(6);
    setPercent(100);
    setStatusMessage("Cerita selesai disimpan dengan ilustrasi contoh Miko!");
    setFinishedStory(newStory);
    onStoryCreated(newStory);
  };

  useEffect(() => {
    void getCheckpointFull().then((full) => {
      if (full) setCheckpoint(full);
    });
    void getUploadedCharacterPhoto().then((photo) => {
      if (photo) setUploadedPhoto(photo);
    });
  }, []);

  useEffect(() => {
    if (initialDraft) {
      setForm(initialDraft);
      setFinishedStory(null);
      setErrorBanner("");
    }
  }, [initialDraft]);

  useEffect(() => {
    if (syncedStory && finishedStory && syncedStory.id === finishedStory.id) {
      setFinishedStory(syncedStory);
    }
  }, [syncedStory, finishedStory]);

  const plan = calculateStoryPlan(form.durationSec, form.desiredSceneCount);

  const handleGeneratePromptIdea = async () => {
    if (!navigator.onLine) {
      setAiIdeaMsg("Sambungkan internet terlebih dahulu agar Gemini (gratis) bisa membuat ide cerita.");
      return;
    }
    setAiIdeaLoading(true);
    setAiIdeaMsg("Gemini sedang merangkai judul & cerita seru...");
    try {
      const res = await fetch(`${getApiBase()}/api/ai/prompt-idea`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptIdea: aiPromptInput.trim(),
          ageGroup: form.ageGroup,
          sceneCount: aiPromptScenes,
          targetPlatform: form.targetPlatform || "wa_status",
          targetAspect: form.targetAspect || getPlatformPreset(form.targetPlatform).aspect,
        }),
      });
      const text = await res.text();
      let data: {
        title?: string;
        mainCharacter?: string;
        synopsis?: string;
        moralMessage?: string;
        message?: string;
      } = {};
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Server AI belum terhubung. Pastikan URL server publik sudah benar.");
      }
      if (!res.ok || !data.title || !data.mainCharacter) {
        throw new Error(data.message || "Gagal membuat ide cerita dari AI.");
      }
      const matchedOpt =
        SCENE_COUNT_OPTIONS.find((o) => o.count === aiPromptScenes) || SCENE_COUNT_OPTIONS[0];
      const nextIdea = {
        title: data.title,
        mainCharacter: data.mainCharacter,
        synopsis: data.synopsis || "",
        moralMessage: data.moralMessage || "",
      };
      setAiIdeaResult(nextIdea);
      setForm((prev) => ({
        ...prev,
        title: nextIdea.title,
        mainCharacter: nextIdea.mainCharacter,
        moralMessage: nextIdea.moralMessage,
        desiredSceneCount: aiPromptScenes,
        durationSec: matchedOpt.durationSec,
        artStyle: aiPromptStyle,
      }));
      handleSelectImageSource("upload");
      setFormError("");
      setAiIdeaMsg(
        `Ide seru siap (${aiPromptScenes} adegan)! Kamu bisa langsung tekan "Buat Cerita + Prompt WA (${aiPromptScenes} Adegan)" di bawah.`
      );
    } catch (err) {
      setAiIdeaMsg(err instanceof Error ? err.message : "Gagal membuat ide cerita AI.");
    } finally {
      setAiIdeaLoading(false);
    }
  };

  const handleStartPromptWaStory = () => {
    const matchedOpt =
      SCENE_COUNT_OPTIONS.find((o) => o.count === aiPromptScenes) || SCENE_COUNT_OPTIONS[0];
    const resolvedTitle =
      aiIdeaResult?.title || form.title.trim() || aiPromptInput.trim();
    const resolvedChar =
      aiIdeaResult?.mainCharacter ||
      form.mainCharacter.trim() ||
      "Miko si kucing kampung oranye berbulu halus dengan syal biru";
    if (!resolvedTitle) {
      setAiIdeaMsg(
        "Tulis ide / judul prompt dulu, atau tekan tombol Buat Ide Cerita Menarik (AI) di atas."
      );
      return;
    }
    const nextForm: StoryFormDraft = {
      ...form,
      title: resolvedTitle,
      mainCharacter: resolvedChar,
      moralMessage: aiIdeaResult?.moralMessage || form.moralMessage,
      desiredSceneCount: aiPromptScenes,
      durationSec: matchedOpt.durationSec,
      artStyle: aiPromptStyle,
    };
    setForm(nextForm);
    handleSelectImageSource("upload");
    void runPipeline(null, "upload", nextForm);
  };

  const handleRandomIdea = () => {
    const others = RANDOM_STORY_IDEAS.filter((r) => r.title !== form.title);
    const pool = others.length ? others : RANDOM_STORY_IDEAS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const keepPlatform = form.targetPlatform || "wa_status";
    const keepAspect = form.targetAspect || getPlatformPreset(keepPlatform).aspect;
    setForm({
      ...picked,
      targetPlatform: keepPlatform,
      targetAspect: keepAspect,
    });
    setFormError("");
  };

  async function fetchImageWithRetry(payload: Record<string, unknown>, maxRetry = 2) {
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt <= maxRetry; attempt++) {
      try {
        const res = await fetch(`${getApiBase()}/api/ai/image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const text = await res.text();
        let data: { base64?: string; mimeType?: string; dataUrl?: string; message?: string } = {};
        try {
          data = JSON.parse(text);
        } catch {
          const connErr = new Error(
            "Server AI belum terhubung pada versi APK offline ini. Pastikan server publik sudah diatur."
          );
          (connErr as Error & { nonRetryable?: boolean }).nonRetryable = true;
          throw connErr;
        }
        if (!res.ok) {
          const errMsg = data.message || "Gagal membuat gambar AI.";
          const apiErr = new Error(errMsg);
          if (res.status === 403 || res.status === 429 || isBillingOrQuotaError(errMsg)) {
            (apiErr as Error & { nonRetryable?: boolean }).nonRetryable = true;
          }
          throw apiErr;
        }
        return data as { base64: string; mimeType: string; dataUrl: string };
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if ((lastErr as Error & { nonRetryable?: boolean }).nonRetryable) {
          throw lastErr;
        }
        if (attempt < maxRetry) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        }
      }
    }
    throw lastErr || new Error("Gagal membuat gambar setelah 2 kali percobaan.");
  }

  const runPipeline = async (
    resumeFrom?: GenerationCheckpoint | null,
    overrideImageSource?: ImageSource,
    overrideForm?: StoryFormDraft
  ) => {
    const activeForm = resumeFrom?.form ?? overrideForm ?? form;
    if (!activeForm.title.trim() || !activeForm.mainCharacter.trim()) {
      setFormError("Harap isi nomor 1 (Judul cerita) dan nomor 2 (Karakter utama).");
      return;
    }

    if (!navigator.onLine) {
      setErrorBanner(
        "Tidak ada koneksi internet. Cerita yang sudah jadi tetap bisa diputar offline. Sambungkan internet untuk membuat cerita AI baru."
      );
      return;
    }

    setFormError("");
    setErrorBanner("");
    setFinishedStory(null);
    setIsGenerating(true);
    cancelRef.current = false;

    const activeImageSource = overrideImageSource ?? imageSource;
    const currentPlan = calculateStoryPlan(activeForm.durationSec, activeForm.desiredSceneCount);
    const jobId = resumeFrom?.id || `story-${Date.now()}`;

    let currentMeta = resumeFrom?.storyMeta;
    let scenes: SceneItem[] = resumeFrom?.scenes ? [...resumeFrom.scenes] : [];
    let characterSheetUrl = resumeFrom?.characterSheetUrl || uploadedPhoto?.dataUrl || "";
    let characterSheetBase64 = uploadedPhoto?.base64 || "";
    let characterSheetMime = uploadedPhoto?.mimeType || "image/png";
    let coverUrl = resumeFrom?.coverUrl || "";
    let currentStage = resumeFrom?.stage || 0;
    let currentPercent = resumeFrom?.percent || 0;

    const updateProgress = (st: number, pct: number, msg: string, err?: string) => {
      currentStage = st;
      currentPercent = pct;
      setStage(st);
      setPercent(pct);
      setStatusMessage(msg);
      const cp: GenerationCheckpoint = {
        id: jobId,
        form: activeForm,
        stage: st,
        percent: pct,
        statusMessage: msg,
        storyMeta: currentMeta,
        scenes,
        characterSheetUrl,
        coverUrl,
        errorMessage: err,
        updatedAt: new Date().toISOString(),
      };
      setCheckpoint(cp);
      void saveCheckpointFull(cp);
    };

    // Keep Android screen awake during long Stage 4 cartoon drawing so WebView doesn't suspend/reset
    let wakeLock: { release?: () => Promise<void> } | null = null;
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: "screen") => Promise<{ release?: () => Promise<void> }> };
      };
      if (nav.wakeLock?.request) {
        wakeLock = await nav.wakeLock.request("screen");
      }
    } catch {
      // Ignore if Wake Lock unsupported or blocked
    }

    try {
      // STAGE 1 & 2: AI writes story + splits into scenes following exact formula
      if (!currentMeta || scenes.length === 0) {
        updateProgress(1, 10, "AI sedang menulis cerita anak yang aman dan hangat...");
        const storyRes = await fetch(`${getApiBase()}/api/ai/story`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(activeForm),
        });
        const storyText = await storyRes.text();
        let storyData: {
          message?: string;
          characterAppearance: string;
          moralMessage: string;
          youtubeDescription: string;
          wordCount: number;
          sceneDurationSec: number;
          scenes: Array<Omit<SceneItem, "id">>;
        };
        try {
          storyData = JSON.parse(storyText);
        } catch {
          throw new Error("Server AI belum terhubung pada versi APK offline ini. Cerita contoh Miko tetap bisa diputar offline, atau isi URL server publik saat build APK untuk membuat cerita AI baru.");
        }
        if (!storyRes.ok) {
          throw new Error(storyData.message || "Gagal membuat naskah cerita AI.");
        }

        updateProgress(2, 24, `Berhasil menyusun ${storyData.scenes.length} adegan sesuai skema durasi.`);
        currentMeta = {
          characterAppearance: storyData.characterAppearance,
          moralMessage: storyData.moralMessage,
          youtubeDescription: storyData.youtubeDescription,
          wordCount: storyData.wordCount,
          sceneDurationSec: storyData.sceneDurationSec,
        };
        scenes = storyData.scenes.map((s: Omit<SceneItem, "id">) => ({
          ...s,
          id: `${jobId}-sc-${s.sceneNumber}`,
        }));
        await new Promise((r) => setTimeout(r, 350));
      }

      if (cancelRef.current) throw new Error("Pembuatan cerita dijeda.");

      const activeAspect =
        activeForm.targetAspect || getPlatformPreset(activeForm.targetPlatform).aspect;
      let usedSvgFallback = false;

      // STAGE 3 & 4: Story-matched free AI SVG illustrations, paid AI raster images, or Miko sample
      if (activeImageSource === "builtin") {
        updateProgress(3, 42, "Menyiapkan ilustrasi contoh Miko...");
        characterSheetUrl = characterSheetUrl || APP_ICON_URL;
        await new Promise((r) => setTimeout(r, 200));

        updateProgress(4, 68, `Memasang ilustrasi contoh ke ${scenes.length} adegan...`);
        scenes = applyBuiltInArtToScenes(scenes);
        coverUrl = coverUrl || scenes[0]?.imageUrl || APP_ICON_URL;
        await new Promise((r) => setTimeout(r, 200));
      } else if (activeImageSource === "upload") {
        updateProgress(3, 44, "Menyiapkan prompt acuan karakter untuk upload sendiri...");
        characterSheetUrl = uploadedPhoto?.dataUrl || characterSheetUrl || "";
        await new Promise((r) => setTimeout(r, 200));

        updateProgress(
          4,
          68,
          `Menyiapkan ${scenes.length} slot gambar & prompt siap salin...`
        );
        coverUrl = uploadedPhoto?.dataUrl || coverUrl || APP_ICON_URL;
        await new Promise((r) => setTimeout(r, 200));
      } else if (activeImageSource === "story_svg") {
        updateProgress(3, 30, `Menyiapkan desain visual ${activeForm.mainCharacter} (${activeAspect})...`);
        const apiBase = getApiBase();
        const totalScenes = scenes.length;
        const svgBatch = await generateScenesSvgParallel({
          apiBase,
          title: activeForm.title,
          mainCharacter: activeForm.mainCharacter,
          characterAppearance: currentMeta.characterAppearance,
          artStyle: activeForm.artStyle,
          scenes,
          targetAspect: activeAspect,
          concurrency: 1,
          shouldCancel: () => cancelRef.current,
          onSceneUpdate: (updated) => {
            scenes = updated;
            const doneCount = updated.filter((s) => Boolean(s.imageUrl)).length;
            const pct = 32 + Math.round((doneCount / Math.max(1, totalScenes)) * 44);
            updateProgress(
              4,
              pct,
              `AI menggambar kartun adegan ${Math.min(totalScenes, doneCount + 1)}/${totalScenes} (${doneCount}/${totalScenes} selesai)...`
            );
          },
          onProgress: (done, total, scNum) => {
            const pct = 32 + Math.round((done / Math.max(1, total)) * 44);
            updateProgress(
              4,
              pct,
              `AI menggambar kartun adegan ${scNum}/${totalScenes} (${done}/${total} selesai — agar rapi, mohon tunggu)...`
            );
          },
        });
        scenes = svgBatch.scenes;
        if (svgBatch.fallbackCount > 0) usedSvgFallback = true;
        coverUrl = scenes[0]?.imageUrl || coverUrl || APP_ICON_URL;
        characterSheetUrl = uploadedPhoto?.dataUrl || coverUrl;
      } else {
        // STAGE 3: Generate 1 character reference image (paid raster image model)
        if (!characterSheetUrl) {
          updateProgress(3, 32, "AI sedang membuat 1 gambar acuan karakter utama...");
          const refImg = await fetchImageWithRetry(
            {
              prompt: `${currentMeta.characterAppearance}. Character name: ${activeForm.mainCharacter}`,
              aspectRatio: "1:1",
              isCharacterSheet: true,
              artStyle: activeForm.artStyle,
            },
            2
          );
          characterSheetUrl = refImg.dataUrl;
          characterSheetBase64 = refImg.base64;
          characterSheetMime = refImg.mimeType;
        }

        if (cancelRef.current) throw new Error("Pembuatan cerita dijeda.");

        // STAGE 4: Generate cover + every scene consistently using character reference
        const totalImgSteps = scenes.length + 1;
        for (let i = 0; i < scenes.length; i++) {
          if (cancelRef.current) throw new Error("Pembuatan cerita dijeda.");
          if (!scenes[i].imageUrl) {
            const pct = 36 + Math.round(((i + 1) / totalImgSteps) * 40);
            updateProgress(4, pct, `Menggambar adegan ${i + 1} dari ${scenes.length}...`);
            const imgRes = await fetchImageWithRetry(
              {
                prompt: scenes[i].imagePrompt,
                aspectRatio: activeAspect,
                referenceImageBase64: characterSheetBase64 || undefined,
                referenceMimeType: characterSheetBase64 ? characterSheetMime : undefined,
                artStyle: activeForm.artStyle,
              },
              2
            );
            scenes[i] = { ...scenes[i], imageUrl: imgRes.dataUrl };
          }
        }

        if (!coverUrl) {
          updateProgress(4, 78, "Membuat gambar sampul cerita...");
          const coverRes = await fetchImageWithRetry(
            {
              prompt: `Book cover illustration for children's story "${activeForm.title}". ${currentMeta.characterAppearance}. Joyful, inviting composition.`,
              aspectRatio: activeAspect,
              referenceImageBase64: characterSheetBase64 || undefined,
              referenceMimeType: characterSheetBase64 ? characterSheetMime : undefined,
              artStyle: activeForm.artStyle,
            },
            2
          );
          coverUrl = coverRes.dataUrl;
        }
      }

      if (cancelRef.current) throw new Error("Pembuatan cerita dijeda.");

      // STAGE 5: Indonesian voice narrator for ALL scenes (paced with retry backoff so slide 2+ never drops!)
      updateProgress(5, 78, "Membuat suara narator Bahasa Indonesia untuk semua adegan...");
      const tempStoryForTts: StoryItem = {
        id: jobId,
        title: activeForm.title.trim(),
        mainCharacter: activeForm.mainCharacter.trim(),
        characterAppearance: currentMeta.characterAppearance,
        ageGroup: activeForm.ageGroup,
        durationSec: activeForm.durationSec,
        sceneDurationSec: currentMeta.sceneDurationSec,
        artStyle: activeForm.artStyle,
        moralMessage: currentMeta.moralMessage,
        youtubeDescription: currentMeta.youtubeDescription,
        wordCount: currentMeta.wordCount,
        coverUrl: coverUrl || scenes[0]?.imageUrl || APP_ICON_URL,
        characterSheetUrl: characterSheetUrl || undefined,
        scenes,
        createdAt: new Date().toISOString(),
        folderName: "",
        folderLocation: folderSettings.activeFolderPath,
        estimatedSizeMb: currentPlan.estimatedSizeMb,
        isFavorite: false,
        imageSourceMode: activeImageSource,
        targetPlatform: activeForm.targetPlatform || "wa_status",
        targetAspect: activeAspect,
      };
      const ttsResult = await fillMissingStoryNarration(
        getApiBase(),
        tempStoryForTts,
        (pct, lbl) => {
          updateProgress(5, 78 + Math.round((pct / 100) * 16), lbl);
        },
        () => cancelRef.current,
        {
          timeoutMs: 12000,
          maxRetry: 1,
          gapMs: 650,
          maxConsecutiveFailures: 2,
        }
      );
      scenes = ttsResult.story.scenes;
      if (cancelRef.current) throw new Error("Pembuatan cerita dijeda.");

      // STAGE 6: Finalize and save locally to IndexedDB
      updateProgress(6, 98, "Menyimpan cerita, adegan, gambar, dan subtitle ke perangkat...");
      const createdAt = new Date().toISOString();
      const folderName = buildUniqueStoryFolderName(
        activeForm.title,
        currentPlan.durationSec,
        createdAt,
        existingFolderNames
      );
      const newStory: StoryItem = {
        id: jobId,
        title: activeForm.title.trim(),
        mainCharacter: activeForm.mainCharacter.trim(),
        characterAppearance: currentMeta.characterAppearance,
        ageGroup: activeForm.ageGroup,
        durationSec: currentPlan.durationSec,
        sceneDurationSec: currentMeta.sceneDurationSec,
        artStyle: activeForm.artStyle,
        moralMessage: currentMeta.moralMessage,
        youtubeDescription: currentMeta.youtubeDescription,
        wordCount: currentMeta.wordCount,
        coverUrl: coverUrl || scenes[0]?.imageUrl || APP_ICON_URL,
        characterSheetUrl: characterSheetUrl || uploadedPhoto?.dataUrl || undefined,
        scenes,
        createdAt,
        folderName,
        folderLocation: folderSettings.activeFolderPath,
        estimatedSizeMb: currentPlan.estimatedSizeMb,
        isFavorite: false,
        imageSourceMode: activeImageSource,
        targetPlatform: activeForm.targetPlatform || "wa_status",
        targetAspect: activeAspect,
      };

      await saveStory(newStory);
      // Automatically write every part (txt, srt, cover, scene jpg, wav) into its own subfolder inside Master Folder
      try {
        updateProgress(6, 99, `Menyimpan file per adegan ke folder ${folderName}...`);
        await saveStoryPartsToMasterFolder(newStory, undefined, watermarkSettings);
      } catch {
        // Non-fatal: story is already safely stored inside IndexedDB
      }
      await saveCheckpointFull(null);
      setCheckpoint(null);
      setStage(6);
      setPercent(100);
      setStatusMessage(
        activeImageSource === "upload"
          ? "Naskah, suara narator & prompt siap! Tekan tombol Upload Gambar per Adegan untuk mengisi gambar realistis."
          : activeImageSource === "story_svg"
          ? usedSvgFallback
            ? "Dongeng animasi siap disimpan! Sebagian adegan memakai latar langit sementara."
            : "Dongeng animasi dengan ilustrasi AI sesuai cerita dan suara narator siap disimpan sebagai MP4!"
          : activeImageSource === "builtin"
          ? "Cerita selesai disimpan dengan ilustrasi contoh Miko!"
          : "Dongeng animasi siap diputar dan disimpan sebagai video MP4!"
      );
      setFinishedStory(newStory);
      onStoryCreated(newStory);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat membuat cerita.";
      setErrorBanner(msg);
      updateProgress(currentStage || 1, currentPercent || 10, "Proses terhenti — kemajuan disimpan.", msg);
    } finally {
      try {
        await wakeLock?.release?.();
      } catch {
        // ignore
      }
      setIsGenerating(false);
    }
  };

  if (isGenerating || (checkpoint && errorBanner && !finishedStory)) {
    const hasScriptReady = Boolean(checkpoint?.storyMeta && checkpoint.scenes.length > 0);
    const displayStage = stage || checkpoint?.stage || 0;
    const displayPercent = percent || checkpoint?.percent || 0;
    const shouldShowServerForm =
      !getApiBase() || isConnectionError(errorBanner) || showServerConfig;
    const stageList =
      imageSource === "builtin"
        ? [
            { num: 1, title: "AI menulis cerita anak" },
            { num: 2, title: "Memecah cerita menjadi adegan" },
            { num: 3, title: "Menyiapkan ilustrasi contoh Miko" },
            { num: 4, title: "Memasang ilustrasi & sampul" },
            { num: 5, title: "Membuat suara narator semua adegan" },
            { num: 6, title: "Menyimpan paket animasi & folder cerita" },
          ]
        : imageSource === "upload"
        ? [
            { num: 1, title: "AI menulis cerita anak" },
            { num: 2, title: "Memecah cerita menjadi adegan" },
            { num: 3, title: "Menyiapkan prompt acuan karakter" },
            { num: 4, title: "Menyiapkan slot upload gambar per adegan" },
            { num: 5, title: "Membuat suara narator semua adegan" },
            { num: 6, title: "Menyimpan naskah & folder cerita" },
          ]
        : imageSource === "story_svg"
        ? [
            { num: 1, title: "AI menulis cerita anak" },
            { num: 2, title: "Memecah cerita menjadi adegan" },
            { num: 3, title: "Menyiapkan desain karakter sesuai cerita" },
            { num: 4, title: "AI menggambar tiap adegan sesuai cerita (gratis)" },
            { num: 5, title: "Membuat suara narator semua adegan" },
            { num: 6, title: "Menyimpan paket animasi & folder cerita" },
          ]
        : PIPELINE_STAGES;

    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-14 overflow-hidden rounded-[16px] bg-[#6C4CF1]/10 shrink-0">
              <img
                src={checkpoint?.characterSheetUrl || APP_ICON_URL}
                alt="Proses AI"
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[22px] font-bold text-[#33261A]">
                {errorBanner ? "Proses Dijeda" : "Membuat Dongeng Animasi"}
              </h2>
              <p className="truncate text-[14px] text-[#6E5D4E]">{form.title || checkpoint?.form.title}</p>
            </div>
            <span className="font-display text-[22px] font-bold text-[#6C4CF1] tabular-nums">
              {displayPercent}%
            </span>
          </div>

          <div className="mt-5 h-3.5 w-full overflow-hidden rounded-full bg-[#FFF1B8]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#6C4CF1] to-[#2FA8FF] transition-all duration-300"
              style={{ width: `${Math.max(4, displayPercent)}%` }}
            />
          </div>

          <p className="mt-3 text-[15px] font-semibold text-[#33261A]">{statusMessage}</p>

          {errorBanner && (
            <div className="mt-4 space-y-3 rounded-[14px] bg-amber-50 p-4 text-[14px] text-amber-900 border border-amber-200">
              <div className="flex items-start gap-2.5">
                {navigator.onLine ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                ) : (
                  <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                )}
                <div className="space-y-1">
                  <p className="font-bold">
                    {hasScriptReady && isBillingOrQuotaError(errorBanner)
                      ? "Naskah cerita sudah selesai dibuat AI!"
                      : "Belum berhasil melanjutkan"}
                  </p>
                  <p>
                    {hasScriptReady && isBillingOrQuotaError(errorBanner)
                      ? "Lukisan AI berbayar membutuhkan Billing. Lanjutkan dengan Ilustrasi AI sesuai cerita (gratis) agar tiap adegan cocok dengan tokoh ceritamu."
                      : errorBanner}
                  </p>
                </div>
              </div>

              {hasScriptReady && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectImageSource("upload");
                      void runPipeline(checkpoint, "upload");
                    }}
                    className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#FF8A3D] px-4 text-[15px] font-bold text-white shadow-sm hover:bg-[#EA7121]"
                  >
                    <ImagePlus className="h-5 w-5" />
                    <span>Isi Gambar Sendiri per Adegan (Gratis)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectImageSource("story_svg");
                      void runPipeline(checkpoint, "story_svg");
                    }}
                    className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white shadow-sm hover:bg-[#5436D6]"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Selesaikan dengan Ilustrasi AI (Gratis)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectImageSource("builtin");
                      void handleFinishWithBuiltInArt(checkpoint);
                    }}
                    className="w-full py-1 text-center text-[13px] font-bold text-amber-900/80 underline underline-offset-2"
                  >
                    Atau pakai gambar contoh Miko saja
                  </button>
                </div>
              )}

              {(isNativeAndroid() || !getApiBase()) && (
                <div className="border-t border-amber-200/80 pt-2.5">
                  {!shouldShowServerForm ? (
                    <button
                      type="button"
                      onClick={() => setShowServerConfig(true)}
                      className="text-[13px] font-bold text-[#6C4CF1] underline underline-offset-2"
                    >
                      Ubah URL Server ({getApiBase().replace(/^https?:\/\//, "")})
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <label className="block text-[13px] font-bold text-[#33261A]">
                        Hubungkan ke URL Server Publik (hasil Publish)
                      </label>
                      <input
                        type="url"
                        value={serverUrlInput}
                        onChange={(e) => setServerUrlInput(e.target.value)}
                        placeholder="https://dongeng-animasi-ai.ai.studio"
                        className="h-[46px] w-full rounded-[12px] border border-amber-300 bg-white px-3 text-[14px] text-[#33261A] outline-none focus:border-[#6C4CF1]"
                      />
                      <button
                        type="button"
                        disabled={checkingServer}
                        onClick={handleSaveAndTestServer}
                        className="flex min-h-[46px] w-full items-center justify-center rounded-[12px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white disabled:opacity-60"
                      >
                        {checkingServer ? "Memeriksa..." : "Simpan & Tes Koneksi Server"}
                      </button>
                      {serverStatusMsg && (
                        <p className="text-[13px] font-semibold text-[#33261A]">{serverStatusMsg}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mt-5 space-y-2.5">
            {stageList.map((st) => {
              const done =
                displayPercent === 100 ||
                displayStage > st.num ||
                (hasScriptReady && st.num <= 2);
              const active = displayStage === st.num && !done && isGenerating;
              return (
                <div
                  key={st.num}
                  className={`flex items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-[14px] ${
                    done
                      ? "bg-emerald-50 text-emerald-900"
                      : active
                      ? "bg-[#6C4CF1]/10 text-[#6C4CF1] font-bold"
                      : "bg-[#FFF8EC] text-[#6E5D4E]"
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[13px] font-bold tabular-nums shadow-xs">
                    {done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : st.num}
                  </span>
                  <span>
                    Tahap {st.num}: {st.title}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {isGenerating ? (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-[16px] border border-[#33261A]/20 bg-white px-5 text-[15px] font-bold text-[#33261A]"
              >
                <span>Jeda Proses</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    runPipeline(
                      checkpoint,
                      hasScriptReady && isBillingOrQuotaError(errorBanner) ? "story_svg" : undefined
                    )
                  }
                  className="flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-5 text-[16px] font-bold text-white hover:bg-[#EA7121]"
                >
                  <RefreshCw className="h-5 w-5" />
                  <span>Coba Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void saveCheckpointFull(null);
                    setCheckpoint(null);
                    setErrorBanner("");
                    setStage(0);
                    setPercent(0);
                  }}
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-[#33261A]/20 bg-white px-5 text-[15px] font-bold text-[#33261A]"
                >
                  <RotateCcw className="h-5 w-5" />
                  <span>Ubah Cerita</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (finishedStory) {
    const usedUploadMode = finishedStory.imageSourceMode === "upload";
    const usedBuiltInArt =
      !usedUploadMode &&
      (finishedStory.imageSourceMode === "builtin" ||
        finishedStory.characterSheetUrl === APP_ICON_URL);
    const usedStorySvg = finishedStory.imageSourceMode === "story_svg";
    const narratedCount = finishedStory.scenes.filter((sc) => Boolean(sc.audioUrl)).length;
    const filledImgCount = finishedStory.scenes.filter((sc) => Boolean(sc.imageUrl)).length;
    const missingUploadCount = finishedStory.scenes.length - filledImgCount;
    const missingArtCount = usedUploadMode
      ? 0
      : finishedStory.scenes.filter((sc) => Boolean(sc.usedFallback)).length;

    const handleRetryMissingScenes = async () => {
      if (!navigator.onLine) {
        setErrorBanner("Sambungkan internet terlebih dahulu untuk menggambar ulang adegan yang kosong.");
        return;
      }
      setIsGenerating(true);
      setStage(4);
      setPercent(10);
      setStatusMessage(`Menggambar ulang ${missingArtCount} adegan yang belum ada karakternya...`);
      cancelRef.current = false;
      try {
        const activeAspect =
          finishedStory.targetAspect || getPlatformPreset(finishedStory.targetPlatform).aspect;
        const fixed = await regenerateStorySvgIllustrations(
          getApiBase(),
          finishedStory,
          activeAspect,
          (pct, lbl) => {
            setPercent(pct);
            setStatusMessage(lbl);
          },
          () => cancelRef.current,
          undefined,
          true
        );
        await saveStory(fixed.story);
        try {
          await saveStoryPartsToMasterFolder(fixed.story, undefined, watermarkSettings);
        } catch {
          // non-fatal
        }
        setFinishedStory(fixed.story);
        onStoryCreated(fixed.story);
      } finally {
        setIsGenerating(false);
      }
    };

    return (
      <div className="mx-auto max-w-2xl rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10 text-center space-y-5">
        <div className="mx-auto max-w-md overflow-hidden rounded-[16px] shadow-md">
          <img
            src={finishedStory.coverUrl}
            alt={finishedStory.title}
            className="aspect-video w-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
        <div>
          <p className="text-[13px] font-bold text-[#6C4CF1]">
            {usedUploadMode
              ? missingUploadCount > 0
                ? `Naskah & Prompt Siap · ${filledImgCount}/${finishedStory.scenes.length} Gambar Terisi`
                : `Gambar Upload Sendiri Lengkap (${filledImgCount}/${finishedStory.scenes.length})`
              : usedStorySvg
              ? "Ilustrasi Kartun AI Sesuai Cerita (Gratis)"
              : usedBuiltInArt
              ? "Naskah AI · Gambar Contoh Miko"
              : "Selesai Dibuat & Tersimpan Lokal"}
          </p>
          <h2 className="mt-1 font-display text-[26px] font-bold text-[#33261A]">
            {finishedStory.title}
          </h2>
          <p className="mt-1 text-[14px] text-[#6E5D4E]">
            {finishedStory.scenes.length} adegan · {finishedStory.wordCount} kata · {finishedStory.durationSec} detik · {narratedCount}/{finishedStory.scenes.length} suara narator
          </p>
          <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-[12px] bg-[#FFF8EC] px-3 py-1.5 text-[12px] font-bold text-[#6C4CF1]">
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {finishedStory.folderLocation} / {finishedStory.folderName}
            </span>
          </p>
        </div>

        {(usedUploadMode || missingUploadCount > 0) && onEditScenes && (
          <div className="rounded-[14px] border border-[#6C4CF1]/25 bg-[#6C4CF1]/8 p-3.5 text-center space-y-2.5">
            <p className="text-[13px] font-semibold text-[#33261A]">
              {missingUploadCount > 0
                ? `Salin prompt siap pakai untuk tiap adegan (Realistis / 3D / Buku Cerita), buat gambar di AI gratis pilihanmu, lalu upload di sini.`
                : `Semua gambar adegan sudah terisi. Kamu masih bisa mengganti gambar atau memilih sampul kapan saja.`}
            </p>
            <button
              type="button"
              onClick={() => onEditScenes(finishedStory)}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[14px] bg-emerald-600 px-4 text-[15px] font-bold text-white shadow-sm hover:bg-emerald-700"
            >
              <MessageCircle className="h-5 w-5 shrink-0" />
              <span>
                Salin ke WA AI &amp; Upload ({filledImgCount}/{finishedStory.scenes.length})
              </span>
            </button>
          </div>
        )}

        {missingArtCount > 0 && (
          <div className="rounded-[14px] border border-amber-200 bg-amber-50 p-3.5 text-center space-y-2.5">
            <p className="text-[13px] font-semibold text-amber-900">
              {missingArtCount} adegan masih memakai latar sementara karena koneksi/kuota AI sempat sibuk.
            </p>
            <button
              type="button"
              onClick={() => void handleRetryMissingScenes()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white hover:bg-[#5436D6]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Lengkapi {missingArtCount} Adegan yang Kosong</span>
            </button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onPlayStory(finishedStory)}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-5 text-[16px] font-bold text-white hover:bg-[#5436D6]"
          >
            <Play className="h-5 w-5 fill-current" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveStory?.(finishedStory)}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-5 text-[16px] font-bold text-white hover:bg-[#EA7121]"
          >
            <Download className="h-5 w-5" />
            <span>Simpan Video MP4</span>
          </button>
        </div>
        {!usedUploadMode && missingUploadCount === 0 && onEditScenes && (
          <button
            type="button"
            onClick={() => onEditScenes(finishedStory)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border border-[#6C4CF1]/25 bg-white px-5 text-[14px] font-bold text-[#6C4CF1]"
          >
            <ImagePlus className="h-4 w-4 shrink-0" />
            <span>Atur / Ganti Gambar Adegan</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setFinishedStory(null);
            setForm({
              title: "",
              mainCharacter: "",
              ageGroup: "6-8 tahun",
              durationSec: 30,
              artStyle: "Kartun 2D",
              moralMessage: "",
              targetPlatform: "wa_status",
              targetAspect: "9:16",
            });
          }}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border border-[#33261A]/15 bg-[#FFF8EC] px-5 text-[14px] font-bold text-[#33261A]"
        >
          <Sparkles className="h-4 w-4 text-[#6C4CF1]" />
          <span>Buat Cerita Baru</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-28">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-bold text-[#33261A]">Buat Cerita Baru</h1>
          <p className="text-[15px] text-[#6E5D4E]">
            Isi 6 langkah singkat, lalu AI membuat cerita dan animasi buku ceritanya.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRandomIdea}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-[#6C4CF1]/25 bg-white px-5 text-[15px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/5"
        >
          <Shuffle className="h-5 w-5" />
          <span>Acak Ide</span>
        </button>
      </div>

      {checkpoint && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-[#FFF1B8] p-4 border border-[#FFC93D]">
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-[#33261A]">
              {checkpoint.storyMeta && checkpoint.scenes.length > 0
                ? "Naskah cerita sudah selesai dibuat AI"
                : "Ada cerita yang belum selesai"}
            </p>
            <p className="truncate text-[13px] text-[#5C4B3B]">{checkpoint.form.title}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {checkpoint.storyMeta && checkpoint.scenes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  handleSelectImageSource("story_svg");
                  void runPipeline(checkpoint, "story_svg");
                }}
                className="flex min-h-[48px] items-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white"
              >
                <Sparkles className="h-4 w-4" />
                <span>Selesaikan Gratis</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => runPipeline(checkpoint)}
              className="flex min-h-[48px] items-center gap-2 rounded-[14px] bg-white px-4 text-[14px] font-bold text-[#33261A] border border-[#33261A]/15"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Lanjutkan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void saveCheckpointFull(null);
                setCheckpoint(null);
                setErrorBanner("");
              }}
              className="flex min-h-[48px] items-center gap-2 rounded-[14px] px-3 text-[13px] font-bold text-red-700 hover:bg-red-50"
            >
              <span>Hapus Draf</span>
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div className="mb-4 rounded-[14px] bg-red-50 p-3.5 text-[14px] font-semibold text-red-800 border border-red-200">
          {formError}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Pilihan Tujuan Upload & Skala (WA Status, TikTok, YouTube, Reels, Cerita IG/FB, Postingan) */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border-2 border-[#6C4CF1]/25 lg:col-span-2">
          <p className="mb-1 font-display text-[19px] font-bold text-[#33261A]">
            Pilih Tujuan Upload (Skala &amp; Platform)
          </p>
          <p className="mb-3 text-[13px] text-[#6E5D4E]">
            Pilih mau diupload ke mana dulu — skala rasio layar, jumlah adegan, prompt AI gratis untuk <strong>WA Meta AI</strong>, pemutar, dan ekspor MP4 otomatis menyesuaikan.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
            {PLATFORM_PRESETS.map((preset) => {
              const active = (form.targetPlatform || "wa_status") === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setAiPromptScenes(preset.defaultSceneCount);
                    setForm((prev) => ({
                      ...prev,
                      targetPlatform: preset.id,
                      targetAspect: preset.aspect,
                      durationSec: preset.defaultDurationSec,
                      desiredSceneCount: preset.defaultSceneCount,
                    }));
                  }}
                  className={`flex min-h-[68px] flex-col items-start justify-center rounded-[14px] px-3 py-2 text-left transition border ${
                    active
                      ? "bg-[#6C4CF1] text-white border-[#6C4CF1] shadow-sm"
                      : "bg-[#FFF8EC] text-[#33261A] border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  <span className="text-[13.5px] font-bold leading-tight">{preset.label}</span>
                  <span
                    className={`mt-0.5 text-[11.5px] font-semibold tabular-nums ${
                      active ? "text-[#FFC93D]" : "text-[#6E5D4E]"
                    }`}
                  >
                    {preset.aspect} ({preset.orientationLabel}) · {preset.defaultSceneCount} adegan
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 text-[12px] font-semibold text-[#6C4CF1]">
            {getPlatformPreset(form.targetPlatform).note} · Resolusi{" "}
            {getResolutionLabel("720p", form.targetAspect || getPlatformPreset(form.targetPlatform).aspect)} (720p) /{" "}
            {getResolutionLabel("1080p", form.targetAspect || getPlatformPreset(form.targetPlatform).aspect)} (1080p)
          </p>
        </div>

        {/* Ruang Khusus: Prompt AI Gratis per Adegan -> Salin ke WA AI */}
        <section className="rounded-[20px] bg-gradient-to-br from-[#6C4CF1]/10 via-white to-emerald-50 p-5 shadow-sm border-2 border-[#6C4CF1]/30 lg:col-span-2 space-y-3.5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#6C4CF1] text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[19px] sm:text-[21px] font-bold leading-snug text-[#33261A]">
                Ruang Prompt AI Gratis (Cerita Seru &rarr; WA AI)
              </h2>
              <p className="text-[13px] text-[#5C4B3B]">
                Otomatis menyesuaikan skala tujuan upload di atas supaya hasil gambar dari <strong>Meta AI WhatsApp</strong> langsung pas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-white px-3 py-2 border border-[#6C4CF1]/20 text-[12.5px] font-bold text-[#33261A] tabular-nums">
            <span className="text-[#6C4CF1]">Target Aktif:</span>
            <span>{getPlatformPreset(form.targetPlatform).label}</span>
            <span className="text-[#6E5D4E]">·</span>
            <span>
              {form.targetAspect || getPlatformPreset(form.targetPlatform).aspect} (
              {getPlatformPreset(form.targetPlatform).orientationLabel})
            </span>
            <span className="text-[#6E5D4E]">·</span>
            <span>
              {getResolutionLabel("720p", form.targetAspect || getPlatformPreset(form.targetPlatform).aspect)}
            </span>
          </div>

          <div className="space-y-2">
            <label className="block text-[13.5px] font-bold text-[#33261A]">
              Judul / Prompt Cerita Bebas
            </label>
            <textarea
              rows={2}
              value={aiPromptInput}
              onChange={(e) => setAiPromptInput(e.target.value)}
              placeholder="Contoh: Kucing oranye menemukan naga kecil di sawah saat hujan (atau kosongkan agar AI mengarang sendiri)"
              className="w-full rounded-[14px] border border-[#6C4CF1]/25 bg-white p-3 text-[15px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
            />
          </div>

          <div className="space-y-2">
            <p className="text-[13.5px] font-bold text-[#33261A]">
              Pilih Jumlah Adegan (per adegan)
            </p>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {SCENE_COUNT_OPTIONS.map((opt) => {
                const active = aiPromptScenes === opt.count;
                return (
                  <button
                    key={opt.count}
                    type="button"
                    onClick={() => {
                      setAiPromptScenes(opt.count);
                      setForm((prev) => ({
                        ...prev,
                        desiredSceneCount: opt.count,
                        durationSec: opt.durationSec,
                      }));
                    }}
                    className={`flex min-h-[50px] flex-col items-center justify-center rounded-[12px] px-1 text-center transition tabular-nums ${
                      active
                        ? "bg-[#6C4CF1] text-white shadow-xs"
                        : "bg-white text-[#33261A] border border-[#33261A]/12 hover:bg-[#FFF1B8]"
                    }`}
                  >
                    <span className="text-[15px] font-extrabold leading-none">{opt.count}</span>
                    <span className={`mt-0.5 text-[10px] font-bold ${active ? "text-[#FFC93D]" : "text-[#6E5D4E]"}`}>
                      adegan
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[12px] font-semibold text-[#6C4CF1] tabular-nums">
              {(() => {
                const opt = SCENE_COUNT_OPTIONS.find((o) => o.count === aiPromptScenes) || SCENE_COUNT_OPTIONS[0];
                const estPlan = calculateStoryPlan(opt.durationSec, opt.count);
                return `Skema: ${opt.count} adegan × ${opt.sceneSec} dtk = ${estPlan.label} · ~${formatIndonesianNumber(estPlan.wordCount)} kata · ${opt.count} prompt WA skala ${form.targetAspect || getPlatformPreset(form.targetPlatform).aspect}`;
              })()}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[13.5px] font-bold text-[#33261A]">Gaya Gambar Prompt WA AI</p>
            <div className="flex flex-wrap gap-2">
              {(["Realistis", "3D Lucu", "Buku Cerita"] as ArtStyle[]).map((st) => {
                const active = aiPromptStyle === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setAiPromptStyle(st);
                      setForm((prev) => ({ ...prev, artStyle: st }));
                    }}
                    className={`min-h-[42px] flex-1 min-w-[90px] rounded-[12px] px-3 text-[13px] font-bold whitespace-nowrap transition ${
                      active
                        ? "bg-[#2FA8FF] text-white shadow-xs"
                        : "bg-white text-[#33261A] border border-[#33261A]/12 hover:bg-[#2FA8FF]/10"
                    }`}
                  >
                    {st === "Realistis" ? "Realistis (Foto)" : st}
                  </button>
                );
              })}
            </div>
          </div>

          {aiIdeaResult && (
            <div className="rounded-[14px] border border-[#6C4CF1]/25 bg-white p-3.5 space-y-1.5">
              <p className="text-[12px] font-extrabold text-[#6C4CF1]">Hasil Ide AI (sudah diisi ke formulir):</p>
              <p className="font-display text-[17px] font-bold leading-snug text-[#33261A]">
                {aiIdeaResult.title}
              </p>
              <p className="text-[13px] font-semibold text-[#5C4B3B]">
                Tokoh: {aiIdeaResult.mainCharacter}
              </p>
              {aiIdeaResult.synopsis && (
                <p className="text-[13px] text-[#33261A] leading-relaxed">{aiIdeaResult.synopsis}</p>
              )}
              {aiIdeaResult.moralMessage && (
                <p className="text-[12.5px] font-semibold text-emerald-800">
                  Pesan moral: {aiIdeaResult.moralMessage}
                </p>
              )}
            </div>
          )}

          {aiIdeaMsg && (
            <p className="text-[12.5px] font-semibold text-[#6C4CF1]">{aiIdeaMsg}</p>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={aiIdeaLoading}
              onClick={() => void handleGeneratePromptIdea()}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white shadow-xs hover:bg-[#5436D6] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>
                {aiIdeaLoading ? "Merangkai Ide..." : "Buat Ide Cerita Menarik (AI)"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleStartPromptWaStory}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-emerald-600 px-4 text-[14px] font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Buat Prompt WA ({aiPromptScenes} Adegan)</span>
            </button>
          </div>
        </section>

        {/* Langkah 1 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10 lg:col-span-2">
          <label className="mb-2 block font-display text-[18px] font-bold text-[#33261A]">
            1. Judul atau ide cerita
          </label>
          <textarea
            rows={2}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Contoh: Anak yang baik hati mengembalikan uang yang ditemukan di jalan"
            className="w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 p-3.5 text-[16px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
          />
          <p className="mt-1.5 text-[13px] text-[#6E5D4E]">
            Bebas menulis ide apa saja. AI otomatis menjaga cerita tetap aman untuk anak.
          </p>
        </div>

        {/* Langkah 2 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10 lg:col-span-2 space-y-3">
          <div>
            <label className="mb-2 block font-display text-[18px] font-bold text-[#33261A]">
              2. Karakter utama
            </label>
            <input
              type="text"
              value={form.mainCharacter}
              onChange={(e) => setForm({ ...form, mainCharacter: e.target.value })}
              placeholder="Contoh: Miko si kucing oranye, harimau, robot, anak bernama Budi"
              className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleUploadCharacterPhoto}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[52px] flex-1 min-w-[160px] items-center justify-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white whitespace-nowrap hover:bg-[#5436D6]"
            >
              <ImagePlus className="h-4 w-4 shrink-0" />
              <span>{uploadedPhoto ? "Ganti Gambar" : "Upload Foto Karakter"}</span>
            </button>
            <button
              type="button"
              onClick={handleUseDefaultMiko}
              className="flex min-h-[52px] flex-1 min-w-[160px] items-center justify-center gap-2 rounded-[14px] border border-[#6C4CF1]/25 bg-[#FFF8EC] px-4 text-[14px] font-bold text-[#6C4CF1] whitespace-nowrap hover:bg-[#FFF1B8]"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Pakai Miko Bawaan</span>
            </button>
          </div>

          {uploadedPhoto && (
            <div className="space-y-2.5 rounded-[16px] bg-[#FFF8EC] p-3 border border-[#33261A]/10">
              <div className="aspect-video w-full overflow-hidden rounded-[12px] bg-white">
                <img
                  src={uploadedPhoto.dataUrl}
                  alt="Pratinjau foto karakter yang diunggah"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[13px] font-bold text-[#33261A]">
                  {uploadedPhoto.name}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[40px] items-center gap-1 rounded-[10px] border border-[#6C4CF1]/25 bg-white px-3 text-[13px] font-bold text-[#6C4CF1] whitespace-nowrap"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Ganti Gambar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearUploadedPhoto()}
                    className="flex min-h-[40px] items-center gap-1 rounded-[10px] border border-red-200 bg-white px-3 text-[13px] font-bold text-red-700 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Gambar</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {photoNotice && (
            <p className="text-[13px] font-semibold text-[#6C4CF1]">{photoNotice}</p>
          )}
        </div>

        {/* Langkah 3 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
          <p className="mb-3 font-display text-[18px] font-bold text-[#33261A]">3. Umur anak</p>
          <div className="flex flex-wrap gap-2">
            {AGE_GROUPS.map((age) => {
              const active = form.ageGroup === age;
              return (
                <button
                  key={age}
                  type="button"
                  onClick={() => setForm({ ...form, ageGroup: age })}
                  className={`flex min-h-[52px] flex-1 min-w-[92px] items-center justify-center rounded-[14px] px-3 text-center text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#6C4CF1] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                  }`}
                >
                  {age}
                </button>
              );
            })}
          </div>
        </div>

        {/* Langkah 5 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
          <p className="mb-3 font-display text-[18px] font-bold text-[#33261A]">5. Gaya gambar</p>
          <div className="flex flex-wrap gap-2">
            {ART_STYLES.map((st) => {
              const active = form.artStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setForm({ ...form, artStyle: st.id })}
                  className={`flex min-h-[52px] flex-1 min-w-[92px] items-center justify-center rounded-[14px] px-3 text-center text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#2FA8FF] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#2FA8FF]/15"
                  }`}
                >
                  {st.id}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[13px] text-[#6E5D4E]">
            {ART_STYLES.find((s) => s.id === form.artStyle)?.desc}
          </p>

          <div className="mt-4 border-t border-[#33261A]/10 pt-3">
            <p className="mb-2 text-[14px] font-bold text-[#33261A]">Sumber gambar</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectImageSource("upload")}
                className={`flex min-h-[54px] items-center justify-center rounded-[14px] px-2 text-center text-[12px] font-bold leading-tight transition ${
                  imageSource === "upload"
                    ? "bg-[#FF8A3D] text-white shadow-xs"
                    : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                }`}
              >
                Upload Sendiri (Gratis)
              </button>
              <button
                type="button"
                onClick={() => handleSelectImageSource("story_svg")}
                className={`flex min-h-[54px] items-center justify-center rounded-[14px] px-2 text-center text-[12px] font-bold leading-tight transition ${
                  imageSource === "story_svg"
                    ? "bg-[#6C4CF1] text-white shadow-xs"
                    : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                }`}
              >
                Ilustrasi AI (Gratis)
              </button>
              <button
                type="button"
                onClick={() => handleSelectImageSource("ai")}
                className={`flex min-h-[54px] items-center justify-center rounded-[14px] px-2 text-center text-[12px] font-bold leading-tight transition ${
                  imageSource === "ai"
                    ? "bg-[#6C4CF1] text-white shadow-xs"
                    : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                }`}
              >
                Lukisan AI (Berbayar)
              </button>
              <button
                type="button"
                onClick={() => handleSelectImageSource("builtin")}
                className={`flex min-h-[54px] items-center justify-center rounded-[14px] px-2 text-center text-[12px] font-bold leading-tight transition ${
                  imageSource === "builtin"
                    ? "bg-[#6C4CF1] text-white shadow-xs"
                    : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                }`}
              >
                Contoh Miko
              </button>
            </div>
            <p className="mt-1.5 text-[12px] text-[#6E5D4E]">
              {imageSource === "upload"
                ? "Paling realistis & gratis! Aplikasi membuat naskah, suara narator & prompt siap salin per adegan. Buat gambar realistis di AI gratis (ChatGPT, Leonardo, Mage, dll.) lalu upload per adegan."
                : imageSource === "story_svg"
                ? "AI menggambar ilustrasi unik tiap adegan sesuai tokoh dan isi cerita (gratis, tanpa Billing)."
                : imageSource === "ai"
                ? "Membuat lukisan detail per adegan. Perlu kunci Gemini berbayar (Billing aktif) di server."
                : "Memakai ilustrasi contoh kucing Miko untuk uji coba cepat."}
            </p>
          </div>
        </div>

        {/* Langkah 4 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10 lg:col-span-2">
          <p className="mb-3 font-display text-[18px] font-bold text-[#33261A]">
            4. Durasi video / Jumlah adegan (6–30)
          </p>

          <p className="mb-2 text-[13px] font-bold text-[#6C4CF1]">
            Pilih per adegan (sama dengan Ruang Prompt AI):
          </p>
          <div className="mb-4 grid grid-cols-5 gap-1.5 sm:gap-2">
            {SCENE_COUNT_OPTIONS.map((opt) => {
              const active =
                form.desiredSceneCount === opt.count ||
                (!form.desiredSceneCount && plan.sceneCount === opt.count);
              return (
                <button
                  key={opt.count}
                  type="button"
                  onClick={() => {
                    setAiPromptScenes(opt.count);
                    setForm({
                      ...form,
                      desiredSceneCount: opt.count,
                      durationSec: opt.durationSec,
                    });
                  }}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-[12px] px-1 text-center transition tabular-nums ${
                    active
                      ? "bg-[#6C4CF1] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  <span className="text-[15px] font-extrabold leading-none">{opt.count}</span>
                  <span
                    className={`mt-0.5 text-[10px] font-bold ${
                      active ? "text-[#FFC93D]" : "text-[#6E5D4E]"
                    }`}
                  >
                    adegan
                  </span>
                </button>
              );
            })}
          </div>

          <p className="mb-2 text-[13px] font-bold text-[#6E5D4E]">
            Atau pilih berdasarkan durasi video:
          </p>
          <div className="flex flex-wrap gap-2">
            {DURATION_OPTIONS.map((d) => {
              const active = !form.desiredSceneCount && form.durationSec === d.seconds;
              return (
                <button
                  key={d.seconds}
                  type="button"
                  onClick={() => {
                    setForm({ ...form, durationSec: d.seconds, desiredSceneCount: undefined });
                    const est = calculateStoryPlan(d.seconds).sceneCount;
                    if (SCENE_COUNT_OPTIONS.some((o) => o.count === est)) {
                      setAiPromptScenes(est);
                    }
                  }}
                  className={`flex min-h-[50px] flex-1 min-w-[92px] items-center justify-center rounded-[14px] px-3 text-[14px] sm:text-[15px] font-bold whitespace-nowrap transition tabular-nums ${
                    active
                      ? "bg-[#2FA8FF] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-[14px] bg-[#FFF1B8]/70 px-4 py-3 text-[14px] font-bold text-[#33261A] tabular-nums">
            {getPlatformPreset(form.targetPlatform).shortLabel} ·{" "}
            {form.targetAspect || getPlatformPreset(form.targetPlatform).aspect} (
            {getResolutionLabel("720p", form.targetAspect || getPlatformPreset(form.targetPlatform).aspect)}) ·{" "}
            {plan.sceneCount} adegan ({plan.label}), sekitar {formatIndonesianNumber(plan.wordCount)} kata,{" "}
            {imageSource === "upload"
              ? `${plan.sceneCount} slot gambar upload sendiri`
              : imageSource === "builtin"
              ? "contoh Miko"
              : imageSource === "story_svg"
              ? `${plan.sceneCount} ilustrasi AI sesuai cerita (gratis)`
              : `${plan.aiImagesCount} lukisan dibuat AI`}
            , video sekitar {plan.estimatedSizeMb} MB
          </div>
          <p className="mt-1.5 text-[13px] text-[#6E5D4E]">
            {imageSource === "upload"
              ? `Hitungan otomatis: 1 adegan berdurasi ${plan.sceneDurationSec} detik · Kamu bebas upload gambar realistis/3D buatan sendiri per adegan memakai prompt siap salin.`
              : imageSource === "story_svg"
              ? `Hitungan otomatis: 1 adegan berdurasi ${plan.sceneDurationSec} detik · Setiap adegan digambar unik oleh AI sesuai tokoh & alur cerita.`
              : imageSource === "builtin"
              ? `Hitungan otomatis: 1 adegan berdurasi ${plan.sceneDurationSec} detik · Memakai gambar contoh kucing Miko.`
              : `Hitungan otomatis: 1 adegan berdurasi ${plan.sceneDurationSec} detik · Termasuk 1 gambar acuan karakter & 1 sampul.`}
          </p>
        </div>

        {/* Langkah 6 */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10 lg:col-span-2">
          <label className="mb-2 block font-display text-[18px] font-bold text-[#33261A]">
            6. Pesan moral <span className="font-sans text-[14px] font-normal text-[#6E5D4E]">(boleh kosong)</span>
          </label>
          <input
            type="text"
            value={form.moralMessage}
            onChange={(e) => setForm({ ...form, moralMessage: e.target.value })}
            placeholder="Contoh: Kejujuran membuat hati tenang dan disayang banyak orang."
            className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
          />
        </div>
        {/* Ringkasan Tujuan Master Folder & Watermark */}
        <div className="rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10 lg:col-span-2 space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-[14px] bg-[#FFF8EC] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Folder className="h-5 w-5 shrink-0 text-[#2FA8FF]" />
              <div className="min-w-0">
                <p className="text-[12px] font-bold text-[#6E5D4E]">Master Folder Tujuan</p>
                <p className="truncate text-[14px] font-bold text-[#33261A]">
                  {folderSettings.activeFolderPath}
                </p>
              </div>
            </div>
            {onChangeMasterFolder && (
              <button
                type="button"
                onClick={onChangeMasterFolder}
                className="min-h-[40px] shrink-0 rounded-[10px] border border-[#6C4CF1]/25 bg-white px-3 text-[13px] font-bold text-[#6C4CF1] whitespace-nowrap"
              >
                Ubah
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[14px] bg-[#FFF8EC] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Stamp className="h-5 w-5 shrink-0 text-[#6C4CF1]" />
              <div className="min-w-0">
                <p className="text-[12px] font-bold text-[#6E5D4E]">Watermark Video &amp; JPG</p>
                <p className="truncate text-[14px] font-bold text-[#33261A]">
                  {watermarkSettings?.enabled ? watermarkSettings.text : "Nonaktif"}
                </p>
              </div>
            </div>
            {onOpenWatermark && (
              <button
                type="button"
                onClick={onOpenWatermark}
                className="min-h-[40px] shrink-0 rounded-[10px] border border-[#6C4CF1]/25 bg-white px-3 text-[13px] font-bold text-[#6C4CF1] whitespace-nowrap"
              >
                Ubah
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Big sticky orange BUAT ANIMASI button right above the 6-tab bottom bar */}
      <div className="sticky bottom-[76px] z-20 mt-4">
        <button
          type="button"
          onClick={() => runPipeline(null)}
          className="flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-[18px] bg-[#FF8A3D] px-6 text-[17px] font-bold text-white shadow-lg shadow-[#FF8A3D]/30 transition hover:bg-[#EA7121] active:scale-[0.99]"
        >
          <Film className="h-6 w-6 shrink-0" />
          <span className="whitespace-nowrap">BUAT ANIMASI</span>
        </button>
      </div>
    </div>
  );
}
