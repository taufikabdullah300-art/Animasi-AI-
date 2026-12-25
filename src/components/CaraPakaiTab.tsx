import React, { useState } from "react";
import { ChevronDown, ChevronUp, FolderTree } from "lucide-react";
import {
  DURATION_OPTIONS,
  SCENE_ROLE_BREAKDOWNS,
  calculateStoryPlan,
  formatIndonesianNumber,
} from "../lib/constants";

const STEPS = [
  { num: 1, title: "Pilih Master Folder", desc: "Tentukan folder utama (bawaan: DongengMiko) supaya semua subfolder cerita tersimpan rapi." },
  { num: 2, title: "Tulis judul atau ide cerita", desc: "Tulis bebas apa saja yang disukai anak, misalnya kucing jujur atau robot baik hati." },
  { num: 3, title: "Upload foto Miko / karakter", desc: "Unggah foto karakter sendiri atau tekan Pakai Miko Bawaan agar tokohnya selalu konsisten." },
  { num: 4, title: "Pilih umur dan durasi", desc: "Sesuaikan bahasa usia anak dan durasi mulai 30 detik sampai 20 menit." },
  { num: 5, title: "Atur watermark", desc: "Buka tab Watermark untuk mengubah teks (bawaan DongengMiko), posisi, ukuran, warna, dan transparansi." },
  { num: 6, title: "Tekan BUAT ANIMASI", desc: "AI menulis cerita, memecah adegan, menggambar storyboard, membuat suara narator, subtitle, dan memasang watermark." },
  { num: 7, title: "Putar atau bagikan MP4", desc: "Tonton layar penuh, simpan paket subfolder ke Master Folder, atau bagikan ke WhatsApp, Instagram, Facebook, dan YouTube." },
];

