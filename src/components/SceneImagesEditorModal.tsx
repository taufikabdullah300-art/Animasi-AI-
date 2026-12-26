import React, { useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  MessageCircle,
  Play,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { SceneItem, StoryItem } from "../types";
import { detectArtStyleFromPrompt, getPlatformPreset } from "../lib/constants";
import { saveStory } from "../lib/storage";
import { isNativeAndroid } from "../lib/nativeBridge";

type PromptLook = "realistis" | "2d" | "3d" | "kartun";

const PROMPT_LOOK_OPTIONS: Array<{ id: PromptLook; label: string; clause: string }> = [
  {
    id: "realistis",
    label: "Realistis (Foto)",
    clause:
      "photorealistic natural photography, real fur and lifelike anatomy, soft natural cinematic lighting, shallow depth of field, high detail, DSLR 50mm lens, NO cartoon, NO text, NO watermark",
  },
  {
    id: "2d",
    label: "Kartun 2D",
    clause:
      "clean 2D cartoon children's animation still, thick crisp outlines, bright cheerful colors, expressive faces, flat cel shading, NO 3D, NO photorealistic, NO text, NO watermark",
  },
  {
    id: "3d",
    label: "3D Lucu",
    clause:
      "high-end 3D animated movie still, soft fur texture, warm cinematic lighting, expressive lifelike eyes, natural proportions, NO 2D flat cartoon, NO text, NO watermark",
  },
  {
    id: "kartun",
    label: "Buku Cerita",
    clause:
      "warm illustrated children's storybook art, rich watercolor and soft ink details, cozy golden lighting, NO text, NO watermark",
  },
];

interface SceneImagesEditorModalProps {
  story: StoryItem;
  onClose: () => void;
  onStoryUpdated: (updated: StoryItem) => void;
  onPlay: (story: StoryItem) => void;
  onExport: (story: StoryItem) => void;
}

async function compressUploadedImage(file: File, maxDim = 1280, quality = 0.86): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 1280;
      const h = img.naturalHeight || 720;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(2, Math.round(w * scale));
      const targetH = Math.max(2, Math.round(h * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.fillStyle = "#FFF8EC";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("Format gambar tidak didukung. Coba JPG atau PNG."));
    img.src = rawUrl;
  });
}

function buildSceneCopyPrompt(story: StoryItem, scene: SceneItem, look: PromptLook): string {
  const lookClause =
    PROMPT_LOOK_OPTIONS.find((o) => o.id === look)?.clause || PROMPT_LOOK_OPTIONS[0].clause;
  const preset = getPlatformPreset(story.targetPlatform);
  const aspect = story.targetAspect || preset.aspect || "16:9";
  const framingClause =
    aspect === "9:16"
      ? `Vertical portrait ${aspect} format (${preset.label}), keep main subject centered with clean top and bottom safe margin for subtitle`
      : aspect === "1:1"
      ? `Square ${aspect} format (${preset.label}), centered balanced composition with clean bottom margin for subtitle`
      : `Horizontal widescreen ${aspect} landscape format (${preset.label}), cinematic framing with clean bottom space for subtitle`;
  const appearance = (story.characterAppearance || story.mainCharacter || "").trim();
  const action = (scene.imagePrompt || scene.narration || "").trim();
  return [
    `Framing: ${preset.aspect === aspect ? preset.promptFraming : framingClause}.`,
    `Consistent main character (keep EXACT same appearance, fur/skin color, face, and outfit in every scene): ${appearance}.`,
    `Scene ${scene.sceneNumber} of ${story.scenes.length} (${scene.role}): ${action}.`,
    `Visual style: ${lookClause}.`,
  ].join(" ");
}

