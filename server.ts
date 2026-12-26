import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const app = express();
app.use(express.json({ limit: "25mb" }));

// Allow standalone Capacitor Android APK (https://localhost) and web clients to reach /api/*
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

interface SceneSlot {
  sceneNumber: number;
  role: string;
  targetWords: number;
  durationSec: number;
}

function getSceneRoleForCount(sceneNumber: number, total: number): string {
  const ranges: Record<number, Array<[number, number, string]>> = {
    6: [
      [1, 1, "Pembuka"],
      [2, 2, "Masalah"],
      [3, 4, "Usaha"],
      [5, 5, "Penyelesaian"],
      [6, 6, "Pesan Moral"],
    ],
    12: [
      [1, 2, "Pembuka"],
      [3, 4, "Masalah"],
      [5, 8, "Usaha"],
      [9, 11, "Penyelesaian"],
      [12, 12, "Pesan Moral"],
    ],
    18: [
      [1, 3, "Pembuka"],
      [4, 6, "Masalah"],
      [7, 12, "Usaha"],
      [13, 16, "Penyelesaian"],
      [17, 18, "Pesan Moral"],
    ],
    23: [
      [1, 3, "Pembuka"],
      [4, 8, "Masalah"],
      [9, 16, "Usaha"],
      [17, 21, "Penyelesaian"],
      [22, 23, "Pesan Moral"],
    ],
    24: [
      [1, 4, "Pembuka"],
      [5, 8, "Masalah"],
      [9, 16, "Usaha"],
      [17, 21, "Penyelesaian"],
      [22, 24, "Pesan Moral"],
    ],
    30: [
      [1, 5, "Pembuka"],
      [6, 10, "Masalah"],
      [11, 21, "Usaha"],
      [22, 27, "Penyelesaian"],
      [28, 30, "Pesan Moral"],
    ],
    38: [
      [1, 6, "Pembuka"],
      [7, 13, "Masalah"],
      [14, 27, "Usaha"],
      [28, 34, "Penyelesaian"],
      [35, 38, "Pesan Moral"],
    ],
    60: [
      [1, 9, "Pembuka"],
      [10, 21, "Masalah"],
      [22, 42, "Usaha"],
      [43, 54, "Penyelesaian"],
      [55, 60, "Pesan Moral"],
    ],
    120: [
      [1, 18, "Pembuka"],
      [19, 42, "Masalah"],
      [43, 84, "Usaha"],
      [85, 108, "Penyelesaian"],
      [109, 120, "Pesan Moral"],
    ],
  };

  const spec = ranges[total];
  if (spec) {
    for (const [start, end, role] of spec) {
      if (sceneNumber >= start && sceneNumber <= end) return role;
    }
  }
  const ratio = sceneNumber / total;
  if (ratio <= 0.16) return "Pembuka";
  if (ratio <= 0.35) return "Masalah";
  if (ratio <= 0.7) return "Usaha";
  if (ratio <= 0.9) return "Penyelesaian";
  return "Pesan Moral";
}

function getDurationPlan(durationSec: number, desiredSceneCount?: number) {
  const customScenes = Number(desiredSceneCount);
  if (Number.isFinite(customScenes) && customScenes >= 3 && customScenes <= 180) {
    const sceneCount = Math.round(customScenes);
    const sceneDurationSec =
      sceneCount <= 12 ? 5 : sceneCount <= 18 ? 6 : sceneCount <= 24 ? 7 : sceneCount <= 38 ? 8 : 10;
    const sec = sceneCount * sceneDurationSec;
    const totalWords = Math.round(sec * 2.2);
    const wordsPerScene = Math.max(8, Math.round(totalWords / sceneCount));
    return { durationSec: sec, sceneDurationSec, sceneCount, totalWords, wordsPerScene };
  }

  const sec = Number(durationSec) || 30;
  let sceneDurationSec = 5;
  if (sec <= 60) sceneDurationSec = 5;
  else if (sec <= 300) sceneDurationSec = 8;
  else sceneDurationSec = 10;

  const sceneCount = Math.ceil(sec / sceneDurationSec);
  const totalWords = Math.round(sec * 2.2);
  const wordsPerScene = Math.max(8, Math.round(totalWords / sceneCount));
  return { durationSec: sec, sceneDurationSec, sceneCount, totalWords, wordsPerScene };
}

