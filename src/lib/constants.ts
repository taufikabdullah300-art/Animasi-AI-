import { ExportAspect, ExportQuality, StoryFormDraft, StoryItem, TargetPlatform } from "../types";

export const APP_ICON_URL = "/src/assets/images/app_icon_1798114264166.jpg";

export const MIKO_IMAGES = {
  scene1: "/src/assets/images/miko_scene_1_1798114265005.jpg",
  scene2: "/src/assets/images/miko_scene_2_1798114267566.jpg",
  scene3: "/src/assets/images/miko_scene_3_1798114265670.jpg",
  scene4: "/src/assets/images/miko_scene_4_1798114267319.jpg",
  scene5: "/src/assets/images/miko_scene_5_1798114267457.jpg",
};

export interface PlatformPreset {
  id: TargetPlatform;
  label: string;
  shortLabel: string;
  aspect: ExportAspect;
  orientationLabel: string;
  defaultDurationSec: number;
  defaultSceneCount: number;
  recommendedDurations: number[];
  maxDurationSec?: number;
  promptFraming: string;
  note: string;
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  {
    id: "wa_status",
    label: "Status WA",
    shortLabel: "Status WA",
    aspect: "9:16",
    orientationLabel: "Vertikal",
    defaultDurationSec: 30,
    defaultSceneCount: 6,
    recommendedDurations: [30],
    maxDurationSec: 30,
    promptFraming: "vertical portrait 9:16 format for WhatsApp Status, main character centered with clean top and bottom safe margin for subtitle",
    note: "Vertikal 9:16 · otomatis 6 adegan (30 dtk) agar pas 1 Status WhatsApp.",
  },
  {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TikTok",
    aspect: "9:16",
    orientationLabel: "Vertikal",
    defaultDurationSec: 60,
    defaultSceneCount: 12,
    recommendedDurations: [30, 60, 108, 168],
    note: "Vertikal 9:16 · otomatis 12 adegan (1 mnt) dengan area aman teks & tombol TikTok.",
    promptFraming: "vertical portrait 9:16 format for TikTok, main character centered slightly above lower third, leave right/bottom margin clear for UI buttons and subtitle",
  },
  {
    id: "youtube_shorts",
    label: "YouTube Shorts",
    shortLabel: "YT Shorts",
    aspect: "9:16",
    orientationLabel: "Vertikal",
    defaultDurationSec: 60,
    defaultSceneCount: 12,
    recommendedDurations: [30, 60],
    maxDurationSec: 60,
    promptFraming: "vertical portrait 9:16 format for YouTube Shorts, main character centered clearly, clean lower safe margin for captions",
    note: "Vertikal 9:16 · otomatis 12 adegan (1 mnt) khusus YouTube Shorts.",
  },
  {
    id: "ig_reels",
    label: "IG Reels / Cerita",
    shortLabel: "IG Reels/Story",
    aspect: "9:16",
    orientationLabel: "Vertikal",
    defaultDurationSec: 30,
    defaultSceneCount: 6,
    recommendedDurations: [30, 60],
    promptFraming: "vertical portrait 9:16 format for Instagram Reels and Instagram Story, keep subject centered with clean top and bottom safe margins",
    note: "Vertikal 9:16 · otomatis 6 adegan (30 dtk) cocok untuk Reels & Cerita IG.",
  },
  {
    id: "fb_reels",
    label: "FB Reels / Cerita",
    shortLabel: "FB Reels/Cerita",
    aspect: "9:16",
    orientationLabel: "Vertikal",
    defaultDurationSec: 30,
    defaultSceneCount: 6,
    recommendedDurations: [30, 60],
    promptFraming: "vertical portrait 9:16 format for Facebook Reels and Facebook Story, keep main subject centered with clear safe margin for captions",
    note: "Vertikal 9:16 · otomatis 6 adegan (30 dtk) cocok untuk Reels & Cerita FB.",
  },
  {
    id: "youtube_video",
    label: "YouTube Video",
    shortLabel: "YouTube",
    aspect: "16:9",
    orientationLabel: "Lebar",
    defaultDurationSec: 168,
    defaultSceneCount: 24,
    recommendedDurations: [60, 108, 168, 240, 300, 600, 1200],
    promptFraming: "horizontal widescreen 16:9 landscape format for YouTube video, cinematic wide composition, subject well-balanced with clean bottom space for subtitle",
    note: "Lebar 16:9 HD/Full HD · otomatis 24 adegan (2 mnt 48 dtk) cocok untuk YouTube.",
  },
  {
    id: "fb_video",
    label: "Video FB",
    shortLabel: "Video FB",
    aspect: "16:9",
    orientationLabel: "Lebar",
    defaultDurationSec: 108,
    defaultSceneCount: 18,
    recommendedDurations: [60, 108, 168, 240],
    promptFraming: "horizontal widescreen 16:9 landscape format for Facebook video, vibrant inviting composition, subject centered with clean lower subtitle area",
    note: "Lebar 16:9 · otomatis 18 adegan (1 mnt 48 dtk) cocok untuk video Facebook.",
  },
  {
    id: "feed_square",
    label: "Postingan IG / FB",
    shortLabel: "Post IG/FB",
    aspect: "1:1",
    orientationLabel: "Kotak",
    defaultDurationSec: 60,
    defaultSceneCount: 12,
    recommendedDurations: [30, 60],
    promptFraming: "square 1:1 format for Instagram and Facebook Feed post, centered balanced composition with clear bottom margin for subtitle",
    note: "Kotak 1:1 · otomatis 12 adegan (1 mnt) rapi untuk postingan Feed IG & FB.",
  },
];

