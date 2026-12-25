import {
  FolderSettings,
  GenerationCheckpoint,
  LocalAccount,
  LoginSecurityState,
  StoryItem,
  UploadedCharacterPhoto,
} from "../types";
import { SAMPLE_STORY_MIKO } from "./constants";

const ACCOUNT_KEY = "dongeng_ai_local_account_v1";
const SESSION_KEY = "dongeng_ai_session_active_v1";
const LOGIN_SEC_KEY = "dongeng_ai_login_security_v1";
const FOLDER_SETTINGS_KEY = "dongeng_ai_folder_settings_v1";
const CHECKPOINT_KEY = "dongeng_ai_checkpoint_v1";

const DB_NAME = "dongeng_animasi_ai_db";
const DB_VERSION = 1;
const STORIES_STORE = "stories";
const HANDLE_STORE = "handles";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORIES_STORE)) {
        db.createObjectStore(STORIES_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function getLocalAccount(): LocalAccount | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as LocalAccount) : null;
  } catch {
    return null;
  }
}

export function saveLocalAccount(account: LocalAccount): void {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

export function isSessionActive(): boolean {
  return sessionStorage.getItem(SESSION_KEY) === "true" || localStorage.getItem(SESSION_KEY) === "true";
}

export function setSessionActive(active: boolean): void {
  if (active) {
    sessionStorage.setItem(SESSION_KEY, "true");
    localStorage.setItem(SESSION_KEY, "true");
  } else {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  }
}

export function getLoginSecurity(): LoginSecurityState {
  try {
    const raw = localStorage.getItem(LOGIN_SEC_KEY);
    if (!raw) return { failedAttempts: 0, lockoutUntil: null };
    return JSON.parse(raw) as LoginSecurityState;
  } catch {
    return { failedAttempts: 0, lockoutUntil: null };
  }
}

export function saveLoginSecurity(state: LoginSecurityState): void {
  localStorage.setItem(LOGIN_SEC_KEY, JSON.stringify(state));
}

export function getFolderSettings(): FolderSettings {
  try {
    const raw = localStorage.getItem(FOLDER_SETTINGS_KEY);
    if (!raw) {
      return {
        mode: "auto",
        activeFolderPath: "DongengMiko",
      };
    }
    return JSON.parse(raw) as FolderSettings;
  } catch {
    return {
      mode: "auto",
      activeFolderPath: "DongengMiko",
    };
  }
}

export function saveFolderSettings(settings: FolderSettings): void {
  localStorage.setItem(FOLDER_SETTINGS_KEY, JSON.stringify(settings));
}

export async function saveDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, "readwrite");
    tx.objectStore(HANDLE_STORE).put(handle, "export_folder");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get("export_folder");
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAllStories(): Promise<StoryItem[]> {
  try {
    const db = await openDb();
    const list = await new Promise<StoryItem[]>((resolve, reject) => {
      const tx = db.transaction(STORIES_STORE, "readonly");
      const req = tx.objectStore(STORIES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoryItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function saveStory(story: StoryItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORIES_STORE, "readwrite");
    tx.objectStore(STORIES_STORE).put(story);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteStory(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORIES_STORE, "readwrite");
    tx.objectStore(STORIES_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function ensureSampleStory(): Promise<StoryItem> {
  const existing = await getAllStories();
  const found = existing.find((s) => s.id === SAMPLE_STORY_MIKO.id);
  if (found) return found;
  await saveStory(SAMPLE_STORY_MIKO);
  return SAMPLE_STORY_MIKO;
}

export function saveCheckpoint(checkpoint: GenerationCheckpoint | null): void {
  try {
    if (!checkpoint) {
      localStorage.removeItem(CHECKPOINT_KEY);
      return;
    }
    // Strip huge base64 images from localStorage checkpoint to avoid quota overflow; store lightweight metadata
    const lite: GenerationCheckpoint = {
      ...checkpoint,
      scenes: checkpoint.scenes.map((s) => ({
        ...s,
        imageUrl: s.imageUrl?.startsWith("data:") ? undefined : s.imageUrl,
        audioUrl: s.audioUrl?.startsWith("data:") ? undefined : s.audioUrl,
      })),
      characterSheetUrl: checkpoint.characterSheetUrl?.startsWith("data:") ? undefined : checkpoint.characterSheetUrl,
      coverUrl: checkpoint.coverUrl?.startsWith("data:") ? undefined : checkpoint.coverUrl,
    };
    localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(lite));
  } catch {
    // ignore quota error silently
  }
}

export function getCheckpoint(): GenerationCheckpoint | null {
  try {
    const raw = localStorage.getItem(CHECKPOINT_KEY);
    return raw ? (JSON.parse(raw) as GenerationCheckpoint) : null;
  } catch {
    return null;
  }
}

export async function saveCheckpointFull(checkpoint: GenerationCheckpoint | null): Promise<void> {
  saveCheckpoint(checkpoint);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      const store = tx.objectStore(HANDLE_STORE);
      if (checkpoint) {
        store.put(checkpoint, "active_checkpoint");
      } else {
        store.delete("active_checkpoint");
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal: lightweight localStorage copy is still saved
  }
}

export async function getCheckpointFull(): Promise<GenerationCheckpoint | null> {
  try {
    const db = await openDb();
    const idbCp = await new Promise<GenerationCheckpoint | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get("active_checkpoint");
      req.onsuccess = () => resolve((req.result as GenerationCheckpoint) || null);
      req.onerror = () => reject(req.error);
    });
    if (idbCp) return idbCp;
  } catch {
    // fall back to localStorage
  }
  return getCheckpoint();
}

export async function saveUploadedCharacterPhoto(photo: UploadedCharacterPhoto): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, "readwrite");
    tx.objectStore(HANDLE_STORE).put(photo, "character_photo");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getUploadedCharacterPhoto(): Promise<UploadedCharacterPhoto | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get("character_photo");
      req.onsuccess = () => resolve((req.result as UploadedCharacterPhoto) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearUploadedCharacterPhoto(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, "readwrite");
    tx.objectStore(HANDLE_STORE).delete("character_photo");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