function mapGeminiError(
  err: unknown,
  stageLabel = "AI"
): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("403")
  ) {
    return {
      status: 403,
      code: "API_KEY_INVALID",
      message: `Kunci AI belum aktif atau tidak valid pada ${stageLabel}. Periksa kunci API di panel Settings > Secrets lalu Republish.`,
    };
  }
  if (
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("429")
  ) {
    const isImage = stageLabel.toLowerCase().includes("gambar");
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message: isImage
        ? "Pembuatan gambar AI (gemini-3.1-flash-lite-image) membutuhkan kunci API berbayar (Billing aktif) di Settings > Secrets, lalu klik Republish."
        : `Kuota ${stageLabel} sedang penuh / batas gratis tercapai. Tunggu 1 menit lalu coba lagi, atau pilih kunci API berbayar di Settings > Secrets lalu Republish.`,
    };
  }
  return {
    status: 502,
    code: "UPSTREAM_ERROR",
    message: `Layanan ${stageLabel} mengalami kendala: ${raw.slice(0, 180)}`,
  };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post("/api/ai/prompt-idea", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "API_KEY_INVALID",
        message: "Kunci Gemini API belum diatur di server (Settings > Secrets).",
      });
      return;
    }

    const { promptIdea, ageGroup, sceneCount, targetPlatform, targetAspect, artStyle } = req.body ?? {};
    const cleanPrompt = String(promptIdea ?? "").trim().slice(0, 400);
    const cleanAge = String(ageGroup ?? "6-8 tahun").trim();
    const cleanStyle = String(artStyle ?? "Realistis").trim();
    const targetScenes = Math.max(6, Math.min(30, Number(sceneCount) || 6));
    const cleanPlatform = String(targetPlatform ?? "wa_status").trim();
    const cleanAspect = String(targetAspect ?? "9:16").trim();
    const platformLabelMap: Record<string, string> = {
      wa_status: "Status WhatsApp",
      tiktok: "TikTok",
      youtube_shorts: "YouTube Shorts",
      ig_reels: "Instagram Reels / Cerita IG",
      fb_reels: "Facebook Reels / Cerita FB",
      youtube_video: "YouTube Video",
      fb_video: "Video Facebook",
      feed_square: "Postingan Feed IG / FB",
    };
    const platformName = platformLabelMap[cleanPlatform] || "Video Anak";

    const styleNote =
      cleanStyle === "3D Lucu"
        ? "Gaya visual: Animasi 3D lembut seperti film modern."
        : cleanStyle === "Kartun 2D"
        ? "Gaya visual: Kartun 2D ceria dengan garis tegas dan warna cerah."
        : cleanStyle === "Buku Cerita"
        ? "Gaya visual: Ilustrasi Buku Cerita cat air hangat."
        : "Gaya visual: Realistis alami seperti foto asli.";

    const userInput = cleanPrompt
      ? [
          `Pengguna menulis ide/prompt bebas berikut:`,
          `"${cleanPrompt}"`,
          `Target upload: ${platformName} (skala ${cleanAspect}). ${styleNote}`,
          `Kembangkan menjadi 1 konsep cerita anak Indonesia yang SANGAT menarik, seru, lucu, menyentuh, dan aman untuk umur ${cleanAge}, cocok dibuat ${targetScenes} adegan untuk ${platformName}. Pastikan nuansa dan deskripsi karakter sesuai gaya visual tersebut.`,
        ].join("\n")
      : `Ciptakan 1 ide cerita dongeng anak Indonesia yang segar, unik, seru, dan penuh imajinasi untuk umur ${cleanAge}, cocok dibuat ${targetScenes} adegan untuk ${platformName} (skala ${cleanAspect}). ${styleNote} Jangan mengulang cerita klasik yang membosankan.`;

    const models = ["gemini-helium", "gemini-3.5-flash-lite"];
    let interaction;
    let lastErr: unknown = null;
    for (let i = 0; i < models.length; i++) {
      try {
        interaction = await ai.interactions.create({
          model: models[i],
          input: `${userInput}\nATURAN: Dilarang keras kekerasan sadis, darah, kata kasar, horor menakutkan, atau hal dewasa. Tulis dalam Bahasa Indonesia sederhana dan menarik.`,
          system_instruction:
            "Anda adalah kreator dongeng anak Indonesia yang jago membuat judul menarik dan ide cerita seru yang bikin anak betah menonton. Balas HANYA JSON valid sesuai skema.",
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                title: {
                  type: "string",
                  description: "Catchy, heartwarming Indonesian children story title (5-12 words).",
                },
                mainCharacter: {
                  type: "string",
                  description: "Main character name and vivid consistent physical traits in Indonesian (e.g. Miko si kucing kampung oranye berbulu halus dengan syal biru).",
                },
                synopsis: {
                  type: "string",
                  description: "Exciting 2-sentence story teaser/synopsis in Indonesian.",
                },
                moralMessage: {
                  type: "string",
                  description: "Warm 1-sentence moral message in Indonesian.",
                },
              },
              required: ["title", "mainCharacter", "synopsis", "moralMessage"],
            },
          },
        });
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        if (i < models.length - 1 && (msg.includes("429") || msg.includes("quota") || msg.includes("resource_exhausted"))) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        throw err;
      }
    }

    if (!interaction?.output_text) {
      throw lastErr || new Error("Respons ide cerita kosong.");
    }

    const parsed = JSON.parse(interaction.output_text.trim()) as {
      title: string;
      mainCharacter: string;
      synopsis: string;
      moralMessage: string;
    };

    res.json({
      title: String(parsed.title || "").trim(),
      mainCharacter: String(parsed.mainCharacter || "").trim(),
      synopsis: String(parsed.synopsis || "").trim(),
      moralMessage: String(parsed.moralMessage || "").trim(),
    });
  } catch (err) {
    const mapped = mapGeminiError(err, "ide prompt AI");
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

app.post("/api/ai/story", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "API_KEY_INVALID",
        message: "Kunci Gemini API belum diatur di server (Settings > Secrets).",
      });
      return;
    }

    const {
      title,
      mainCharacter,
      ageGroup,
      durationSec,
      desiredSceneCount,
      artStyle,
      moralMessage,
      targetPlatform,
      targetAspect,
    } = req.body ?? {};
    const cleanTitle = String(title ?? "").trim().slice(0, 400);
    const cleanChar = String(mainCharacter ?? "").trim().slice(0, 140) || "tokoh utama sesuai cerita";
    const cleanAge = String(ageGroup ?? "6-8 tahun").trim();
    const cleanStyle = String(artStyle ?? "Kartun 2D").trim();
    const cleanMoral = String(moralMessage ?? "").trim().slice(0, 200);
    const cleanPlatform = String(targetPlatform ?? "").trim();
    const isVerticalPlatform =
      cleanPlatform === "wa_status" ||
      cleanPlatform === "tiktok" ||
      cleanPlatform === "youtube_shorts" ||
      cleanPlatform === "ig_reels" ||
      cleanPlatform === "fb_reels";
    const cleanAspect = String(
      targetAspect ?? (isVerticalPlatform ? "9:16" : cleanPlatform === "feed_square" ? "1:1" : "16:9")
    ).trim();

    if (!cleanTitle) {
      res.status(400).json({ message: "Judul atau prompt cerita wajib diisi." });
      return;
    }

    const plan = getDurationPlan(Number(durationSec), Number(desiredSceneCount));
    const exactSceneSec = Number((plan.durationSec / plan.sceneCount).toFixed(2));
    let remainingSec = plan.durationSec;
    const slots: SceneSlot[] = Array.from({ length: plan.sceneCount }, (_, idx) => {
      const isLastSlot = idx === plan.sceneCount - 1;
      const slotDur = isLastSlot ? Number(Math.max(1, remainingSec).toFixed(2)) : exactSceneSec;
      remainingSec = Math.max(0, remainingSec - slotDur);
      return {
        sceneNumber: idx + 1,
        role: getSceneRoleForCount(idx + 1, plan.sceneCount),
        targetWords: Math.max(7, Math.round(slotDur * 2.15)),
        durationSec: slotDur,
      };
    });

    const platformGuideMap: Record<string, string> = {
      wa_status: `Target platform: Status WhatsApp (vertikal ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
      tiktok: `Target platform: TikTok (vertikal ${cleanAspect}, pembuka langsung menarik, TEPAT ${plan.durationSec} detik total).`,
      youtube_shorts: `Target platform: YouTube Shorts (vertikal ${cleanAspect}, alur cepat dan seru, TEPAT ${plan.durationSec} detik total).`,
      ig_reels: `Target platform: Instagram Reels / Cerita IG (vertikal ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
      fb_reels: `Target platform: Facebook Reels / Cerita FB (vertikal ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
      fb_video: `Target platform: Video Facebook (layar lebar ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
      feed_square: `Target platform: Postingan Feed IG/FB (kotak ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
      youtube_video: `Target platform: Video YouTube (layar lebar ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`,
    };
    const platformGuide =
      platformGuideMap[cleanPlatform] ||
      `Target platform: Video YouTube (layar lebar ${cleanAspect}, TEPAT ${plan.durationSec} detik total).`;

    const batchSize = plan.sceneCount <= 23 ? plan.sceneCount : 20;
    const allScenes: Array<{
      sceneNumber: number;
      role: string;
      narration: string;
      dialogue: string;
      speaker: string;
      imagePrompt: string;
      musicMood: string;
      effectType: "awan" | "bintang" | "daun" | "hujan" | "hati" | "none";
      durationSec: number;
    }> = [];

    let finalMoral = cleanMoral;
    let characterAppearance = "";
    let youtubeDescription = "";

    const styleDesc =
      cleanStyle === "Realistis"
        ? "photorealistic cinematic natural photography, real fur/skin texture and lifelike natural anatomy, warm soft sunlight, DSLR 50mm lens, shallow depth of field, NO cartoon"
        : cleanStyle === "Buku Cerita"
        ? "warm classic illustrated watercolor & ink children's picture book style, soft textures, expressive storybook characters"
        : cleanStyle === "3D Lucu"
        ? "cute clean stylized 3D animated movie frame look, soft cinematic lighting, big expressive friendly eyes, rounded shapes"
        : "clean 2D cartoon children's storybook style, thick crisp dark outlines, bright cheerful colors, flat cel shading";

    for (let start = 0; start < slots.length; start += batchSize) {
      const batch = slots.slice(start, start + batchSize);
      const isFirst = start === 0;
      const isLast = start + batchSize >= slots.length;
      const prevSummary = allScenes.length
        ? `Ringkasan adegan terakhir sebelumnya: Adegan ${allScenes[allScenes.length - 1].sceneNumber} (${allScenes[allScenes.length - 1].role}): ${allScenes[allScenes.length - 1].narration}`
        : "";

      const promptText = [
        `Buat naskah cerita anak berbahasa Indonesia sederhana, hangat, dan imajinatif.`,
        `Judul cerita: "${cleanTitle}"`,
        `Karakter utama: "${cleanChar}"`,
        `Kelompok umur anak: ${cleanAge}`,
        `Gaya gambar: ${cleanStyle} (${styleDesc})`,
        `Total durasi video: ${plan.durationSec} detik (${plan.sceneCount} adegan, target total ~${plan.totalWords} kata narasi).`,
        platformGuide,
        `ATURAN SINKRONISASI NARASI: Panjang narasi Bahasa Indonesia harus selesai dibacakan secara santai tepat sesuai durasi setiap adegan (maksimal 2.2 kata per detik) agar TIDAK terpotong saat slide gambar berganti. Kalimat dialog maksimal 8 kata pendek.`,
        cleanMoral
          ? `Pesan moral yang harus disampaikan di akhir: "${cleanMoral}"`
          : `Buat satu pesan moral positif yang sesuai untuk anak-anak di akhir cerita.`,
        prevSummary,
        `Kerjakan HANYA adegan berikut ini (jumlah ${batch.length} adegan):`,
        batch.map((s) => `- Adegan ${s.sceneNumber} | Fungsi: ${s.role} | Durasi: ${s.durationSec} detik | Target narasi: ~${s.targetWords} kata (maks ${s.targetWords + 2} kata)`).join("\n"),
        `ATURAN WAJIB KEAMANAN ANAK: Dilarang keras kekerasan sadis, darah, kata kasar, horor menakutkan, bullying kejam, atau hal dewasa.`,
        `ATURAN GAMBAR: Untuk setiap adegan, tulis "imagePrompt" dalam Bahasa Inggris yang detail untuk komposisi ${cleanAspect}: karakter utama besar di tengah area aman, konsisten dengan ciri fisik karakter utama, latar Indonesia/hangat sesuai cerita, TANPA teks acak, TANPA watermark, TANPA gelembung dialog.`,
        isFirst
          ? `Tulis juga "characterAppearance" (Bahasa Inggris, deskripsi visual konsisten 1 kalimat: bentuk, warna rambut/bulu, pakaian, aksesoris khas karakter utama) dan "youtubeDescription" (Bahasa Indonesia ramah orang tua).`
          : "",
        isLast ? `Tulis juga "moralMessage" final dalam Bahasa Indonesia 1 kalimat hangat.` : "",
      ]
        .filter(Boolean)
        .join("\n");

      let interaction;
      const storyModels = ["gemini-helium", "gemini-3.5-flash-lite"];
      let lastStoryErr: unknown = null;
      for (let mIdx = 0; mIdx < storyModels.length; mIdx++) {
        try {
          interaction = await ai.interactions.create({
            model: storyModels[mIdx],
            input: promptText,
            system_instruction:
              "Anda adalah penulis buku cerita anak profesional Indonesia. Tulis kalimat pendek, jelas, hangat, ramah dibacakan suara narator pelan untuk anak-anak. Patuhi struktur JSON persis seperti skema.",
            store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              characterAppearance: {
                type: "string",
                description: "Consistent visual appearance of the main character in English for image prompts.",
              },
              moralMessage: {
                type: "string",
                description: "Warm 1-sentence moral message in Indonesian.",
              },
              youtubeDescription: {
                type: "string",
                description: "Friendly video description in Indonesian for YouTube/sharing.",
              },
              scenes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    sceneNumber: { type: "integer" },
                    role: { type: "string" },
                    narration: { type: "string" },
                    dialogue: { type: "string" },
                    speaker: { type: "string" },
                    imagePrompt: { type: "string" },
                    musicMood: { type: "string" },
                    effectType: {
                      type: "string",
                      enum: ["awan", "bintang", "daun", "hujan", "hati", "none"],
                    },
                  },
                  required: [
                    "sceneNumber",
                    "role",
                    "narration",
                    "dialogue",
                    "speaker",
                    "imagePrompt",
                    "musicMood",
                    "effectType",
                  ],
                },
              },
            },
            required: ["scenes"],
          },
        },
      });
          break;
        } catch (err) {
          lastStoryErr = err;
          const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
          if (mIdx < storyModels.length - 1 && (msg.includes("429") || msg.includes("quota") || msg.includes("resource_exhausted"))) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          throw err;
        }
      }
      if (!interaction) throw lastStoryErr || new Error("Respons cerita AI gagal.");

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error("Respons cerita AI kosong.");
      }

      const parsed = JSON.parse(rawJson) as {
        characterAppearance?: string;
        moralMessage?: string;
        youtubeDescription?: string;
        scenes: Array<{
          sceneNumber: number;
          role: string;
          narration: string;
          dialogue: string;
          speaker: string;
          imagePrompt: string;
          musicMood: string;
          effectType: "awan" | "bintang" | "daun" | "hujan" | "hati" | "none";
        }>;
      };

      if (isFirst) {
        characterAppearance = parsed.characterAppearance || cleanChar;
        youtubeDescription =
          parsed.youtubeDescription ||
          `Dongeng anak seru berjudul "${cleanTitle}" bersama ${cleanChar}. Cocok ditonton sebelum tidur!`;
      }
      if (isLast && parsed.moralMessage) {
        finalMoral = parsed.moralMessage;
      }

      batch.forEach((slot, i) => {
        const s = parsed.scenes[i] ?? parsed.scenes[parsed.scenes.length - 1];
        allScenes.push({
          sceneNumber: slot.sceneNumber,
          role: slot.role,
          narration: s?.narration || "",
          dialogue: s?.dialogue || "",
          speaker: s?.speaker || cleanChar,
          imagePrompt: s?.imagePrompt || `${styleDesc}, ${cleanChar}, friendly children storybook scene`,
          musicMood: s?.musicMood || "ceria lembut",
          effectType: s?.effectType || "bintang",
          durationSec: slot.durationSec,
        });
      });
    }

    const wordCount = allScenes.reduce(
      (sum, sc) => sum + sc.narration.split(/\s+/).filter(Boolean).length,
      0
    );

    res.json({
      title: cleanTitle,
      mainCharacter: cleanChar,
      characterAppearance: characterAppearance || cleanChar,
      ageGroup: cleanAge,
      durationSec: plan.durationSec,
      sceneDurationSec: plan.sceneDurationSec,
      artStyle: cleanStyle,
      moralMessage: finalMoral || "Kebaikan hati selalu membawa kebahagiaan untuk semua orang.",
      youtubeDescription,
      wordCount,
      scenes: allScenes,
    });
  } catch (err) {
    const mapped = mapGeminiError(err, "penulisan cerita");
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

app.post("/api/ai/image", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "API_KEY_INVALID",
        message: "Kunci Gemini API belum diatur di server (Settings > Secrets).",
      });
      return;
    }

    const { prompt, aspectRatio, referenceImageBase64, referenceMimeType, isCharacterSheet, artStyle } =
      req.body ?? {};
    const cleanPrompt = String(prompt ?? "").trim();
    if (!cleanPrompt) {
      res.status(400).json({ message: "Deskripsi gambar kosong." });
      return;
    }

    const ratio = ["16:9", "9:16", "1:1", "4:3", "3:4"].includes(aspectRatio) ? aspectRatio : "16:9";
    const styleClause =
      artStyle === "Buku Cerita"
        ? "warm watercolor and ink children's picture book illustration"
        : artStyle === "3D Lucu"
        ? "cute stylized 3D animated children's film illustration, rounded friendly forms"
        : "clean 2D cartoon children's storybook illustration, bold dark outlines, vibrant cheerful colors";

    const fullPrompt = isCharacterSheet
      ? `${styleClause}. Single character reference turnaround portrait centered on a soft plain cream background. Large clear view of the main character: ${cleanPrompt}. Strictly child-safe, friendly expression, zero text, no labels, no watermark.`
      : `${styleClause}. Keep the exact same character face, colors, clothing, scarf, and art style as the reference image. Make the main character large and easy for young children to see. Scene description: ${cleanPrompt}. Strictly child-safe, high detail, sharp clean lines, zero text, no speech bubbles, no watermark.`;

    const inputPayload =
      referenceImageBase64 && referenceMimeType && !isCharacterSheet
        ? [
            {
              type: "image" as const,
              data: String(referenceImageBase64),
              mime_type: String(referenceMimeType),
            },
            {
              type: "text" as const,
              text: fullPrompt,
            },
          ]
        : fullPrompt;

    const interaction = await ai.interactions.create({
      model: "gemini-3.1-flash-lite-image",
      input: inputPayload,
      response_format: {
        type: "image",
        aspect_ratio: ratio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      throw new Error("AI tidak mengembalikan gambar.");
    }

    const mimeType = img.mime_type || "image/png";
    res.json({
      mimeType,
      base64: img.data,
      dataUrl: `data:${mimeType};base64,${img.data}`,
    });
  } catch (err) {
    const mapped = mapGeminiError(err, "pembuatan gambar");
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

function countSvgPrimitives(svg: string): number {
  const matches = svg.match(/<(path|circle|ellipse|rect|polygon|polyline)\b/gi);
  return matches ? matches.length : 0;
}

function sanitizeSvgMarkup(rawText: string, viewW: number, viewH: number): string {
  const cleaned = rawText
    .replace(/```svg/gi, "")
    .replace(/```xml/gi, "")
    .replace(/```/g, "")
    .trim();
  const match = cleaned.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) {
    throw new Error("Respons ilustrasi SVG tidak valid atau terpotong.");
  }
  let svg = match[0];

  // Strictly remove any executable, embedded, text, or external content
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, "");
  svg = svg.replace(/<style[\s\S]*?<\/style>/gi, "");
  svg = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
  svg = svg.replace(/<iframe[\s\S]*?<\/iframe>/gi, "");
  svg = svg.replace(/<text[\s\S]*?<\/text>/gi, "");
  svg = svg.replace(/<text\b[^>]*\/>/gi, "");
  svg = svg.replace(/<image\b[^>]*\/?>/gi, "");
  svg = svg.replace(/<image[\s\S]*?<\/image>/gi, "");
  svg = svg.replace(/<use\b[^>]*(?:xlink:)?href=["']https?:[^"']*["'][^>]*\/?>/gi, "");
  svg = svg.replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "");
  svg = svg.replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "");
  svg = svg.replace(/\s(?:xlink:)?href\s*=\s*["']https?:[^"']*["']/gi, "");
  svg = svg.replace(/javascript:/gi, "");
  svg = svg.replace(/https?:\/\/(?!www\.w3\.org\/2000\/svg)[^"'\s)]+/gi, "");

  // Repair bare '&' characters that break Android WebView XML/SVG Image loading
  svg = svg.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;");
  // Remove HTML comments that may contain stray '--'
  svg = svg.replace(/<!--[\s\S]*?-->/g, "");

  // Reject nearly-empty landscapes/backgrounds so the server retries automatically
  const primitiveCount = countSvgPrimitives(svg);
  if (primitiveCount < 18) {
    throw new Error(`Ilustrasi SVG terlalu sederhana (${primitiveCount} bentuk), mencoba ulang.`);
  }

  // Ensure proper xmlns, viewBox, and rounded cartoon strokes on root <svg>
  svg = svg.replace(/<svg\b([^>]*)>/i, (_whole, attrs: string) => {
    let nextAttrs = attrs;
    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/\bviewBox\s*=/i.test(nextAttrs)) {
      nextAttrs += ` viewBox="0 0 ${viewW} ${viewH}"`;
    }
    nextAttrs = nextAttrs.replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "");
    nextAttrs = nextAttrs.replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
    nextAttrs = nextAttrs.replace(/\bpreserveAspectRatio\s*=\s*["'][^"']*["']/gi, "");
    return `<svg${nextAttrs} width="${viewW}" height="${viewH}" preserveAspectRatio="xMidYMid slice">`;
  });

  return svg;
}