export function getPlatformPreset(id?: TargetPlatform): PlatformPreset {
  return (
    PLATFORM_PRESETS.find((p) => p.id === id) ||
    PLATFORM_PRESETS.find((p) => p.id === "youtube_video") ||
    PLATFORM_PRESETS[0]
  );
}

export function getResolutionLabel(quality: ExportQuality, aspect: ExportAspect): string {
  const base = quality === "1080p" ? 1080 : 720;
  if (aspect === "9:16") return `${base}×${Math.round((base * 16) / 9)}`;
  if (aspect === "1:1") return `${base}×${base}`;
  return `${Math.round((base * 16) / 9)}×${base}`;
}

export function detectArtStyleFromPrompt(text: string): "Realistis" | "Kartun 2D" | "3D Lucu" | "Buku Cerita" | null {
  const raw = (text || "").trim();
  if (!raw) return null;
  if (/\b(3d|3\s*dimensi|pixar|cgi|blender|animasi\s*3d)\b/i.test(raw)) {
    return "3D Lucu";
  }
  if (/\b(2d|2\s*dimensi|kartun|cartoon|anime|animasi\s*2d|vektor|flat\s*art)\b/i.test(raw)) {
    return "Kartun 2D";
  }
  if (/\b(buku\s*cerita|dongeng\s*klasik|cat\s*air|watercolor|ilustrasi|storybook|picture\s*book|sketsa)\b/i.test(raw)) {
    return "Buku Cerita";
  }
  if (/\b(realistis|realistik|realistic|photorealistic|foto\s*asli|seperti\s*asli|nyata|kamera|dslr|kucing\s*beneran|hewan\s*asli|foto)\b/i.test(raw)) {
    return "Realistis";
  }
  return null;
}

export const DURATION_OPTIONS = [
  { seconds: 30, label: "30 detik", sceneSec: 5 },
  { seconds: 60, label: "1 menit", sceneSec: 5 },
  { seconds: 180, label: "3 menit", sceneSec: 8 },
  { seconds: 300, label: "5 menit", sceneSec: 8 },
  { seconds: 600, label: "10 menit", sceneSec: 10 },
  { seconds: 1200, label: "20 menit", sceneSec: 10 },
] as const;

export const SCENE_COUNT_OPTIONS = [
  { count: 6, sceneSec: 5, durationSec: 30 },
  { count: 12, sceneSec: 5, durationSec: 60 },
  { count: 18, sceneSec: 6, durationSec: 108 },
  { count: 24, sceneSec: 7, durationSec: 168 },
  { count: 30, sceneSec: 8, durationSec: 240 },
] as const;

export interface StoryPlan {
  durationSec: number;
  label: string;
  sceneDurationSec: number;
  sceneCount: number;
  wordCount: number;
  aiImagesCount: number; // sceneCount + 2 (character ref + cover)
  estimatedSizeMb: number;
}

