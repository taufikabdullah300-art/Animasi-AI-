export type AppTab = "beranda" | "buat" | "perpustakaan" | "watermark" | "cara-pakai" | "tentang";

export type AgeGroup = "3-5 tahun" | "6-8 tahun" | "9-12 tahun";

export type ArtStyle = "Kartun 2D" | "Buku Cerita" | "3D Lucu" | "Realistis";

export type EffectType = "awan" | "bintang" | "daun" | "hujan" | "hati" | "none";

export type ExportQuality = "720p" | "1080p";

export type ExportAspect = "16:9" | "9:16" | "1:1";

export type TargetPlatform =
  | "wa_status"
  | "tiktok"
  | "youtube_shorts"
  | "ig_reels"
  | "fb_reels"
  | "youtube_video"
  | "fb_video"
  | "feed_square";

export type ImageSourceMode = "narator_only" | "story_svg" | "ai" | "builtin" | "upload";

export type SceneRole = "Pembuka" | "Masalah" | "Usaha" | "Penyelesaian" | "Pesan Moral";

export interface LocalAccount {
  initialized: boolean;
  defaultDisabled: boolean;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  passwordHash: string;
  passwordSalt: string;
  securityQuestion: string;
  securityAnswerHash: string;
  securityAnswerSalt: string;
  createdAt: string;
}

export interface LoginSecurityState {
  failedAttempts: number;
  lockoutUntil: number | null;
}

export interface SceneItem {
  id: string;
  sceneNumber: number;
  role: SceneRole | string;
  narration: string;
  dialogue: string;
  speaker: string;
  imagePrompt: string;
  musicMood: string;
  effectType: EffectType;
  durationSec: number;
  imageUrl?: string;
  imageObjectPosition?: string;
  imageScale?: number;
  audioUrl?: string;
  usedFallback?: boolean;
}

export interface StoryItem {
  id: string;
  title: string;
  mainCharacter: string;
  characterAppearance: string;
  ageGroup: AgeGroup | string;
  durationSec: number;
  sceneDurationSec: number;
  artStyle: ArtStyle | string;
  moralMessage: string;
  youtubeDescription: string;
  wordCount: number;
  coverUrl: string;
  characterSheetUrl?: string;
  scenes: SceneItem[];
  createdAt: string;
  folderName: string;
  folderLocation: string;
  estimatedSizeMb: number;
  isFavorite: boolean;
  isSample?: boolean;
  imageSourceMode?: ImageSourceMode;
  targetPlatform?: TargetPlatform;
  targetAspect?: ExportAspect;
}

export interface StoryFormDraft {
  title: string;
  mainCharacter: string;
  ageGroup: AgeGroup;
  durationSec: number;
  desiredSceneCount?: number;
  artStyle: ArtStyle;
  moralMessage: string;
  targetPlatform?: TargetPlatform;
  targetAspect?: ExportAspect;
}

export interface GenerationCheckpoint {
  id: string;
  form: StoryFormDraft;
  stage: number; // 1..6
  percent: number;
  statusMessage: string;
  storyMeta?: {
    characterAppearance: string;
    moralMessage: string;
    youtubeDescription: string;
    wordCount: number;
    sceneDurationSec: number;
  };
  scenes: SceneItem[];
  characterSheetUrl?: string;
  coverUrl?: string;
  errorMessage?: string;
  updatedAt: string;
}

export interface FolderSettings {
  mode: "auto" | "custom";
  activeFolderPath: string;
}

export type WatermarkPosition =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left"
  | "bottom-center";

export type WatermarkSize = "small" | "medium" | "large";

export type WatermarkColor = "white" | "yellow" | "black";

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  position: WatermarkPosition;
  size: WatermarkSize;
  opacity: number; // 20..100
  color: WatermarkColor;
  showBackground: boolean;
}

export interface UploadedCharacterPhoto {
  name: string;
  mimeType: string;
  base64: string;
  dataUrl: string;
  updatedAt: string;
}