app.post("/api/ai/scene-svg", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "API_KEY_INVALID",
        message: "Kunci Gemini API belum diatur di server (Settings > Secrets).",
      });
      return;
    }

    const {
      title,
      mainCharacter,
      characterAppearance,
      scenePrompt,
      narration,
      role,
      sceneNumber,
      totalScenes,
      artStyle,
      aspectRatio,
      effectType,
    } = req.body ?? {};

    const ratio = ["16:9", "9:16", "1:1"].includes(aspectRatio) ? aspectRatio : "16:9";
    const viewW = ratio === "9:16" ? 720 : ratio === "1:1" ? 960 : 1280;
    const viewH = ratio === "9:16" ? 1280 : ratio === "1:1" ? 960 : 720;

    const styleNotes =
      artStyle === "Buku Cerita"
        ? "warm classic illustrated children's picture book look, soft layered linearGradient & radialGradient shading, gentle warm brown outlines (#4A3324, stroke-width 2.5-3.5, stroke-linecap round, stroke-linejoin round), cozy golden lighting"
        : artStyle === "3D Lucu"
        ? "cute polished stylized 3D animated children's movie look using smooth radialGradient spheres, glossy white specular highlights, soft colored shadows, rounded chubby friendly proportions, minimal soft outlines"
        : "charming modern 2D children's cartoon look (like PBS Kids / Disney Junior / Studio Ghibli storybook flat vector), smooth rounded outlines (#2F2118, stroke-width 3-4, stroke-linecap round, stroke-linejoin round), bright cheerful cel shading";

    const feetY = Math.round(viewH * (ratio === "9:16" ? 0.74 : ratio === "1:1" ? 0.76 : 0.78));
    const centerX = Math.round(viewW * 0.5);
    const heroScale = ratio === "9:16" ? "1.18" : ratio === "1:1" ? "1.12" : "1.02";

    const promptText = [
      `You are illustrating a beloved, adorable children's cartoon storybook frame as clean standalone SVG.`,
      `Output ONLY raw valid <svg viewBox="0 0 ${viewW} ${viewH}" xmlns="http://www.w3.org/2000/svg">...</svg> XML. Zero markdown fences, zero explanations.`,
      `Story title: "${String(title ?? "").trim().slice(0, 140)}"`,
      `Main character name & type: "${String(mainCharacter ?? "").trim().slice(0, 120)}"`,
      `EXACT consistent character design (reuse colors, clothes, hair/fur, accessories in EVERY scene): "${String(characterAppearance ?? mainCharacter ?? "").trim().slice(0, 320)}"`,
      `Scene ${Number(sceneNumber) || 1} of ${Number(totalScenes) || 6} (${String(role ?? "").trim()})`,
      `Scene action to depict clearly: "${String(scenePrompt ?? "").trim().slice(0, 460)}"`,
      `Indonesian narration context: "${String(narration ?? "").trim().slice(0, 320)}"`,
      `Mood hint: "${String(effectType ?? "none")}"`,
      `Visual art style: ${styleNotes}`,
      ``,
      `CONNECTED CHARACTER RIG BLUEPRINT (MANDATORY — ZERO FLOATING PARTS!):`,
      `1. Wrap the ENTIRE main character inside ONE single group: <g id="hero" transform="translate(${centerX}, ${feetY}) scale(${heroScale})"> ... </g> so every body part uses LOCAL coordinates where (0, 0) is the floor between the feet.`,
      `2. Inside <g id="hero">, build back-to-front using these EXACT OVERLAPPING LOCAL JOINTS (adapt silhouette for human/cat/tiger/robot/bird, ALWAYS keeping joints overlapped by 15-25px!):`,
      `   - Ground shadow: <ellipse cx="0" cy="0" rx="74" ry="16" fill="rgba(0,0,0,0.22)"/>`,
      `   - Tail (only if animal): smooth thick curved <path> starting INSIDE the hip at (-35, -95) or (35, -95) and curving gracefully outward.`,
      `   - Legs & feet/paws: left leg & right leg start INSIDE the lower torso at y=-115 and touch y=-4 (thick rounded limbs/trousers/shoes/paws, NEVER thin stick lines, NEVER floating).`,
      `   - Torso & outfit: smooth rounded bean/pear torso spanning x=-62..62, y=-215..-75 with outfit (vest/shirt/dress/scarf/robot panel) drawn cleanly clipped inside that silhouette.`,
      `   - Neck/collar/scarf connector (MANDATORY): rounded shape spanning x=-28..28, y=-240..-190 so it bridges and overlaps BOTH the torso top (y=-215) AND the head bottom (y=-222) with ZERO gap.`,
      `   - Back & front arms: thick rounded curved arms whose shoulder roots start INSIDE the torso shoulders at (-50, -188) and (50, -188) and reach smoothly toward the prop (lamp, solar panel, tool, book, wave). Add rounded hands/paws on the ends of the arms.`,
      `   - Head: smooth rounded face centered at (0, -305), rx=86, ry=80 (so bottom chin is at y=-225, DIRECTLY resting on/overlapping the neck/collar and shoulders!).`,
      `   - Facial features (centered inside head around y=-305): cute large expressive eyes at (-30, -306) and (30, -306) with dark iris + large white sparkle dot + tiny highlight, soft pink blush cheeks at (-50, -284) and (50, -284), small nose at (0, -290), happy/curious curved smile mouth at y=-274. Add ears/hair/hijab/hat/glasses/whiskers firmly overlapping the head edge.`,
      `3. NEVER leave an empty gap between head and torso! NEVER float detached arms, paws, legs, or tails in mid-air! Check every limb root coordinate overlaps the torso by at least 15px.`,
      `4. Scene props & furniture layering: draw walls/sky/window/bookshelf/trees/sun/moon/hills FIRST (behind <g id="hero">). If a desk/table is in front of the character, draw the desk cleanly across the lower legs/waist (or beside the character) so the character's torso, arms, neck, and face remain fully intact and natural.`,
      `5. Draw a FULL rich layered scene background: <defs> sky/wall <linearGradient>, glowing sun/moon/lamp <radialGradient>, clouds/stars/window/curtains, distant hills/furniture/shelves, textured midground grass/floorboards, and warm foreground framing details.`,
      `6. Keep hero comfortably inside x: ${Math.round(viewW * 0.14)}..${Math.round(viewW * 0.86)}, y: ${Math.round(viewH * 0.20)}..${Math.round(viewH * 0.80)} so top dialogue bubbles and bottom subtitles NEVER cover the face.`,
      `7. STRICTLY NO <text>, NO speech bubbles, NO watermarks, NO <script>, NO <style>, NO <image>, NO <foreignObject>, NO external URLs, NO bare '&' characters.`,
      `8. Draw 50 to 105 clean, well-layered SVG shapes with smooth cubic Bezier curves and stroke-linecap="round" stroke-linejoin="round".`,
    ].join("\n");

    const attempts: Array<{
      model: string;
      thinkingLevel?: "medium" | "low" | "minimal";
      waitMs: number;
      timeoutMs: number;
    }> = [
      { model: "gemini-helium", thinkingLevel: "low", waitMs: 0, timeoutMs: 24000 },
      { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal", waitMs: 400, timeoutMs: 18000 },
    ];

    const callWithTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    const routeStartedAt = Date.now();
    const totalBudgetMs = 42000;
    let validSvg: string | null = null;
    let lastErr: unknown = null;
    for (let i = 0; i < attempts.length; i++) {
      const cfg = attempts[i];
      const remainingMs = totalBudgetMs - (Date.now() - routeStartedAt);
      if (remainingMs < 4000) break;
      if (cfg.waitMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(cfg.waitMs, remainingMs - 3000)));
      }
      const attemptTimeout = Math.max(4000, Math.min(cfg.timeoutMs, totalBudgetMs - (Date.now() - routeStartedAt)));
      try {
        const interaction = await callWithTimeout(
          ai.interactions.create({
            model: cfg.model,
            input: promptText,
            system_instruction:
              "You are a senior 2D children's book & animation vector illustrator. Always return ONLY complete, valid, adorable <svg>...</svg> artwork featuring a large, smooth, appealing cartoon character clearly performing the scene action in a rich layered background. Zero text labels, zero stick figures, zero external links.",
            generation_config: cfg.thinkingLevel ? { thinking_level: cfg.thinkingLevel } : undefined,
            store: false,
          }),
          attemptTimeout,
          cfg.model
        );
        if (!interaction?.output_text) {
          throw new Error("AI tidak mengembalikan ilustrasi SVG.");
        }
        validSvg = sanitizeSvgMarkup(interaction.output_text, viewW, viewH);
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        if (msg.includes("api key") || msg.includes("api_key_invalid") || msg.includes("403")) {
          throw err;
        }
      }
    }

    if (!validSvg) {
      throw lastErr || new Error("AI tidak mengembalikan ilustrasi SVG.");
    }

    res.json({
      svg: validSvg,
      width: viewW,
      height: viewH,
      shapeCount: countSvgPrimitives(validSvg),
    });
  } catch (err) {
    const mapped = mapGeminiError(err, "ilustrasi cerita");
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

app.post("/api/ai/tts", async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "API_KEY_INVALID",
        message: "Kunci Gemini API belum diatur di server (Settings > Secrets).",
      });
      return;
    }

    const { text } = req.body ?? {};
    const cleanText = String(text ?? "").trim().slice(0, 1200);
    if (!cleanText) {
      res.status(400).json({ message: "Teks narasi kosong." });
      return;
    }

    let interaction;
    let lastTtsErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        interaction = await audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text: cleanText,
              annotations: [
                {
                  type: "speech_metadata",
                  style: "Warm, gentle, clear Indonesian children's storybook narrator, slow friendly pace",
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: "id-ID",
                voice: "Kore",
              },
            ],
          },
          store: false,
        });
        break;
      } catch (err) {
        lastTtsErr = err;
        const raw = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        const transient =
          raw.includes("429") ||
          raw.includes("quota") ||
          raw.includes("resource_exhausted") ||
          raw.includes("503") ||
          raw.includes("500");
        if (attempt < 2 && transient) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }

    const audio = interaction?.output_audio;
    if (!audio?.data) {
      throw lastTtsErr || new Error("AI tidak mengembalikan audio narator.");
    }

    let wavBuffer = Buffer.from(audio.data, "base64");
    const isRiffWav =
      wavBuffer.length >= 12 &&
      wavBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      wavBuffer.subarray(8, 12).toString("ascii") === "WAVE";

    if (!isRiffWav) {
      // Defensive fallback: wrap headerless 24kHz mono 16-bit PCM into a valid WAV container
      const sampleRate = 24000;
      const numChannels = 1;
      const bitsPerSample = 16;
      const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
      const blockAlign = (numChannels * bitsPerSample) / 8;
      const dataSize = wavBuffer.length;
      const header = Buffer.alloc(44);
      header.write("RIFF", 0);
      header.writeUInt32LE(36 + dataSize, 4);
      header.write("WAVE", 8);
      header.write("fmt ", 12);
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20);
      header.writeUInt16LE(numChannels, 22);
      header.writeUInt32LE(sampleRate, 24);
      header.writeUInt32LE(byteRate, 28);
      header.writeUInt16LE(blockAlign, 32);
      header.writeUInt16LE(bitsPerSample, 34);
      header.write("data", 36);
      header.writeUInt32LE(dataSize, 40);
      wavBuffer = Buffer.concat([header, wavBuffer]);
    }

    const wavBase64 = wavBuffer.toString("base64");
    res.json({
      mimeType: "audio/wav",
      base64: wavBase64,
      dataUrl: `data:audio/wav;base64,${wavBase64}`,
    });
  } catch (err) {
    const mapped = mapGeminiError(err, "suara narator");
    res.status(mapped.status).json({ code: mapped.code, message: mapped.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Dongeng Animasi AI berjalan di http://${HOST}:${PORT}`);
  });
}

startServer();