export function calculateStoryPlan(durationSec: number, desiredSceneCount?: number): StoryPlan {
  if (desiredSceneCount && desiredSceneCount >= 3 && desiredSceneCount <= 180) {
    const matchedScene = SCENE_COUNT_OPTIONS.find((s) => s.count === desiredSceneCount);
    const sceneCount = Math.round(desiredSceneCount);
    const sceneDurationSec = matchedScene
      ? matchedScene.sceneSec
      : sceneCount <= 12
      ? 5
      : sceneCount <= 18
      ? 6
      : sceneCount <= 24
      ? 7
      : sceneCount <= 38
      ? 8
      : 10;
    const totalSec = sceneCount * sceneDurationSec;
    const wordCount = Math.round(totalSec * 2.2);
    const aiImagesCount = sceneCount + 2;
    const estimatedSizeMb = Math.max(4, Math.round(totalSec * 0.3));
    return {
      durationSec: totalSec,
      label: formatDurationLabel(totalSec),
      sceneDurationSec,
      sceneCount,
      wordCount,
      aiImagesCount,
      estimatedSizeMb,
    };
  }

  const matched = DURATION_OPTIONS.find((d) => d.seconds === durationSec);
  const sceneDurationSec = matched
    ? matched.sceneSec
    : durationSec <= 60
    ? 5
    : durationSec <= 300
    ? 8
    : 10;
  const sceneCount = Math.ceil(durationSec / sceneDurationSec);
  const wordCount = Math.round(durationSec * 2.2);
  const aiImagesCount = sceneCount + 2;
  const estimatedSizeMb = Math.max(4, Math.round(durationSec * 0.3));
  const label = matched
    ? matched.label
    : durationSec < 60
    ? `${durationSec} detik`
    : `${Math.round(durationSec / 60)} menit`;

  return {
    durationSec,
    label,
    sceneDurationSec,
    sceneCount,
    wordCount,
    aiImagesCount,
    estimatedSizeMb,
  };
}

export function formatIndonesianNumber(n: number): string {
  return n.toLocaleString("id-ID");
}

