import React, { useEffect, useState } from "react";
import { CheckCircle2, RotateCcw, Save, Stamp } from "lucide-react";
import { WatermarkSettings } from "../types";
import { MIKO_IMAGES } from "../lib/constants";
import {
  DEFAULT_WATERMARK_SETTINGS,
  WATERMARK_COLORS,
  WATERMARK_POSITIONS,
  WATERMARK_SIZES,
  getWatermarkFontClass,
  getWatermarkPositionClasses,
  getWatermarkTextHex,
} from "../lib/watermark";

interface WatermarkTabProps {
  settings: WatermarkSettings;
  onSave: (next: WatermarkSettings) => void;
}

export function WatermarkTab({ settings, onSave }: WatermarkTabProps) {
  const [draft, setDraft] = useState<WatermarkSettings>(settings);
  const [savedNotice, setSavedNotice] = useState("");

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = () => {
    const clean: WatermarkSettings = {
      ...draft,
      text: draft.text.trim() || DEFAULT_WATERMARK_SETTINGS.text,
      opacity: Math.max(20, Math.min(100, Math.round(draft.opacity))),
    };
    setDraft(clean);
    onSave(clean);
    setSavedNotice(
      clean.enabled
        ? `Watermark "${clean.text}" berhasil disimpan dan otomatis terpasang di video MP4 serta gambar cerita berikutnya.`
        : "Watermark dinonaktifkan untuk video MP4 dan gambar cerita berikutnya."
    );
  };

  const handleReset = () => {
    const reset = { ...DEFAULT_WATERMARK_SETTINGS };
    setDraft(reset);
    onSave(reset);
    setSavedNotice("Watermark dikembalikan ke bawaan: DongengMiko.");
  };

  const previewText = draft.text.trim() || DEFAULT_WATERMARK_SETTINGS.text;
  const previewTextColor = getWatermarkTextHex(draft.color);
  const previewBgClass = draft.showBackground
    ? draft.color === "black"
      ? "bg-white/75 rounded-full"
      : "bg-[#18112A]/65 rounded-full"
    : "";

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-8">
      <div>
        <h1 className="font-display text-[24px] sm:text-[26px] font-bold leading-tight text-[#33261A]">
          Watermark
        </h1>
        <p className="mt-1 text-[15px] text-[#6E5D4E]">
          Pasang tanda nama permanen di video MP4, sampul, dan gambar adegan. Foto asli tetap tersimpan bersih di aplikasi.
        </p>
      </div>

      {/* Live Preview */}
      <section className="overflow-hidden rounded-[20px] bg-white p-4 shadow-sm border border-[#33261A]/10">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Stamp className="h-5 w-5 shrink-0 text-[#6C4CF1]" />
            <h2 className="truncate font-display text-[18px] font-bold text-[#33261A]">
              Pratinjau Langsung (16:9)
            </h2>
          </div>
          <span className="shrink-0 text-[13px] font-bold text-[#6C4CF1] tabular-nums">
            {draft.enabled ? `${draft.opacity}%` : "Mati"}
          </span>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-[16px] bg-[#1B1433]">
          <img
            src={MIKO_IMAGES.scene1}
            alt="Pratinjau watermark pada gambar Miko"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />

          {/* Simulated subtitle safe bar so user sees watermark stays clear */}
          <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-center">
            <div className="max-w-[92%] rounded-[10px] bg-black/65 px-3 py-1.5 text-center text-[12px] sm:text-[13px] font-bold text-white">
              Contoh subtitle: Miko melihat dompet kecil di jalan.
            </div>
          </div>

          {draft.enabled && (
            <div
              className={`pointer-events-none absolute z-10 max-w-[78%] truncate font-extrabold transition-all ${getWatermarkPositionClasses(
                draft.position,
                draft.position.startsWith("bottom")
              )} ${getWatermarkFontClass(draft.size, true)} ${previewBgClass}`}
              style={{
                color: previewTextColor,
                opacity: draft.opacity / 100,
                bottom:
                  draft.position.startsWith("bottom") ? "48px" : undefined,
                textShadow: draft.showBackground
                  ? undefined
                  : draft.color === "black"
                  ? "0 1px 4px rgba(255,255,255,0.75)"
                  : "0 1px 4px rgba(0,0,0,0.75)",
              }}
            >
              {previewText}
            </div>
          )}
        </div>
        <p className="mt-2 text-[13px] text-[#6E5D4E]">
          Posisi bawah otomatis naik sedikit di atas subtitle agar tidak saling menutupi teks cerita atau wajah tokoh.
        </p>
      </section>

      {savedNotice && (
        <div className="flex items-start gap-2.5 rounded-[16px] border border-emerald-200 bg-emerald-50 p-3.5 text-[14px] font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Settings Card */}
      <section className="space-y-5 rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        {/* Enable/disable */}
        <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#FFF8EC] px-4 py-3 border border-[#33261A]/10">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#33261A]">Aktifkan Watermark</p>
            <p className="text-[13px] text-[#6E5D4E]">
              Tempel otomatis pada ekspor MP4 dan file JPG cerita.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => {
              setDraft({ ...draft, enabled: e.target.checked });
              setSavedNotice("");
            }}
            className="h-6 w-6 shrink-0 accent-[#6C4CF1]"
          />
        </label>

        {/* Text input */}
        <div>
          <label
            htmlFor="watermark-text-input"
            className="mb-2 block font-display text-[17px] font-bold text-[#33261A]"
          >
            Teks Watermark
          </label>
          <input
            id="watermark-text-input"
            type="text"
            maxLength={32}
            value={draft.text}
            onChange={(e) => {
              setDraft({ ...draft, text: e.target.value });
              setSavedNotice("");
            }}
            placeholder="DongengMiko"
            className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] font-bold text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
          />
          <p className="mt-1 text-[13px] text-[#6E5D4E]">
            Bawaan: DongengMiko. Maksimal 32 huruf agar tetap rapi di layar HP.
          </p>
        </div>

        {/* Position FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Posisi</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_POSITIONS.map((pos) => {
              const active = draft.position === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, position: pos.id });
                    setSavedNotice("");
                  }}
                  className={`min-h-[48px] rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#6C4CF1] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  {pos.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Size FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Ukuran Tulisan</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_SIZES.map((sz) => {
              const active = draft.size === sz.id;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, size: sz.id });
                    setSavedNotice("");
                  }}
                  className={`min-h-[48px] flex-1 min-w-[90px] rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-[#2FA8FF] text-white shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border border-[#33261A]/10 hover:bg-[#2FA8FF]/15"
                  }`}
                >
                  {sz.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Opacity Slider */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="watermark-opacity-slider"
              className="font-display text-[17px] font-bold text-[#33261A]"
            >
              Transparansi
            </label>
            <span className="text-[15px] font-bold text-[#6C4CF1] tabular-nums">
              {draft.opacity}%
            </span>
          </div>
          <input
            id="watermark-opacity-slider"
            type="range"
            min={20}
            max={100}
            step={5}
            value={draft.opacity}
            onChange={(e) => {
              setDraft({ ...draft, opacity: Number(e.target.value) });
              setSavedNotice("");
            }}
            className="h-3 w-full cursor-pointer accent-[#6C4CF1]"
          />
          <div className="mt-1 flex justify-between text-[13px] font-semibold text-[#6E5D4E] tabular-nums">
            <span>20% (Halus)</span>
            <span>60% (Bawaan)</span>
            <span>100% (Pekat)</span>
          </div>
        </div>

        {/* Color FlowRow */}
        <div>
          <p className="mb-2 font-display text-[17px] font-bold text-[#33261A]">Warna Tulisan</p>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_COLORS.map((col) => {
              const active = draft.color === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...draft, color: col.id });
                    setSavedNotice("");
                  }}
                  className={`flex min-h-[48px] flex-1 min-w-[96px] items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-bold whitespace-nowrap transition border ${
                    active
                      ? "bg-[#6C4CF1] text-white border-[#6C4CF1] shadow-xs"
                      : "bg-[#FFF8EC] text-[#33261A] border-[#33261A]/10 hover:bg-[#FFF1B8]"
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-[#33261A]/25"
                    style={{ backgroundColor: col.hex }}
                  />
                  <span>{col.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Background pill toggle */}
        <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#FFF8EC] px-4 py-3 border border-[#33261A]/10">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#33261A]">Latar Belakang Transparan</p>
            <p className="text-[13px] text-[#6E5D4E]">
              Memberi kotak membulat lembut agar tulisan mudah terbaca di gambar terang atau gelap.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.showBackground}
            onChange={(e) => {
              setDraft({ ...draft, showBackground: e.target.checked });
              setSavedNotice("");
            }}
            className="h-6 w-6 shrink-0 accent-[#6C4CF1]"
          />
        </label>

        {/* Actions */}
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleSave}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-5 text-[16px] font-bold text-white shadow-sm hover:bg-[#EA7121]"
          >
            <Save className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">Simpan</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] border border-[#6C4CF1]/25 bg-white px-4 text-[14px] sm:text-[15px] font-bold text-[#6C4CF1] hover:bg-[#FFF8EC]"
          >
            <RotateCcw className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">Kembalikan ke DongengMiko</span>
          </button>
        </div>
      </section>
    </div>
  );
}
