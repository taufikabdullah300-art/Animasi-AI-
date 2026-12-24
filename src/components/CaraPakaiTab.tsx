import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  DURATION_OPTIONS,
  SCENE_ROLE_BREAKDOWNS,
  calculateStoryPlan,
  formatIndonesianNumber,
} from "../lib/constants";

const STEPS = [
  { num: 1, title: "Tulis judul atau ide cerita", desc: "Tulis bebas apa saja yang disukai anak, misalnya tentang kucing jujur atau robot baik hati." },
  { num: 2, title: "Tulis karakter utama", desc: "Sebutkan ciri khas tokoh supaya wajah dan pakaiannya konsisten di semua gambar." },
  { num: 3, title: "Pilih umur dan durasi", desc: "Sesuaikan bahasa dengan usia anak dan pilih durasi mulai 30 detik hingga 20 menit." },
  { num: 4, title: "Tekan Buat Animasi", desc: "AI menulis cerita, memecah adegan, menggambar storyboard, membuat suara narator, dan subtitle." },
  { num: 5, title: "Putar atau bagikan", desc: "Tonton layar penuh offline, simpan semua file ke folder pilihan, atau bagikan ke WhatsApp, Instagram, Facebook, dan YouTube." },
];

export function CaraPakaiTab() {
  const [calcSec, setCalcSec] = useState<number>(30);
  const [openSceneCount, setOpenSceneCount] = useState<number | null>(6);

  const plan = calculateStoryPlan(calcSec);

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div>
        <h1 className="font-display text-[26px] font-bold text-[#33261A]">Cara Pakai</h1>
        <p className="text-[15px] text-[#6E5D4E]">
          Panduan sederhana membuat dongeng animasi dari nol sampai siap dibagikan.
        </p>
      </div>

      {/* 5 Langkah Bergambar */}
      <section className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
        <h2 className="mb-4 font-display text-[20px] font-bold text-[#33261A]">
          5 Langkah Mudah
        </h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((st) => (
            <div
              key={st.num}
              className="flex flex-col rounded-[16px] bg-[#FFF8EC] p-4 border border-[#33261A]/8"
            >
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#6C4CF1] font-display text-[18px] font-bold text-white tabular-nums">
                {st.num}
              </span>
              <h3 className="text-[15px] font-bold text-[#33261A] leading-snug">{st.title}</h3>
              <p className="mt-1.5 text-[13px] text-[#6E5D4E] leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Isi 1 adegan */}
      <section className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Apa Saja Isi 1 Adegan?
        </h2>
        <p className="mt-2 text-[15px] text-[#33261A] leading-relaxed">
          Setiap 1 adegan dalam video terdiri dari{" "}
          <span className="font-bold text-[#6C4CF1]">1 gambar storyboard</span>,{" "}
          <span className="font-bold">narasi cerita</span>,{" "}
          <span className="font-bold">dialog tokoh</span> dalam balon kata,{" "}
          <span className="font-bold">subtitle otomatis</span> yang menyala kuning mengikuti ucapan, dan{" "}
          <span className="font-bold">musik latar lembut</span> yang mengecil saat narator berbicara.
        </p>
      </section>

      {/* Kalkulator Skema Interaktif */}
      <section className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
        <h2 className="font-display text-[20px] font-bold text-[#33261A]">
          Kalkulator Skema Interaktif
        </h2>
        <p className="mt-1 text-[14px] text-[#6E5D4E]">
          Pilih durasi video untuk melihat perkiraan jumlah adegan, kata, gambar AI, dan ukuran file.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {DURATION_OPTIONS.map((d) => {
            const active = calcSec === d.seconds;
            return (
              <button
                key={d.seconds}
                type="button"
                onClick={() => setCalcSec(d.seconds)}
                className={`min-h-[52px] rounded-[14px] text-[14px] font-bold transition tabular-nums ${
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

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[16px] bg-[#FFF1B8]/65 p-4 text-center">
            <p className="font-display text-[26px] font-bold text-[#33261A] tabular-nums">
              {plan.sceneCount}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Jumlah Adegan</p>
          </div>
          <div className="rounded-[16px] bg-[#6C4CF1]/10 p-4 text-center">
            <p className="font-display text-[26px] font-bold text-[#6C4CF1] tabular-nums">
              {formatIndonesianNumber(plan.wordCount)}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Kata Narasi</p>
          </div>
          <div className="rounded-[16px] bg-[#2FA8FF]/12 p-4 text-center">
            <p className="font-display text-[26px] font-bold text-[#1474BD] tabular-nums">
              {plan.aiImagesCount}
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Gambar Dibuat AI</p>
          </div>
          <div className="rounded-[16px] bg-[#FF8A3D]/15 p-4 text-center">
            <p className="font-display text-[26px] font-bold text-[#C85A11] tabular-nums">
              ~{plan.estimatedSizeMb} MB
            </p>
            <p className="text-[13px] font-bold text-[#5C4B3B]">Perkiraan Ukuran</p>
          </div>
        </div>
      </section>

      {/* Tabel Rumus Skema Durasi */}
      <section className="overflow-hidden rounded-[20px] bg-white shadow-sm border border-[#33261A]/10">
        <div className="p-6 pb-3">
          <h2 className="font-display text-[20px] font-bold text-[#33261A]">
            Tabel Rumus Durasi &amp; Adegan
          </h2>
          <p className="mt-1 text-[13px] text-[#6E5D4E]">
            Rumus: Jumlah adegan = durasi detik ÷ lama 1 adegan (dibulatkan ke atas). Kata = durasi detik × 2,2. Gambar AI = jumlah adegan + 2 (acuan karakter &amp; sampul).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="bg-[#FFF8EC] text-[#33261A] border-y border-[#33261A]/10">
                <th className="px-5 py-3 font-bold">Durasi</th>
                <th className="px-5 py-3 font-bold">1 Adegan</th>
                <th className="px-5 py-3 font-bold">Jumlah Adegan</th>
                <th className="px-5 py-3 font-bold">Kata Narasi</th>
                <th className="px-5 py-3 font-bold">Gambar AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#33261A]/8 tabular-nums">
              {DURATION_OPTIONS.map((d) => {
                const p = calculateStoryPlan(d.seconds);
                return (
                  <tr key={d.seconds} className="hover:bg-[#FFF8EC]/50">
                    <td className="px-5 py-3 font-bold text-[#6C4CF1]">{p.label}</td>
                    <td className="px-5 py-3">{p.sceneDurationSec} detik</td>
                    <td className="px-5 py-3 font-bold">{p.sceneCount} adegan</td>
                    <td className="px-5 py-3">{formatIndonesianNumber(p.wordCount)} kata</td>
                    <td className="px-5 py-3">{p.aiImagesCount} gambar</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Accordion Fungsi Adegan 6, 12, 23, 38, 60, 120 */}
      <section className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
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
                  className="flex min-h-[56px] w-full items-center justify-between bg-[#FFF8EC]/70 px-4 text-left font-bold text-[#33261A]"
                >
                  <span className="tabular-nums">
                    {group.sceneCount} adegan ({group.durationLabel})
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-5 w-5 text-[#6C4CF1]" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-[#6E5D4E]" />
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