export function formatDurationLabel(sec: number): string {
  if (sec < 60) return `${sec} detik`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins} menit` : `${mins} menit ${rem} detik`;
}

export interface SceneRoleBreakdown {
  sceneCount: number;
  durationLabel: string;
  items: Array<{ role: string; range: string; desc: string }>;
}

export const SCENE_ROLE_BREAKDOWNS: SceneRoleBreakdown[] = [
  {
    sceneCount: 6,
    durationLabel: "30 detik",
    items: [
      { role: "Pembuka", range: "Adegan 1", desc: "Memperkenalkan tokoh utama dan suasana pagi atau tempat cerita." },
      { role: "Masalah", range: "Adegan 2", desc: "Muncul kejadian atau tantangan sederhana yang harus dihadapi." },
      { role: "Usaha", range: "Adegan 3-4", desc: "Tokoh mencoba mencari solusi dengan sikap baik dan berani." },
      { role: "Penyelesaian", range: "Adegan 5", desc: "Masalah selesai dengan hati senang." },
      { role: "Pesan Moral", range: "Adegan 6", desc: "Penutup hangat berisi pelajaran baik untuk anak." },
    ],
  },
  {
    sceneCount: 12,
    durationLabel: "1 menit",
    items: [
      { role: "Pembuka", range: "Adegan 1-2", desc: "Kenalan lebih dekat dengan tokoh dan kebiasaan baiknya." },
      { role: "Masalah", range: "Adegan 3-4", desc: "Muncul kejutan kecil yang membuat tokoh berpikir." },
      { role: "Usaha", range: "Adegan 5-8", desc: "Langkah-langkah usaha, bertanya, dan saling membantu." },
      { role: "Penyelesaian", range: "Adegan 9-11", desc: "Masalah teratasi dan semua tokoh merasa lega." },
      { role: "Pesan Moral", range: "Adegan 12", desc: "Pesan kebaikan penutup sebelum tidur." },
    ],
  },
  {
    sceneCount: 23,
    durationLabel: "3 menit",
    items: [
      { role: "Pembuka", range: "Adegan 1-3", desc: "Membangun dunia cerita yang hangat dan akrab." },
      { role: "Masalah", range: "Adegan 4-8", desc: "Masalah berkembang dengan dialog yang mudah diikuti." },
      { role: "Usaha", range: "Adegan 9-16", desc: "Petualangan dan berbagai percobaan menuju solusi." },
      { role: "Penyelesaian", range: "Adegan 17-21", desc: "Kejujuran dan kerja sama membuahkan hasil manis." },
      { role: "Pesan Moral", range: "Adegan 22-23", desc: "Refleksi dan pesan moral yang menenangkan." },
    ],
  },
  {
    sceneCount: 38,
    durationLabel: "5 menit",
    items: [
      { role: "Pembuka", range: "Adegan 1-6", desc: "Pengenalan lengkap tokoh, sahabat, dan latar desa." },
      { role: "Masalah", range: "Adegan 7-13", desc: "Tantangan utama yang menguji kesabaran." },
      { role: "Usaha", range: "Adegan 14-27", desc: "Rangkaian usaha seru bersama teman-teman." },
      { role: "Penyelesaian", range: "Adegan 28-34", desc: "Puncak penyelesaian yang hangat dan menggembirakan." },
      { role: "Pesan Moral", range: "Adegan 35-38", desc: "Penutup panjang dengan pesan moral jelas." },
    ],
  },
  {
    sceneCount: 60,
    durationLabel: "10 menit",
    items: [
      { role: "Pembuka", range: "Adegan 1-9", desc: "Pembukaan cerita panjang seperti film pendek anak." },
      { role: "Masalah", range: "Adegan 10-21", desc: "Masalah utama dan tantangan tambahan." },
      { role: "Usaha", range: "Adegan 22-42", desc: "Perjalanan panjang penuh nilai keberanian dan tolong-menolong." },
      { role: "Penyelesaian", range: "Adegan 43-54", desc: "Semua simpul cerita selesai dengan bahagia." },
      { role: "Pesan Moral", range: "Adegan 55-60", desc: "Penutup lembut berisi rangkuman pesan baik." },
    ],
  },
  {
    sceneCount: 120,
    durationLabel: "20 menit",
    items: [
      { role: "Pembuka", range: "Adegan 1-18", desc: "Pengantar dunia dongeng yang kaya suasana." },
      { role: "Masalah", range: "Adegan 19-42", desc: "Awal konflik hingga tantangan puncak." },
      { role: "Usaha", range: "Adegan 43-84", desc: "Petualangan utama penuh kejutan ramah anak." },
      { role: "Penyelesaian", range: "Adegan 85-108", desc: "Resolusi hangat bersama seluruh tokoh." },
      { role: "Pesan Moral", range: "Adegan 109-120", desc: "Pengantar tidur dan pesan moral mendalam." },
    ],
  },
];

export const SECURITY_QUESTIONS = [
  "Apa nama hewan peliharaan pertamamu?",
  "Di kota mana kamu lahir?",
  "Apa makanan favoritmu waktu kecil?",
  "Siapa nama guru favoritmu di sekolah dasar?",
  "Apa judul dongeng favoritmu?",
];

export const EXAMPLE_FORM_MIKO: StoryFormDraft = {
  title: "Anak yang baik hati mengembalikan uang yang ditemukan di jalan",
  mainCharacter: "Miko si kucing oranye memakai syal biru",
  ageGroup: "6-8 tahun",
  durationSec: 30,
  artStyle: "Kartun 2D",
  moralMessage: "Kejujuran membuat hati tenang dan membawa kebahagiaan untuk semua orang.",
};

export const RANDOM_STORY_IDEAS: StoryFormDraft[] = [
  {
    title: "Petualangan robot kecil menanam pohon di bukit gersang",
    mainCharacter: "Bibo si robot biru mungil",
    ageGroup: "6-8 tahun",
    durationSec: 60,
    artStyle: "3D Lucu",
    moralMessage: "Merawat alam membuat bumi tetap hijau dan sejuk.",
  },
  {
    title: "Anak bernama Budi belajar berbagi kue dengan teman baru",
    mainCharacter: "Budi anak laki-laki ramah berbaju kuning",
    ageGroup: "3-5 tahun",
    durationSec: 30,
    artStyle: "Buku Cerita",
    moralMessage: "Berbagi membuat persahabatan menjadi semakin hangat.",
  },
  {
    title: "Harimau pemberani yang takut gelap akhirnya suka bintang",
    mainCharacter: "Tomi si anak harimau lucu",
    ageGroup: "3-5 tahun",
    durationSec: 30,
    artStyle: "Kartun 2D",
    moralMessage: "Keberanian muncul saat kita mencoba menghadapi rasa takut.",
  },
  {
    title: "Kelinci putih mencari payung pelangi saat hujan turun",
    mainCharacter: "Lala si kelinci putih bertelinga panjang",
    ageGroup: "6-8 tahun",
    durationSec: 180,
    artStyle: "Buku Cerita",
    moralMessage: "Tolong-menolong membuat masalah berat terasa ringan.",
  },
  {
    title: "Siti si penemu kecil membuat lampu baca dari tenaga surya",
    mainCharacter: "Siti gadis cerdas berkacamata bundar",
    ageGroup: "9-12 tahun",
    durationSec: 60,
    artStyle: "3D Lucu",
    moralMessage: "Rasa ingin tahu dan kerja keras bisa membantu banyak orang.",
  },
];

export const SAMPLE_STORY_MIKO: StoryItem = {
  id: "sample-miko-kejujuran",
  title: "Anak yang baik hati mengembalikan uang yang ditemukan di jalan",
  mainCharacter: "Miko si kucing oranye memakai syal biru",
  characterAppearance:
    "Miko is a cute orange tabby cat with big expressive eyes wearing a bright sky-blue scarf.",
  ageGroup: "6-8 tahun",
  durationSec: 30,
  sceneDurationSec: 5,
  artStyle: "Kartun 2D",
  moralMessage:
    "Kejujuran membuat hati tenang dan membawa kebahagiaan untuk semua orang.",
  youtubeDescription:
    "Yuk tonton kisah Miko si kucing oranye yang jujur dan baik hati! Saat menemukan uang terjatuh di jalan desa, Miko berusaha mengembalikannya kepada pemiliknya. Cocok ditonton bersama anak sebelum tidur.",
  wordCount: 66,
  coverUrl: MIKO_IMAGES.scene1,
  characterSheetUrl: APP_ICON_URL,
  createdAt: "2026-12-20T09:00:00.000Z",
  folderName: "Miko_Kembali_Uang_2026-12-20",
  folderLocation: "Movies/DongengAnimasiAI",
  estimatedSizeMb: 9,
  isFavorite: true,
  isSample: true,
  scenes: [
    {
      id: "miko-1",
      sceneNumber: 1,
      role: "Pembuka",
      narration:
        "Di pagi yang cerah, Miko si kucing oranye berjalan riang menyusuri jalan desa sambil bersenandung pelan.",
      dialogue: "Wah, udara pagi ini segar sekali!",
      speaker: "Miko",
      imagePrompt: "Miko the orange cat wearing a blue scarf walking on a sunny village path",
      musicMood: "ceria pagi",
      effectType: "awan",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene1,
    },
    {
      id: "miko-2",
      sceneNumber: 2,
      role: "Masalah",
      narration:
        "Tiba-tiba Miko berhenti di depan warung. Ia melihat selembar uang terjatuh di pinggir batu jalanan.",
      dialogue: "Eh, uang siapa yang jatuh di sini ya?",
      speaker: "Miko",
      imagePrompt: "Miko looking surprised at a folded banknote on the cobblestone sidewalk",
      musicMood: "penasaran lembut",
      effectType: "daun",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene2,
    },
    {
      id: "miko-3",
      sceneNumber: 3,
      role: "Usaha",
      narration:
        "Miko memungut uang itu dengan hati-hati lalu berjalan ke pasar kecil untuk mencari siapa pemiliknya.",
      dialogue: "Aku harus mengembalikan uang ini kepada pemiliknya.",
      speaker: "Miko",
      imagePrompt: "Miko holding the banknote walking gently through a sunny village market",
      musicMood: "semangat hangat",
      effectType: "awan",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene3,
    },
    {
      id: "miko-4",
      sceneNumber: 4,
      role: "Usaha",
      narration:
        "Ia bertanya kepada ibu penjual buah dan melihat seorang nenek yang tampak bingung di dekat warung.",
      dialogue: "Permisi Ibu, apakah ada yang kehilangan uang tadi?",
      speaker: "Miko",
      imagePrompt: "Close-up of Miko politely asking around the market stall",
      musicMood: "lembut penuh harap",
      effectType: "daun",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene3,
      imageObjectPosition: "15% 45%",
      imageScale: 1.25,
    },
    {
      id: "miko-5",
      sceneNumber: 5,
      role: "Penyelesaian",
      narration:
        "Ternyata uang itu milik Nenek Sari! Miko menyerahkannya sambil tersenyum, dan Nenek langsung berterima kasih.",
      dialogue: "Terima kasih banyak, Miko! Kamu anak yang sangat jujur.",
      speaker: "Nenek Sari",
      imagePrompt: "Miko handing the banknote back to a smiling grandmother in front of a shop",
      musicMood: "haru bahagia",
      effectType: "hati",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene4,
    },
    {
      id: "miko-6",
      sceneNumber: 6,
      role: "Pesan Moral",
      narration:
        "Saat senja tiba, mereka berbagi pisang manis. Ingat ya, kejujuran selalu membawa kebahagiaan bagi semua orang.",
      dialogue: "Senang sekali bisa berbuat baik hari ini!",
      speaker: "Miko",
      imagePrompt: "Miko and grandmother sharing bananas at sunset beneath crescent moon and stars",
      musicMood: "pengantar tidur bintang",
      effectType: "bintang",
      durationSec: 5,
      imageUrl: MIKO_IMAGES.scene5,
    },
  ],
};
