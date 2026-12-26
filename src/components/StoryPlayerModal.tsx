import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { StoryItem, WatermarkSettings } from "../types";
import { getPlatformPreset } from "../lib/constants";
import { nativeSpeak, nativeStopSpeak } from "../lib/nativeBridge";
import {
  getWatermarkFontClass,
  getWatermarkPositionClasses,
  getWatermarkTextHex,
} from "../lib/watermark";

interface StoryPlayerModalProps {
  story: StoryItem;
  watermarkSettings?: WatermarkSettings;
  onClose: () => void;
  onShare: (story: StoryItem) => void;
  onCreateNew: () => void;
}

export function StoryPlayerModal({
  story,
  watermarkSettings,
  onClose,
  onShare,
  onCreateNew,
}: StoryPlayerModalProps) {
  const [sceneIdx, setSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showSubtitle, setShowSubtitle] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(0); // 0..1
  const [isEnded, setIsEnded] = useState(false);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const musicCtxRef = useRef<AudioContext | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const musicTimerRef = useRef<number | null>(null);

  const currentScene = story.scenes[sceneIdx] ?? story.scenes[0];
  const words = useMemo(
    () => (currentScene?.narration || "").split(/\s+/).filter(Boolean),
    [currentScene?.narration]
  );

  // Soft background music loop with ducking when narrator speaks
  useEffect(() => {
    const startMusic = () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => undefined);
        }
        const gain = ctx.createGain();
        const hasAudio = Boolean(currentScene?.audioUrl);
        gain.gain.value = isMuted ? 0 : hasAudio ? 0.055 : 0.11;
        gain.connect(ctx.destination);
        musicCtxRef.current = ctx;
        musicGainRef.current = gain;

        const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 392.0, 523.25];
        let step = 0;
        const playNote = () => {
          if (!musicCtxRef.current || musicCtxRef.current.state !== "running") return;
          const osc = musicCtxRef.current.createOscillator();
          const ng = musicCtxRef.current.createGain();
          osc.type = "triangle";
          osc.frequency.value = notes[step % notes.length];
          const now = musicCtxRef.current.currentTime;
          ng.gain.setValueAtTime(0.001, now);
          ng.gain.linearRampToValueAtTime(0.4, now + 0.1);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
          osc.connect(ng);
          ng.connect(gain);
          osc.start(now);
          osc.stop(now + 1.2);
          step++;
        };
        playNote();
        musicTimerRef.current = window.setInterval(playNote, 1250);
      } catch {
        // ignore if blocked by browser autoplay policy
      }
    };

    startMusic();
    return () => {
      if (musicTimerRef.current) clearInterval(musicTimerRef.current);
      musicCtxRef.current?.close().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Duck / mute background music & resume suspended AudioContext on playback
  useEffect(() => {
    if (isPlaying && !isMuted && musicCtxRef.current?.state === "suspended") {
      musicCtxRef.current.resume().catch(() => undefined);
    }
    if (musicGainRef.current) {
      const hasAudio = Boolean(currentScene?.audioUrl);
      musicGainRef.current.gain.value = isMuted || !isPlaying ? 0 : hasAudio ? 0.055 : 0.11;
    }
  }, [isMuted, isPlaying, currentScene?.audioUrl]);

  // Play narrator audio (recorded Gemini TTS WAV, native Android TTS, or web SpeechSynthesis)
  useEffect(() => {
    window.speechSynthesis?.cancel();
    nativeStopSpeak();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (!isPlaying || isEnded || isMuted || !currentScene) return;

    let cancelled = false;
    let speakTimer: number | null = null;

    const speakFallback = (text: string) => {
      if (cancelled || !text?.trim()) return;
      // Prefer real Android TextToSpeech (id-ID) inside Capacitor APK where web SpeechSynthesis is silent
      if (nativeSpeak(text)) {
        return;
      }
      if (!("speechSynthesis" in window)) return;
      // Chrome/WebView silently drops speak() called in the same tick as cancel()
      speakTimer = window.setTimeout(() => {
        if (cancelled) return;
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "id-ID";
        utter.rate = 0.88; // clear and slow for children
        utter.pitch = 1.04;
        const voices = window.speechSynthesis.getVoices();
        const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith("id"));
        if (idVoice) utter.voice = idVoice;
        window.speechSynthesis.speak(utter);
      }, 100);
    };

    const text = currentScene.narration;
    if (currentScene.audioUrl) {
      const a = new Audio(currentScene.audioUrl);
      a.volume = 1;
      a.onended = () => {
        if (audioElRef.current === a) {
          audioElRef.current = null;
        }
      };
      a.onerror = () => {
        if (audioElRef.current === a) {
          audioElRef.current = null;
        }
        speakFallback(text);
      };
      audioElRef.current = a;
      a.play().catch(() => {
        if (audioElRef.current === a) {
          audioElRef.current = null;
        }
        speakFallback(text);
      });
    } else {
      speakFallback(text);
    }

    return () => {
      cancelled = true;
      if (speakTimer !== null) clearTimeout(speakTimer);
      window.speechSynthesis?.cancel();
      nativeStopSpeak();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    };
  }, [sceneIdx, isPlaying, isEnded, isMuted, currentScene]);

  // Scene progression timer synced exactly with scene duration & recorded narration audio
  useEffect(() => {
    if (!isPlaying || isEnded || !currentScene) return;
    const rawSec = Number(currentScene.durationSec) || Number(story.sceneDurationSec) || 5;
    const durationMs = Math.max(2000, rawSec * 1000);
    const startedAt = Date.now() - sceneProgress * durationMs;

    const tick = window.setInterval(() => {
      const audioEl = audioElRef.current;
      const audioActive = Boolean(audioEl && !audioEl.paused && !audioEl.ended && audioEl.duration > 0);
      const effectiveDurationMs =
        audioActive && audioEl ? Math.max(durationMs, (audioEl.duration + 0.25) * 1000) : durationMs;

      const p = Math.min(1, (Date.now() - startedAt) / effectiveDurationMs);
      setSceneProgress(p);
      if (p >= 1) {
        clearInterval(tick);
        if (sceneIdx < story.scenes.length - 1) {
          setSceneIdx((prev) => prev + 1);
          setSceneProgress(0);
        } else {
          setIsEnded(true);
          setIsPlaying(false);
        }
      }
    }, 80);

    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneIdx, isPlaying, isEnded, currentScene, story.scenes.length]);

  const activeWordIdx = Math.min(words.length - 1, Math.floor(sceneProgress * words.length));
  const kenBurnsClass =
    sceneIdx % 3 === 0
      ? "animate-ken-burns-in"
      : sceneIdx % 3 === 1
      ? "animate-ken-burns-pan"
      : "animate-ken-burns-out";

  const handleRestart = () => {
    setSceneIdx(0);
    setSceneProgress(0);
    setIsEnded(false);
    setIsPlaying(true);
  };

  const handleJump = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(story.scenes.length - 1, nextIdx));
    setSceneIdx(clamped);
    setSceneProgress(0);
    setIsEnded(false);
  };

  const overallPercent =
    story.scenes.length > 0
      ? ((sceneIdx + sceneProgress) / story.scenes.length) * 100
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1B1433] text-white">
      {/* Top Player Bar */}
      <div className="relative z-20 flex items-center justify-between gap-4 bg-gradient-to-b from-black/75 to-transparent px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] sm:px-6">
        <div className="min-w-0">
          <p className="truncate font-display text-[17px] font-bold sm:text-[20px]">
            {story.title}
          </p>
          <p className="text-[13px] text-[#FFC93D] font-bold tabular-nums">
            Adegan {sceneIdx + 1} dari {story.scenes.length} · {currentScene?.role}
            {story.targetPlatform
              ? ` · ${getPlatformPreset(story.targetPlatform).shortLabel} (${story.targetAspect || getPlatformPreset(story.targetPlatform).aspect})`
              : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            window.speechSynthesis?.cancel();
            nativeStopSpeak();
            onClose();
          }}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          aria-label="Tutup pemutar"
        >
          <X className="h-6 w-6" />
        </button>
      </div>

      {/* Main Stage (Fullscreen Storybook Canvas) */}
      <div className="relative flex-1 overflow-hidden">
        {!isEnded && currentScene ? (
          <>
            {(() => {
              const targetAsp = story.targetAspect || getPlatformPreset(story.targetPlatform).aspect;
              const isWideOrSquareStory = targetAsp === "16:9" || targetAsp === "1:1";
              const srcUrl = currentScene.imageUrl || story.coverUrl;
              if (!srcUrl) {
                return <div className="h-full w-full bg-black" />;
              }
              if (isWideOrSquareStory) {
                return (
                  <div className="relative flex h-full w-full items-center justify-center bg-[#1B1433]">
                    <img
                      src={srcUrl}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl"
                      referrerPolicy="no-referrer"
                    />
                    <img
                      key={currentScene.id}
                      src={srcUrl}
                      alt={`Adegan ${currentScene.sceneNumber}`}
                      className={`relative z-10 max-h-full max-w-full object-contain shadow-2xl ${
                        isPlaying ? kenBurnsClass : ""
                      }`}
                      style={{
                        objectPosition: currentScene.imageObjectPosition || "center",
                      }}
                      referrerPolicy="no-referrer"
                    />
                  </div>
                );
              }
              return (
                <img
                  key={currentScene.id}
                  src={srcUrl}
                  alt={`Adegan ${currentScene.sceneNumber}`}
                  className={`h-full w-full object-cover ${isPlaying ? kenBurnsClass : ""}`}
                  style={{
                    objectPosition: currentScene.imageObjectPosition || "center",
                    transform: currentScene.imageScale ? `scale(${currentScene.imageScale})` : undefined,
                  }}
                  referrerPolicy="no-referrer"
                />
              );
            })()}

            {/* Atmospheric Mood Particles */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {(currentScene.effectType === "bintang" || currentScene.role === "Pesan Moral") &&
                Array.from({ length: 12 }).map((_, i) => (
                  <span
                    key={`star-${i}`}
                    className="absolute h-2.5 w-2.5 rounded-full bg-[#FFC93D]"
                    style={{
                      left: `${(i * 17 + 8) % 92}%`,
                      top: `${(i * 13 + 5) % 45}%`,
                      animation: `twinkle ${2 + (i % 3)}s ease-in-out infinite`,
                      animationDelay: `${i * 0.25}s`,
                      boxShadow: "0 0 10px rgba(255,201,61,0.8)",
                    }}
                  />
                ))}

              {currentScene.effectType === "awan" &&
                Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={`cloud-${i}`}
                    className="absolute h-10 w-28 rounded-full bg-white/25 blur-sm"
                    style={{
                      top: `${10 + i * 11}%`,
                      animation: `cloud-drift ${18 + i * 6}s linear infinite`,
                      animationDelay: `${i * -5}s`,
                    }}
                  />
                ))}

              {currentScene.effectType === "daun" &&
                Array.from({ length: 8 }).map((_, i) => (
                  <span
                    key={`leaf-${i}`}
                    className="absolute h-3 w-5 rounded-full bg-[#FFC93D]/70"
                    style={{
                      left: `${(i * 14 + 5) % 92}%`,
                      top: "4%",
                      animation: `drift-particle ${5 + (i % 3)}s ease-in infinite`,
                      animationDelay: `${i * 0.7}s`,
                    }}
                  />
                ))}

              {currentScene.effectType === "hujan" &&
                Array.from({ length: 18 }).map((_, i) => (
                  <span
                    key={`rain-${i}`}
                    className="absolute h-6 w-0.5 bg-[#2FA8FF]/65"
                    style={{
                      left: `${(i * 6 + 3) % 98}%`,
                      top: `${(i * 9) % 30}%`,
                      animation: `rain-drop ${1.1 + (i % 4) * 0.2}s linear infinite`,
                      animationDelay: `${i * 0.15}s`,
                    }}
                  />
                ))}

              {currentScene.effectType === "hati" &&
                Array.from({ length: 6 }).map((_, i) => (
                  <span
                    key={`heart-${i}`}
                    className="absolute text-2xl text-[#FF8A3D]"
                    style={{
                      left: `${18 + i * 13}%`,
                      bottom: "24%",
                      animation: `heart-rise ${3.2 + (i % 2)}s ease-out infinite`,
                      animationDelay: `${i * 0.55}s`,
                    }}
                    aria-hidden="true"
                  >
                    &#9829;
                  </span>
                ))}
            </div>

            {/* Pop-in Dialogue Speech Bubble */}
            {currentScene.dialogue && sceneProgress > 0.08 && (
              <div
                key={`bubble-${currentScene.id}`}
                className="animate-pop-in absolute right-4 top-4 max-w-xs rounded-[20px] bg-white px-4 py-3 text-[#33261A] shadow-xl sm:right-8 sm:top-6 sm:max-w-sm"
              >
                <p className="text-[12px] font-extrabold text-[#6C4CF1]">
                  {currentScene.speaker || story.mainCharacter}
                </p>
                <p className="mt-0.5 text-[15px] font-bold leading-snug sm:text-[16px]">
                  &ldquo;{currentScene.dialogue}&rdquo;
                </p>
              </div>
            )}

            {/* Active Watermark Overlay (clear of subtitles & face) */}
            {watermarkSettings?.enabled && watermarkSettings.text.trim() && (
              <div
                className={`pointer-events-none absolute z-20 max-w-[65%] truncate font-extrabold ${getWatermarkPositionClasses(
                  watermarkSettings.position,
                  showSubtitle && watermarkSettings.position.startsWith("bottom")
                )} ${getWatermarkFontClass(watermarkSettings.size)} ${
                  watermarkSettings.showBackground
                    ? watermarkSettings.color === "black"
                      ? "rounded-full bg-white/75"
                      : "rounded-full bg-[#18112A]/65"
                    : ""
                }`}
                style={{
                  color: getWatermarkTextHex(watermarkSettings.color),
                  opacity: watermarkSettings.opacity / 100,
                  textShadow: watermarkSettings.showBackground
                    ? undefined
                    : watermarkSettings.color === "black"
                    ? "0 1px 4px rgba(255,255,255,0.75)"
                    : "0 1px 4px rgba(0,0,0,0.75)",
                }}
              >
                {watermarkSettings.text}
              </div>
            )}

            {/* Bottom Contrast Scrim + Karaoke Yellow Subtitles */}
            {showSubtitle && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-5 pb-6 pt-16 text-center">
                <p className="mx-auto max-w-3xl text-[18px] font-extrabold leading-relaxed sm:text-[23px]">
                  {words.map((word, idx) => (
                    <span
                      key={`${currentScene.id}-w-${idx}`}
                      className={`mr-1.5 inline-block transition-colors duration-150 ${
                        idx === activeWordIdx ? "text-[#FFC93D] scale-105" : "text-white"
                      }`}
                    >
                      {word}
                    </span>
                  ))}
                </p>
              </div>
            )}
          </>
        ) : (
          /* Moral Ending Screen */
          <div className="flex h-full flex-col items-center justify-center bg-gradient-to-b from-[#6C4CF1] to-[#1B266B] px-6 text-center">
            <p className="text-[14px] font-bold text-[#FFC93D]">Pesan Moral Cerita</p>
            <h2 className="mt-3 max-w-2xl font-display text-[26px] font-bold leading-snug sm:text-[34px]">
              &ldquo;{story.moralMessage}&rdquo;
            </h2>
            <p className="mt-3 text-[15px] text-white/80">
              Terima kasih sudah menonton {story.title}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleRestart}
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-white px-6 text-[16px] font-bold text-[#6C4CF1]"
              >
                <RotateCcw className="h-5 w-5" />
                <span>Putar Lagi</span>
              </button>
              <button
                type="button"
                onClick={() => onShare(story)}
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[16px] font-bold text-white"
              >
                <Share2 className="h-5 w-5" />
                <span>Bagikan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateNew();
                }}
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-white/30 bg-white/10 px-6 text-[16px] font-bold text-white"
              >
                <Sparkles className="h-5 w-5" />
                <span>Buat Cerita Baru</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="bg-[#150F29] px-4 py-3 sm:px-6">
        {/* Timeline Scrubber */}
        <div className="mb-2.5 flex items-center gap-3">
          <div className="relative h-2.5 flex-1 cursor-pointer overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-[#FFC93D] transition-all duration-100"
              style={{ width: `${isEnded ? 100 : overallPercent}%` }}
            />
          </div>
          <span className="text-[13px] font-bold text-white/85 tabular-nums">
            {sceneIdx + 1}/{story.scenes.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleJump(sceneIdx - 1)}
              disabled={sceneIdx === 0}
              className="flex h-12 min-w-[48px] items-center justify-center rounded-[14px] bg-white/10 px-3 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Adegan sebelumnya"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (isEnded) handleRestart();
                else setIsPlaying((v) => !v);
              }}
              className="flex h-12 items-center justify-center gap-2 rounded-[14px] bg-[#FF8A3D] px-5 text-[15px] font-bold text-white hover:bg-[#EA7121]"
            >
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current" />}
              <span>{isPlaying ? "Jeda" : "Putar"}</span>
            </button>
            <button
              type="button"
              onClick={() => handleJump(sceneIdx + 1)}
              disabled={sceneIdx >= story.scenes.length - 1}
              className="flex h-12 min-w-[48px] items-center justify-center rounded-[14px] bg-white/10 px-3 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Adegan berikutnya"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowSubtitle((v) => !v)}
              className={`flex h-12 items-center justify-center gap-1.5 rounded-[14px] px-3 text-[13px] font-bold ${
                showSubtitle ? "bg-[#FFC93D] text-[#33261A]" : "bg-white/10 text-white"
              }`}
            >
              <Captions className="h-5 w-5" />
              <span className="hidden sm:inline">{showSubtitle ? "Subtitle Hidup" : "Subtitle Mati"}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((v) => !v)}
              className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-white/10 text-white hover:bg-white/20"
              aria-label="Suara"
            >
              {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="flex h-12 items-center justify-center gap-1.5 rounded-[14px] bg-white/10 px-3 text-[13px] font-bold text-white hover:bg-white/20"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="hidden sm:inline">Ulangi</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