export function CaraPakaiTab() {
  const [calcSec, setCalcSec] = useState<number>(30);
  const [openSceneCount, setOpenSceneCount] = useState<number | null>(6);

  const plan = calculateStoryPlan(calcSec);

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-8">
      <div>
        <h1 className="font-display text-[24px] sm:text-[26px] font-bold text-[#33261A]">
          Cara Pakai
        </h1>
        <p className="text-[15px] text-[#6E5D4E]">
          7 langkah sederhana membuat dongeng animasi dari nol sampai siap dibagikan.
        </p>
      </div>

      {/* 7 Langkah Bergambar */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <h2 className="mb-3 font-display text-[20px] font-bold text-[#33261A]">
          7 Langkah Mudah
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((st) => (
            <div
              key={st.num}
              className="flex flex-col rounded-[16px] bg-[#FFF8EC] p-4 border border-[#33261A]/8"
            >
              <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-[#6C4CF1] font-display text-[17px] font-bold text-white tabular-nums">
                {st.num}
              </span>
              <h3 className="text-[15px] font-bold text-[#33261A] leading-snug">{st.title}</h3>
              <p className="mt-1 text-[13px] text-[#6E5D4E] leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Isi 1 adegan */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Apa Saja Isi 1 Adegan?
        </h2>
        <p className="mt-2 text-[15px] text-[#33261A] leading-relaxed">
          Setiap 1 adegan berisi{" "}
          <span className="font-bold text-[#6C4CF1]">1 gambar storyboard</span>,{" "}
          <span className="font-bold">narasi cerita</span>,{" "}
          <span className="font-bold">dialog tokoh</span> dalam balon kata,{" "}
          <span className="font-bold">subtitle otomatis</span> yang menyala kuning mengikuti ucapan,{" "}
          <span className="font-bold">musik latar lembut</span>, dan{" "}
          <span className="font-bold text-[#FF8A3D]">watermark</span> yang ikut menempel saat diekspor ke MP4 dan JPG.
        </p>
      </section>

      {/* Diagram Subfolder Master Folder */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <div className="flex items-center gap-2">
          <FolderTree className="h-5 w-5 shrink-0 text-[#2FA8FF]" />
          <h2 className="font-display text-[20px] font-bold text-[#33261A]">
            Struktur Master Folder
          </h2>
        </div>
        <p className="mt-1.5 text-[13px] text-[#6E5D4E]">
          Setiap cerita baru otomatis membuat subfolder unik dengan format tanggal, judul, dan durasi (jika sama ditambah _2, _3).
        </p>
        <div className="mt-3 rounded-[14px] bg-[#FFF8EC] p-3.5 text-[12.5px] sm:text-[13px] font-semibold text-[#33261A] leading-relaxed border border-[#33261A]/10 break-words">
          <p className="font-bold text-[#6C4CF1]">DongengMiko/</p>
          <p className="pl-3 font-bold">2026-12-25_Miko-Mengembalikan-Uang_30-detik/</p>
          <p className="pl-6">Miko-Mengembalikan-Uang.mp4 <span className="text-[#6E5D4E]">(video utama ber-watermark)</span></p>
          <p className="pl-6">sampul.jpg <span className="text-[#6E5D4E]">(ber-watermark)</span></p>
          <p className="pl-6">karakter-acuan.jpg</p>
          <p className="pl-6">cerita.pdf · cerita.txt · subtitle.srt</p>
          <p className="pl-6">audio-narator.wav</p>
          <p className="pl-6 font-bold text-[#2FA8FF]">gambar-adegan/</p>
          <p className="pl-9">adegan-01.jpg, adegan-02.jpg, ... <span className="text-[#6E5D4E]">(ber-watermark)</span></p>
        </div>
      </section>

      {/* Kalkulator Skema Interaktif */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Kalkulator Skema Interaktif
        </h2>
        <p className="mt-1 text-[13px] text-[#6E5D4E]">
          Pilih durasi video untuk melihat perkiraan adegan, kata, gambar AI, dan ukuran file.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {DURATION_OPTIONS.map((d) => {
            const active = calcSec === d.seconds;
            return (
              <button
                key={d.seconds}
                type="button"
                onClick={() => setCalcSec(d.seconds)}
                className={`min-h-[48px] flex-1 min-w-[88px] rounded-[14px] px-3 text-[14px] font-bold whitespace-nowrap transition tabular-nums ${
                  active
                    ? "bg-[#6C4CF1] text-white"
                    : "bg-[#FFF8EC] text-[#33261A] hover:bg-[#FFF1B8]"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[16px] bg-[#FFF1B8]/65 p-3 text-center">
            <p className="font-display text-[24px] font-bold text-[#33261A] tabular-nums">
              {plan.sceneCount}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Adegan</p>
          </div>
          <div className="rounded-[16px] bg-[#6C4CF1]/10 p-3 text-center">
            <p className="font-display text-[24px] font-bold text-[#6C4CF1] tabular-nums">
              {formatIndonesianNumber(plan.wordCount)}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Kata</p>
          </div>
          <div className="rounded-[16px] bg-[#2FA8FF]/12 p-3 text-center">
            <p className="font-display text-[24px] font-bold text-[#1474BD] tabular-nums">
              {plan.aiImagesCount}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Gambar AI</p>
          </div>
          <div className="rounded-[16px] bg-[#FF8A3D]/15 p-3 text-center">
            <p className="font-display text-[24px] font-bold text-[#C85A11] tabular-nums">
              ~{plan.estimatedSizeMb} MB
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Ukuran</p>
          </div>
        </div>
      </section>

      {/* Tabel Rumus Skema Durasi (muat di layar 320px–430px TANPA geser samping!) */}
      <section className="overflow-hidden rounded-[20px] bg-white shadow-sm border border-[#33261A]/10">
        <div className="p-4 sm:p-5 pb-3">
          <h2 className="font-display text-[20px] font-bold text-[#33261A]">
            Tabel Rumus Durasi &amp; Adegan
          </h2>
          <p className="mt-1 text-[13px] text-[#6E5D4E]">
            Kata = durasi detik × 2,2. Gambar = jumlah adegan + 2 (acuan karakter &amp; sampul).
          </p>
        </div>
        <div className="w-full px-3 pb-4 sm:px-5">
          <table className="w-full table-fixed border-collapse text-left text-[11.5px] min-[360px]:text-[12.5px] sm:text-[14px]">
            <thead>
              <tr className="bg-[#FFF8EC] text-[#33261A] border-y border-[#33261A]/10">
                <th className="w-[24%] px-1.5 py-2.5 sm:px-3 font-bold">Durasi</th>
                <th className="w-[17%] px-1 py-2.5 sm:px-3 font-bold text-center">Per<br className="sm:hidden" />Adg</th>
                <th className="w-[19%] px-1 py-2.5 sm:px-3 font-bold text-center">Adegan</th>
                <th className="w-[21%] px-1 py-2.5 sm:px-3 font-bold text-center">Kata</th>
                <th className="w-[19%] px-1 py-2.5 sm:px-3 font-bold text-center">Gambar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#33261A]/8 tabular-nums">
              {DURATION_OPTIONS.map((d) => {
                const p = calculateStoryPlan(d.seconds);
                const shortLabel = p.label.replace(" detik", " dtk").replace(" menit", " mnt");
                return (
                  <tr key={d.seconds} className="hover:bg-[#FFF8EC]/50">
                    <td className="px-1.5 py-2.5 sm:px-3 font-bold text-[#6C4CF1]">
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{p.label}</span>
                    </td>
                    <td className="px-1 py-2.5 sm:px-3 text-center">{p.sceneDurationSec}d</td>
                    <td className="px-1 py-2.5 sm:px-3 text-center font-bold">{p.sceneCount}</td>
                    <td className="px-1 py-2.5 sm:px-3 text-center">{formatIndonesianNumber(p.wordCount)}</td>
                    <td className="px-1 py-2.5 sm:px-3 text-center">{p.aiImagesCount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Accordion Fungsi Adegan 6, 12, 23, 38, 60, 120 */}
      <section className="rounded-[20px] bg-white p-4 sm:p-5 shadow-sm border border-[#33261A]/10">
        <h2 className="mb-3 font-display text-[20px] font-bold text-[#33261A]">
          Susunan Fungsi Adegan (Buka / Tutup)
        </h2>
        <div className="space-y-2.5">
          {SCENE_ROLE_BREAKDOWNS.map((group) => {
            const isOpen = openSceneCount === group.sceneCount;
            return (
              <div
                key={group.sceneCount}
                className="overflow-hidden rounded-[16px] border border-[#33261A]/12"
              >
                <button
                  type="button"
                  onClick={() => setOpenSceneCount(isOpen ? null : group.sceneCount)}
                  className="flex min-h-[54px] w-full items-center justify-between gap-2 bg-[#FFF8EC]/70 px-4 text-left text-[15px] font-bold text-[#33261A]"
                >
                  <span className="tabular-nums">
                    {group.sceneCount} adegan ({group.durationLabel})
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-5 w-5 shrink-0 text-[#6C4CF1]" />
                  ) : (
                    <ChevronDown className="h-5 w-5 shrink-0 text-[#6E5D4E]" />
                  )}
                </button>
                {isOpen && (
                  <div className="divide-y divide-[#33261A]/8 bg-white px-4 py-2">
                    {group.items.map((item) => (
                      <div key={item.role} className="py-2.5">
                        <p className="text-[14px] font-bold text-[#6C4CF1]">
                          {item.range} · {item.role}
                        </p>
                        <p className="text-[13px] text-[#6E5D4E]">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