export function SceneImagesEditorModal({
  story,
  onClose,
  onStoryUpdated,
  onPlay,
  onExport,
}: SceneImagesEditorModalProps) {
  const detectedTitleStyle = detectArtStyleFromPrompt(story.title);
  const resolvedStyle = detectedTitleStyle || story.artStyle;
  const initialLook: PromptLook =
    resolvedStyle === "3D Lucu"
      ? "3d"
      : resolvedStyle === "Kartun 2D"
      ? "2d"
      : resolvedStyle === "Buku Cerita"
      ? "kartun"
      : "realistis";
  const [activeStory, setActiveStory] = useState<StoryItem>(story);
  const [promptLook, setPromptLook] = useState<PromptLook>(initialLook);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busySceneId, setBusySceneId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const targetSceneIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filledCount = activeStory.scenes.filter((s) => Boolean(s.imageUrl)).length;
  const totalCount = activeStory.scenes.length;
  const pct = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;

  const persistStory = async (next: StoryItem, message?: string) => {
    setActiveStory(next);
    await saveStory(next);
    onStoryUpdated(next);
    if (message) setNotice(message);
  };

  const handleCopyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setNotice(`${label} berhasil disalin! Tempel ke Meta AI WhatsApp, ChatGPT, atau Gemini web.`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setNotice("Tekan tahan teks prompt untuk menyalin secara manual.");
    }
  };

  const handleCopyAndOpenWa = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Proceed to open WhatsApp with pre-filled text parameter anyway
    }
    setNotice(
      `${label} tersalin! Membuka WhatsApp — tempel ke chat Meta AI, simpan gambar ke galeri, lalu kembali untuk Upload.`
    );
    const encoded = encodeURIComponent(text);
    const waUrl = isNativeAndroid()
      ? `whatsapp://send?text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
    const link = document.createElement("a");
    link.href = waUrl;
    if (!isNativeAndroid()) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handlePickSceneImage = (sceneId: string) => {
    targetSceneIdRef.current = sceneId;
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const sceneId = targetSceneIdRef.current;
    if (!file || !sceneId) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Pilih file gambar (JPG, PNG, atau WebP).");
      return;
    }

    setBusySceneId(sceneId);
    setNotice("");
    try {
      const dataUrl = await compressUploadedImage(file);
      const nextScenes = activeStory.scenes.map((sc) =>
        sc.id === sceneId
          ? {
              ...sc,
              imageUrl: dataUrl,
              usedFallback: false,
            }
          : sc
      );
      const updatedScene = nextScenes.find((sc) => sc.id === sceneId);
      // Automatically update cover if this is Scene 1 or cover is still default/empty
      const shouldSetCover =
        updatedScene?.sceneNumber === 1 || !activeStory.coverUrl || activeStory.coverUrl.includes("app_icon");
      const nextStory: StoryItem = {
        ...activeStory,
        scenes: nextScenes,
        coverUrl: shouldSetCover ? dataUrl : activeStory.coverUrl,
      };
      await persistStory(
        nextStory,
        `Gambar Adegan ${updatedScene?.sceneNumber || ""} berhasil dipasang & tersimpan!`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Gagal memasang gambar.");
    } finally {
      setBusySceneId(null);
    }
  };

  const handleRemoveSceneImage = async (scene: SceneItem) => {
    const nextScenes = activeStory.scenes.map((sc) =>
      sc.id === scene.id ? { ...sc, imageUrl: undefined } : sc
    );
    await persistStory(
      { ...activeStory, scenes: nextScenes },
      `Gambar Adegan ${scene.sceneNumber} dihapus.`
    );
  };

  const handleSetAsCover = async (scene: SceneItem) => {
    if (!scene.imageUrl) return;
    await persistStory(
      { ...activeStory, coverUrl: scene.imageUrl },
      `Adegan ${scene.sceneNumber} dijadikan sampul cerita.`
    );
  };

  const activePreset = getPlatformPreset(activeStory.targetPlatform);
  const activeAspect = activeStory.targetAspect || activePreset.aspect || "16:9";
  const masterCharacterPrompt = [
    `Aspect ratio ${activeAspect} (${activePreset.orientationLabel} for ${activePreset.label}).`,
    `Consistent character reference sheet for: ${activeStory.characterAppearance || activeStory.mainCharacter}.`,
    `Style: ${PROMPT_LOOK_OPTIONS.find((o) => o.id === promptLook)?.clause || ""}.`,
  ].join(" ");

  const allPromptsText = [
    `=== JUDUL: ${activeStory.title} (${activeStory.scenes.length} Adegan · ${activePreset.label} ${activeAspect}) ===`,
    `ACUAN KARAKTER: ${masterCharacterPrompt}`,
    "",
    ...activeStory.scenes.map(
      (sc) =>
        `ADEGAN ${sc.sceneNumber} (${sc.role}):\n${buildSceneCopyPrompt(activeStory, sc, promptLook)}`
    ),
  ].join("\n\n");

  const previewFrameClass =
    activeAspect === "9:16"
      ? "aspect-[9/16] w-[190px] max-w-full"
      : activeAspect === "1:1"
      ? "aspect-square w-[250px] max-w-full"
      : "aspect-video w-full";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#FFF8EC] text-[#33261A]">
      {/* Hidden shared file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Sticky Header */}
      <header className="sticky top-0 z-20 border-b border-[#33261A]/10 bg-white/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-[20px] sm:text-[22px] font-bold text-[#33261A]">
              Upload Gambar per Adegan
            </h2>
            <p className="truncate text-[13px] font-semibold text-[#6E5D4E]">
              {activeStory.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor gambar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="mx-auto mt-2.5 max-w-4xl">
          <div className="mb-1 flex items-center justify-between text-[13px] font-bold tabular-nums">
            <span className="text-[#33261A]">
              Gambar Terisi: {filledCount}/{totalCount} adegan
            </span>
            <span className="text-[#6C4CF1]">{pct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FFF1B8]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#6C4CF1] to-[#2FA8FF] transition-all"
              style={{ width: `${Math.max(0, pct)}%` }}
            />
          </div>
        </div>
      </header>

      {/* Scrollable Scene List */}
      <main className="flex-1 overflow-y-auto px-4 pb-28 pt-4">
        <div className="mx-auto max-w-4xl space-y-4">
          {notice && (
            <div className="flex items-start gap-2 rounded-[14px] border border-emerald-200 bg-emerald-50 p-3 text-[13.5px] font-semibold text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
          )}

          {/* Prompt Style Selector + Master Character Prompt */}
          <section className="space-y-3 rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10">
            <div>
              <p className="text-[14px] font-bold text-[#33261A]">
                Gaya Teks Prompt (untuk disalin ke AI gratis luar)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PROMPT_LOOK_OPTIONS.map((opt) => {
                  const active = promptLook === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPromptLook(opt.id)}
                      className={`min-h-[44px] flex-1 min-w-[100px] rounded-[12px] px-3 text-[13px] font-bold whitespace-nowrap transition ${
                        active
                          ? "bg-[#6C4CF1] text-white"
                          : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#FFF1B8]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[14px] bg-[#FFF8EC] p-3 border border-[#33261A]/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-[#6C4CF1]">
                  Prompt Acuan Karakter Utama
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText("master", masterCharacterPrompt, "Prompt acuan karakter")
                    }
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] bg-white px-2.5 text-[12px] font-bold text-[#6C4CF1] border border-[#6C4CF1]/20 whitespace-nowrap"
                  >
                    {copiedId === "master" ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Acuan</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyAndOpenWa(
                        "master-wa",
                        masterCharacterPrompt,
                        "Prompt acuan karakter"
                      )
                    }
                    className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] bg-emerald-600 px-2.5 text-[12px] font-bold text-white whitespace-nowrap hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Salin ke WA AI</span>
                  </button>
                </div>
              </div>
              <p className="text-[12.5px] text-[#33261A] leading-relaxed break-words">
                {masterCharacterPrompt}
              </p>
              <p className="text-[12px] text-[#6E5D4E]">
                Tips: Tekan <strong>Buka WA</strong> lalu tempel ke chat <strong>Meta AI</strong> untuk membuat gambar acuan dulu. Simpan hasilnya ke galeri supaya tiap adegan tokohnya selalu sama!
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                void handleCopyText(
                  "all",
                  allPromptsText,
                  `Semua ${activeStory.scenes.length} prompt adegan`
                )
              }
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-[#6C4CF1]/25 bg-[#6C4CF1]/8 px-4 text-[13px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/15"
            >
              {copiedId === "all" ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Semua {activeStory.scenes.length} Prompt Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Salin Semua Prompt ({activeStory.scenes.length} Adegan)</span>
                </>
              )}
            </button>
          </section>

          {/* Scenes */}
          <div className="space-y-3">
            {activeStory.scenes.map((sc) => {
              const promptText = buildSceneCopyPrompt(activeStory, sc, promptLook);
              const isCover = Boolean(sc.imageUrl && activeStory.coverUrl === sc.imageUrl);
              const isBusy = busySceneId === sc.id;
              return (
                <article
                  key={sc.id}
                  className="rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6C4CF1] text-[13px] font-bold text-white tabular-nums">
                        {sc.sceneNumber}
                      </span>
                      <p className="truncate font-display text-[17px] font-bold text-[#33261A]">
                        Adegan {sc.sceneNumber} · {sc.role}
                      </p>
                    </div>
                    {isCover && (
                      <span className="shrink-0 rounded-full bg-[#FFF1B8] px-2.5 py-0.5 text-[11.5px] font-bold text-[#33261A]">
                        Sampul
                      </span>
                    )}
                  </div>

                  {/* Platform-Matched Image Slot (9:16 / 1:1 / 16:9) */}
                  <div className="flex justify-center rounded-[14px] bg-[#FFF8EC] p-2 border border-[#33261A]/10">
                    <div className={`relative overflow-hidden rounded-[10px] bg-white/80 ${previewFrameClass}`}>
                      {sc.imageUrl ? (
                        <img
                          src={sc.imageUrl}
                          alt={`Gambar Adegan ${sc.sceneNumber}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-[#6E5D4E]">
                          <ImagePlus className="h-8 w-8 text-[#6C4CF1]/60" />
                          <p className="text-[13.5px] font-bold text-[#33261A]">
                            Slot {activeAspect} · Adegan {sc.sceneNumber}
                          </p>
                          <p className="text-[12px]">
                            Salin prompt ke WA AI lalu upload gambar di sini.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Narration Context */}
                  <p className="text-[14px] text-[#33261A] leading-relaxed">
                    <span className="font-bold text-[#6E5D4E]">Narasi: </span>
                    {sc.narration}
                  </p>

                  {/* Copyable Scene Prompt */}
                  <div className="rounded-[12px] bg-[#FFF8EC] p-3 border border-[#33261A]/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12.5px] font-bold text-[#6E5D4E]">
                        Prompt WA AI · {activePreset.shortLabel} ({activeAspect})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              sc.id,
                              promptText,
                              `Prompt Adegan ${sc.sceneNumber}`
                            )
                          }
                          className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] bg-[#6C4CF1] px-2.5 text-[12px] font-bold text-white whitespace-nowrap"
                        >
                          {copiedId === sc.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyAndOpenWa(
                              `${sc.id}-wa`,
                              promptText,
                              `Prompt Adegan ${sc.sceneNumber}`
                            )
                          }
                          className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] bg-emerald-600 px-2.5 text-[12px] font-bold text-white whitespace-nowrap hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Salin ke WA AI</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[12.5px] text-[#5C4B3B] leading-snug break-words">
                      {promptText}
                    </p>
                  </div>

                  {/* Upload / Replace / Cover / Remove Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handlePickSceneImage(sc.id)}
                      className="flex min-h-[50px] flex-1 min-w-[140px] items-center justify-center gap-2 rounded-[14px] bg-[#FF8A3D] px-4 text-[14px] font-bold text-white whitespace-nowrap hover:bg-[#EA7121] disabled:opacity-60"
                    >
                      <ImagePlus className="h-4 w-4 shrink-0" />
                      <span>
                        {isBusy
                          ? "Memproses..."
                          : sc.imageUrl
                          ? "Ganti Gambar"
                          : "Upload Gambar"}
                      </span>
                    </button>

                    {sc.imageUrl && !isCover && (
                      <button
                        type="button"
                        onClick={() => void handleSetAsCover(sc)}
                        className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] border border-[#FFC93D] bg-[#FFF1B8]/60 px-3 text-[13.5px] font-bold text-[#33261A] whitespace-nowrap"
                      >
                        <Star className="h-4 w-4 shrink-0 text-[#C87A00]" />
                        <span>Jadikan Sampul</span>
                      </button>
                    )}

                    {sc.imageUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveSceneImage(sc)}
                        className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-[14px] border border-red-200 bg-white px-3 text-[13.5px] font-bold text-red-700 whitespace-nowrap hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4 shrink-0" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </main>

      {/* Sticky Bottom Actions */}
      <footer className="fixed bottom-0 left-0 right-0 z-20 border-t border-[#33261A]/10 bg-white/95 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-md">
        <div className="mx-auto grid max-w-4xl grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onPlay(activeStory)}
            className="flex min-h-[54px] items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-4 text-[15px] font-bold text-white whitespace-nowrap hover:bg-[#5436D6]"
          >
            <Play className="h-5 w-5 fill-current shrink-0" />
            <span>Putar</span>
          </button>
          <button
            type="button"
            onClick={() => onExport(activeStory)}
            className="flex min-h-[54px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-4 text-[15px] font-bold text-white whitespace-nowrap hover:bg-[#EA7121]"
          >
            <Download className="h-5 w-5 shrink-0" />
            <span>Simpan MP4</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
