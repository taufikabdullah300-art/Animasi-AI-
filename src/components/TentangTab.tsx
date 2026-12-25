import React from "react";
import { ArrowRight, Play, Sparkles } from "lucide-react";
import { FolderSettings, WatermarkSettings } from "../types";
import { APP_ICON_URL, SAMPLE_STORY_MIKO } from "../lib/constants";
import {
  DEFAULT_WATERMARK_SETTINGS,
  getWatermarkFontClass,
  getWatermarkPositionClasses,
  getWatermarkTextHex,
} from "../lib/watermark";

interface TentangTabProps {
  watermarkSettings?: WatermarkSettings;
  folderSettings?: FolderSettings;
  onTryExample: () => void;
  onPlaySample: () => void;
}

export function TentangTab({
  watermarkSettings,
  folderSettings,
  onTryExample,
  onPlaySample,
}: TentangTabProps) {
  const wm = watermarkSettings || DEFAULT_WATERMARK_SETTINGS;
  const masterFolder = folderSettings?.activeFolderPath || "DongengMiko";

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-8">
      {/* Hero identitas */}
      <section className="flex flex-col items-center rounded-[20px] bg-gradient-to-br from-[#6C4CF1] to-[#2B378F] px-5 py-8 text-center text-white shadow-md sm:px-8 sm:py-10">
        <div className="mb-4 h-24 w-24 overflow-hidden rounded-[22px] shadow-xl ring-4 ring-white/25">
          <img
            src={APP_ICON_URL}
            alt="Logo Dongeng Animasi AI"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
        <h1 className="font-display text-[24px] sm:text-[32px] font-bold leading-tight">
          Tulis judulnya, AI yang membuatkan cerita dan animasinya.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] sm:text-[16px] text-white/90 leading-relaxed">
          Dongeng Animasi AI membantu orang tua, guru, dan kreator membuat dongeng anak lengkap beserta video animasi MP4 bersuara Bahasa Indonesia, subtitle otomatis, dan watermark pribadi — dalam satu aplikasi.
        </p>
        <div className="mt-5 flex w-full max-w-md flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onTryExample}
            className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[15px] sm:text-[16px] font-bold text-white shadow-md hover:bg-[#EA7121]"
          >
            <Sparkles className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">Coba Contoh Ini</span>
          </button>
          <button
            type="button"
            onClick={onPlaySample}
            className="flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2 rounded-[16px] bg-white/15 px-6 text-[15px] sm:text-[16px] font-bold text-white hover:bg-white/25"
          >
            <Play className="h-5 w-5 fill-current shrink-0" />
            <span className="whitespace-nowrap">Putar Contoh Miko</span>
          </button>
        </div>
      </section>

      {/* Contohnya Begini — 3 Kotak Berurutan */}
      <section className="space-y-4">
        <h2 className="font-display text-[21px] sm:text-[22px] font-bold text-[#33261A]">
          Contohnya Begini
        </h2>

        <div className="grid gap-3 md:grid-cols-2">
          {/* Kotak 1: MASUKAN */}
          <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
            <p className="text-[13px] font-bold text-[#6C4CF1]">Kotak 1 · MASUKAN</p>
            <dl className="mt-3 space-y-2 text-[15px]">
              <div>
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Judul</dt>
                <dd className="font-bold text-[#33261A]">
                  Anak yang baik hati mengembalikan uang yang ditemukan di jalan
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Karakter &amp; Foto Acuan</dt>
                <dd className="font-bold text-[#33261A]">Miko si kucing oranye (foto upload / bawaan)</dd>
              </div>
              <div>
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Durasi</dt>
                <dd className="font-bold text-[#33261A]">30 detik</dd>
              </div>
              <div>
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Watermark &amp; Master Folder</dt>
                <dd className="font-bold text-[#33261A]">
                  Watermark: {wm.enabled ? wm.text : "Nonaktif"} · Folder: {masterFolder}
                </dd>
              </div>
            </dl>
          </div>

          {/* Kotak 2: PROSES */}
          <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
            <p className="text-[13px] font-bold text-[#2FA8FF]">Kotak 2 · PROSES</p>
            <p className="mt-3 text-[15px] leading-relaxed text-[#33261A]">
              AI menulis cerita anak yang aman, membagi otomatis menjadi{" "}
              <span className="font-bold">6 adegan</span>, menjaga wajah dan syal Miko tetap konsisten, menyiapkan suara narator Bahasa Indonesia, memasang{" "}
              <span className="font-bold">subtitle otomatis</span>, dan membakar permanen{" "}
              <span className="font-bold">watermark</span> ke video MP4 serta file gambar JPG.
            </p>
          </div>
        </div>

        {/* Kotak 3: HASIL AKHIR (6 Gambar Storyboard Contoh + Watermark) */}
        <div className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-bold text-[#FF8A3D]">Kotak 3 · HASIL AKHIR</p>
              <h3 className="font-display text-[19px] sm:text-[20px] font-bold text-[#33261A]">
                6 Gambar Storyboard + Subtitle + Watermark
              </h3>
            </div>
            <button
              type="button"
              onClick={onPlaySample}
              className="flex min-h-[48px] items-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current shrink-0" />
              <span>Tonton Animasi</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SAMPLE_STORY_MIKO.scenes.map((sc) => (
              <figure
                key={sc.id}
                className="overflow-hidden rounded-[16px] bg-[#FFF8EC] border border-[#33261A]/10"
              >
                <div className="relative aspect-video overflow-hidden">
                  <img
                    src={sc.imageUrl}
                    alt={`Adegan ${sc.sceneNumber}`}
                    className="h-full w-full object-cover"
                    style={{
                      objectPosition: sc.imageObjectPosition || "center",
                      transform: sc.imageScale ? `scale(${sc.imageScale})` : undefined,
                    }}
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute left-2 top-2 rounded-lg bg-black/65 px-2 py-0.5 text-[11px] font-bold text-[#FFC93D]">
                    Adegan {sc.sceneNumber} · {sc.role}
                  </span>
                  {wm.enabled && wm.text.trim() && (
                    <span
                      className={`pointer-events-none absolute max-w-[72%] truncate font-extrabold ${getWatermarkPositionClasses(
                        wm.position,
                        false
                      )} ${getWatermarkFontClass(wm.size, true)} ${
                        wm.showBackground
                          ? wm.color === "black"
                            ? "rounded-full bg-white/75"
                            : "rounded-full bg-[#18112A]/65"
                          : ""
                      }`}
                      style={{
                        color: getWatermarkTextHex(wm.color),
                        opacity: wm.opacity / 100,
                      }}
                    >
                      {wm.text}
                    </span>
                  )}
                </div>
                <figcaption className="p-3 text-[13px] leading-snug text-[#33261A]">
                  {sc.narration}
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="mt-4 rounded-[16px] bg-[#FFF8EC] p-4 border border-[#33261A]/10 text-[13px] leading-relaxed text-[#33261A]">
            <p className="font-bold text-[#6C4CF1]">{masterFolder}/</p>
            <p className="pl-3 font-bold">2026-12-25_Miko-Mengembalikan-Uang_30-detik/</p>
            <p className="pl-6">Miko-Mengembalikan-Uang.mp4 · sampul.jpg · karakter-acuan.jpg</p>
            <p className="pl-6">cerita.pdf · cerita.txt · subtitle.srt · audio-narator.wav</p>
            <p className="pl-6">gambar-adegan/ (adegan-01.jpg s/d adegan-06.jpg)</p>
          </div>
        </div>
      </section>

      {/* Hasilnya Bisa Untuk Apa */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Hasilnya Bisa Untuk Apa?
        </h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            "Ditonton anak sebelum tidur",
            "Status WhatsApp",
            "Reels Instagram",
            "Video Facebook",
            "Video YouTube",
          ].map((use) => (
            <div
              key={use}
              className="flex min-h-[54px] items-center justify-center rounded-[14px] bg-[#FFF1B8]/65 px-3 py-2 text-center text-[14px] font-bold text-[#33261A]"
            >
              {use}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onTryExample}
          className="mt-5 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[16px] font-bold text-white hover:bg-[#EA7121]"
        >
          <span className="whitespace-nowrap">Coba Contoh Ini</span>
          <ArrowRight className="h-5 w-5 shrink-0" />
        </button>
      </section>

      {/* Versi & Keterangan */}
      <footer className="rounded-[20px] bg-white p-5 text-center text-[13px] text-[#6E5D4E] shadow-sm border border-[#33261A]/10 space-y-1.5">
        <p className="font-bold text-[#33261A]">Dongeng Animasi AI · Versi 1.0.0</p>
        <p className="text-[14px] font-bold text-[#6C4CF1]">Dibuat oleh Taufik Abdullah, 2026</p>
        <p>Dibuat untuk orang tua, guru, dan kreator cerita anak Indonesia.</p>
        <p>Semua hasil cerita, gambar, dan video disimpan lokal di Master Folder pilihan pengguna.</p>
      </footer>
    </div>
  );
}
