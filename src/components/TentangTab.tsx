import React from "react";
import { ArrowRight, Play, Sparkles } from "lucide-react";
import { APP_ICON_URL, SAMPLE_STORY_MIKO } from "../lib/constants";

interface TentangTabProps {
  onTryExample: () => void;
  onPlaySample: () => void;
}

export function TentangTab({ onTryExample, onPlaySample }: TentangTabProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Hero identitas */}
      <section className="flex flex-col items-center rounded-[20px] bg-gradient-to-br from-[#6C4CF1] to-[#2B378F] px-6 py-10 text-center text-white shadow-md">
        <div className="mb-5 h-24 w-24 overflow-hidden rounded-[22px] shadow-xl ring-4 ring-white/25">
          <img
            src={APP_ICON_URL}
            alt="Logo Dongeng Animasi AI"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
        <h1 className="font-display text-[28px] font-bold leading-tight sm:text-[34px]">
          Tulis judulnya, AI yang membuatkan cerita dan animasinya.
        </h1>
        <p className="mt-3 max-w-2xl text-[16px] text-white/90 leading-relaxed">
          Dongeng Animasi AI membantu orang tua, guru, dan kreator membuat dongeng anak lengkap beserta video animasi buku cerita bergerak bersuara Bahasa Indonesia dan subtitle otomatis — langsung dari satu aplikasi.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onTryExample}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[16px] font-bold text-white shadow-md hover:bg-[#EA7121]"
          >
            <Sparkles className="h-5 w-5" />
            <span>Coba Contoh Ini</span>
          </button>
          <button
            type="button"
            onClick={onPlaySample}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-white/15 px-6 text-[16px] font-bold text-white hover:bg-white/25"
          >
            <Play className="h-5 w-5 fill-current" />
            <span>Putar Contoh Miko</span>
          </button>
        </div>
      </section>

      {/* Contohnya Begini — 3 Kotak Berurutan */}
      <section className="space-y-4">
        <h2 className="font-display text-[22px] font-bold text-[#33261A]">Contohnya Begini</h2>

        <div className="grid gap-4 md:grid-cols-2">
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
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Karakter</dt>
                <dd className="font-bold text-[#33261A]">Miko si kucing oranye</dd>
              </div>
              <div>
                <dt className="text-[13px] font-bold text-[#6E5D4E]">Durasi</dt>
                <dd className="font-bold text-[#33261A]">30 detik</dd>
              </div>
            </dl>
          </div>

          {/* Kotak 2: PROSES */}
          <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
            <p className="text-[13px] font-bold text-[#2FA8FF]">Kotak 2 · PROSES</p>
            <p className="mt-3 text-[15px] leading-relaxed text-[#33261A]">
              AI menulis cerita anak yang aman, membagi otomatis menjadi{" "}
              <span className="font-bold">6 adegan</span>, membuat 1 gambar acuan karakter agar wajah dan syal Miko konsisten, menggambar tiap adegan, lalu menyiapkan suara narator Bahasa Indonesia dan subtitle.
            </p>
          </div>
        </div>

        {/* Kotak 3: HASIL AKHIR (6 Gambar Storyboard Contoh) */}
        <div className="rounded-[20px] bg-white p-5 shadow-sm border border-[#33261A]/10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-bold text-[#FF8A3D]">Kotak 3 · HASIL AKHIR</p>
              <h3 className="font-display text-[20px] font-bold text-[#33261A]">
                6 Gambar Storyboard Contoh + Subtitle
              </h3>
            </div>
            <button
              type="button"
              onClick={onPlaySample}
              className="flex min-h-[48px] items-center gap-2 rounded-[14px] bg-[#6C4CF1] px-4 text-[14px] font-bold text-white"
            >
              <Play className="h-4 w-4 fill-current" />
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
                  <span className="absolute left-2 top-2 rounded-lg bg-black/65 px-2.5 py-1 text-[12px] font-bold text-[#FFC93D]">
                    Adegan {sc.sceneNumber} · {sc.role}
                  </span>
                </div>
                <figcaption className="p-3 text-[13px] leading-snug text-[#33261A]">
                  {sc.narration}
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="mt-5 rounded-[16px] bg-[#FFF8EC] p-4 border border-[#33261A]/10">
            <p className="text-[14px] font-bold text-[#33261A]">
              File yang otomatis dibuat dalam 1 folder cerita:
            </p>
            <p className="mt-1.5 text-[14px] text-[#6E5D4E]">
              Video animasi (MP4/WebM) · Cerita PDF · Cerita TXT · Semua gambar adegan JPG · Thumbnail sampul JPG · Subtitle SRT · Audio narator WAV
            </p>
          </div>
        </div>
      </section>

      {/* Hasilnya Bisa Untuk Apa */}
      <section className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Hasilnya Bisa Untuk Apa?
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            "Ditonton anak sebelum tidur",
            "Status WhatsApp",
            "Reels Instagram",
            "Video Facebook",
            "Video YouTube",
          ].map((use) => (
            <div
              key={use}
              className="flex min-h-[56px] items-center justify-center rounded-[14px] bg-[#FFF1B8]/65 px-3 py-2 text-center text-[14px] font-bold text-[#33261A]"
            >
              {use}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onTryExample}
          className="mt-6 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-6 text-[16px] font-bold text-white hover:bg-[#EA7121]"
        >
          <span>Coba Contoh Ini</span>
          <ArrowRight className="h-5 w-5" />
        </button>
      </section>

      {/* Versi & Keterangan */}
      <footer className="rounded-[20px] bg-white p-5 text-center text-[13px] text-[#6E5D4E] shadow-sm border border-[#33261A]/10 space-y-1.5">
        <p className="font-bold text-[#33261A]">Dongeng Animasi AI · Versi 1.0.0</p>
        <p className="text-[14px] font-bold text-[#6C4CF1]">Dibuat oleh Taufik Abdullah, 2026</p>
        <p>Dibuat untuk orang tua, guru, dan kreator cerita anak Indonesia.</p>
        <p>Semua hasil cerita, gambar, dan video disimpan lokal di folder pilihan pengguna.</p>
      </footer>
    </div>
  );
}
