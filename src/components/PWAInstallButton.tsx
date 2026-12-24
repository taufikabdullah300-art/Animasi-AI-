import React, { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, Smartphone, WifiOff, X } from "lucide-react";
import { isNativeAndroid } from "../lib/nativeBridge";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const SHARED_APP_URL =
  "https://ais-pre-kwjoqvx3uths3zxnuzyc2y-988755227097.asia-northeast1.run.app";

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const appUrl =
    typeof window !== "undefined" && window.location.origin.startsWith("https://")
      ? window.location.origin
      : SHARED_APP_URL;

  const pwabuilderUrl = `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(
    SHARED_APP_URL
  )}`;

  const handleInstallDirect = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        setDeferredPrompt(null);
        setShowModal(false);
      }
      return;
    }
    setShowModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(SHARED_APP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  if (isInstalled || isNativeAndroid()) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleInstallDirect}
        className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#FF8A3D] px-3.5 text-[13px] font-bold text-white shadow-xs hover:bg-[#EA7121] whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" />
        <span className="hidden sm:inline">Pasang / APK</span>
        <span className="sm:hidden">APK</span>
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#6C4CF1]/10 text-[#6C4CF1]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <h3 className="font-display text-[20px] font-bold text-[#33261A]">
                  Pasang di HP / Buat APK
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              {deferredPrompt ? (
                <button
                  type="button"
                  onClick={handleInstallDirect}
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-4 text-[15px] font-bold text-white hover:bg-[#5436D6]"
                >
                  <Download className="h-5 w-5" />
                  <span>Pasang Aplikasi Sekarang</span>
                </button>
              ) : (
                <div className="rounded-[14px] bg-[#FFF8EC] p-3.5 text-[14px] text-[#33261A] border border-[#33261A]/10">
                  <p className="font-bold">Cara pasang langsung di HP:</p>
                  <p className="mt-1 text-[13px] text-[#5C4B3B] leading-relaxed">
                    {isIOS
                      ? "Ketuk tombol Bagikan di Safari, lalu pilih Tambah ke Layar Utama."
                      : "Buka link aplikasi di Chrome Android, lalu ketuk menu titik tiga dan pilih Instal aplikasi."}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[13px] font-bold text-[#6E5D4E]">Link Aplikasi Publik (untuk APK):</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={SHARED_APP_URL}
                    className="h-[46px] flex-1 rounded-[12px] border border-[#33261A]/15 bg-[#FFF8EC]/60 px-3 text-[12px] text-[#33261A]"
                    aria-label="Link aplikasi"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="flex h-[46px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[#6C4CF1] px-3.5 text-[13px] font-bold text-white hover:bg-[#5436D6]"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copied ? "Tersalin" : "Salin"}</span>
                  </button>
                </div>
                <p className="text-[12px] text-[#6E5D4E]">
                  Aktif saat ini: {appUrl}
                </p>
              </div>

              <a
                href={pwabuilderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-4 text-[15px] font-bold text-white hover:bg-[#EA7121]"
              >
                <ExternalLink className="h-5 w-5" />
                <span>Buka PWABuilder &amp; Unduh APK</span>
              </a>

              <p className="text-center text-[12px] text-[#6E5D4E]">
                Pastikan aplikasi sudah di-Publish dulu agar PWABuilder bisa membuat file APK Android Anda.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (online) return null;

  return (
    <div className="fixed bottom-[82px] left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-center gap-2 rounded-[14px] bg-amber-600 px-4 py-2.5 text-[13px] font-bold text-white shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Mode Offline — Cerita tersimpan tetap bisa diputar.</span>
    </div>
  );
}
