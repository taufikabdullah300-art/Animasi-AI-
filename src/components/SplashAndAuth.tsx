import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { LocalAccount } from "../types";
import { APP_ICON_URL, SECURITY_QUESTIONS } from "../lib/constants";
import {
  generateSalt,
  hashSecretWithSalt,
  validateEmail,
  validateIndonesianPhone,
} from "../lib/crypto";
import {
  getLocalAccount,
  getLoginSecurity,
  saveLocalAccount,
  saveLoginSecurity,
  setSessionActive,
} from "../lib/storage";

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  useEffect(() => {
    const t = setTimeout(onDone, 950);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#6C4CF1] to-[#1B266B] px-6 text-center text-white">
      <div className="mb-6 h-28 w-28 overflow-hidden rounded-[28px] shadow-2xl ring-4 ring-white/25 animate-float-gentle">
        <img
          src={APP_ICON_URL}
          alt="Logo Dongeng Animasi AI"
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      <h1 className="font-display text-[28px] font-bold tracking-tight">Dongeng Animasi AI</h1>
      <p className="mt-2 max-w-xs text-[15px] text-white/85">
        Tulis judulnya, AI yang membuatkan cerita dan animasinya.
      </p>
    </div>
  );
}

interface AuthGateProps {
  onAuthenticated: (account: LocalAccount) => void;
}

type AuthStep = "login-default" | "setup-owner" | "login-owner" | "forgot-password";

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const existing = getLocalAccount();
  const [step, setStep] = useState<AuthStep>(
    existing?.defaultDisabled ? "login-owner" : "login-default"
  );

  // Login inputs
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  // Lockout countdown (5 failed attempts -> 60s lock)
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  // Setup owner inputs
  const [fullName, setFullName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [secQuestion, setSecQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [secAnswer, setSecAnswer] = useState("");

  // Forgot password inputs
  const [forgotAnswer, setForgotAnswer] = useState("");
  const [resetPass, setResetPass] = useState("");
  const [resetPassConfirm, setResetPassConfirm] = useState("");

  useEffect(() => {
    const syncLock = () => {
      const sec = getLoginSecurity();
      if (sec.lockoutUntil && sec.lockoutUntil > Date.now()) {
        setLockSecondsLeft(Math.ceil((sec.lockoutUntil - Date.now()) / 1000));
      } else {
        setLockSecondsLeft(0);
      }
    };
    syncLock();
    const timer = setInterval(syncLock, 500);
    return () => clearInterval(timer);
  }, []);

  const recordFailedAttempt = () => {
    const sec = getLoginSecurity();
    const next = sec.failedAttempts + 1;
    if (next >= 5) {
      saveLoginSecurity({
        failedAttempts: 0,
        lockoutUntil: Date.now() + 60_000,
      });
      setLockSecondsLeft(60);
      setErrorMsg("Terlalu banyak percobaan gagal (5 kali). Tombol Masuk dikunci selama 1 menit.");
    } else {
      saveLoginSecurity({ failedAttempts: next, lockoutUntil: null });
      setErrorMsg(`Username atau password salah. Sisa percobaan: ${5 - next} kali.`);
    }
  };

  const handleDefaultLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (lockSecondsLeft > 0) return;

    if (username.trim() === "123456" && password === "123456") {
      saveLoginSecurity({ failedAttempts: 0, lockoutUntil: null });
      setUsername("");
      setPassword("");
      setStep("setup-owner");
    } else {
      recordFailedAttempt();
    }
  };

  const handleSetupOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const fn = fullName.trim();
    const un = newUsername.trim();
    const em = email.trim();
    const ph = phone.trim();
    const ans = secAnswer.trim();

    if (fn.length < 3) return setErrorMsg("Nama lengkap minimal 3 huruf.");
    if (un.length < 4) return setErrorMsg("Username baru minimal 4 karakter.");
    if (un === "123456") return setErrorMsg("Username baru tidak boleh menggunakan 123456.");
    if (!validateEmail(em)) return setErrorMsg("Format email belum benar. Contoh: bunda@gmail.com");
    if (!validateIndonesianPhone(ph))
      return setErrorMsg("Format nomor HP Indonesia belum benar. Contoh: 081234567890");
    if (newPass.length < 6) return setErrorMsg("Password baru minimal 6 karakter.");
    if (newPass === "123456") return setErrorMsg("Password baru tidak boleh menggunakan 123456.");
    if (newPass !== confirmPass) return setErrorMsg("Ulangi password harus sama dengan password baru.");
    if (ans.length < 2) return setErrorMsg("Jawaban keamanan wajib diisi.");

    const passwordSalt = generateSalt();
    const passwordHash = await hashSecretWithSalt(newPass, passwordSalt);
    const securityAnswerSalt = generateSalt();
    const securityAnswerHash = await hashSecretWithSalt(ans.toLowerCase(), securityAnswerSalt);

    const account: LocalAccount = {
      initialized: true,
      defaultDisabled: true,
      fullName: fn,
      username: un,
      email: em,
      phone: ph,
      passwordHash,
      passwordSalt,
      securityQuestion: secQuestion,
      securityAnswerHash,
      securityAnswerSalt,
      createdAt: new Date().toISOString(),
    };

    saveLocalAccount(account);
    saveLoginSecurity({ failedAttempts: 0, lockoutUntil: null });
    setSessionActive(true);
    onAuthenticated(account);
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (lockSecondsLeft > 0) return;

    const acc = getLocalAccount();
    if (!acc) {
      setStep("login-default");
      return;
    }

    if (username.trim() === "123456" && password === "123456") {
      recordFailedAttempt();
      setErrorMsg("Akun awal 123456 sudah dinonaktifkan permanen. Gunakan akun utama Anda.");
      return;
    }

    const hash = await hashSecretWithSalt(password, acc.passwordSalt);
    if (username.trim() === acc.username && hash === acc.passwordHash) {
      saveLoginSecurity({ failedAttempts: 0, lockoutUntil: null });
      setSessionActive(true);
      onAuthenticated(acc);
    } else {
      recordFailedAttempt();
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    const acc = getLocalAccount();
    if (!acc) return;

    const ansHash = await hashSecretWithSalt(forgotAnswer.trim().toLowerCase(), acc.securityAnswerSalt);
    if (ansHash !== acc.securityAnswerHash) {
      setErrorMsg("Jawaban keamanan belum cocok. Silakan periksa kembali.");
      return;
    }
    if (resetPass.length < 6 || resetPass === "123456") {
      setErrorMsg("Password baru minimal 6 karakter dan tidak boleh 123456.");
      return;
    }
    if (resetPass !== resetPassConfirm) {
      setErrorMsg("Konfirmasi password baru harus sama.");
      return;
    }

    const newSalt = generateSalt();
    const newHash = await hashSecretWithSalt(resetPass, newSalt);
    const updated: LocalAccount = {
      ...acc,
      passwordSalt: newSalt,
      passwordHash: newHash,
    };
    saveLocalAccount(updated);
    saveLoginSecurity({ failedAttempts: 0, lockoutUntil: null });
    setForgotAnswer("");
    setResetPass("");
    setResetPassConfirm("");
    setInfoMsg("Password berhasil diperbarui! Silakan masuk dengan password baru Anda.");
    setStep("login-owner");
  };

  return (
    <div className="min-h-screen bg-[#FFF8EC] px-4 py-8 flex items-center justify-center">
      <div className="w-full max-w-lg">
        {/* Brand header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 h-20 w-20 overflow-hidden rounded-[20px] shadow-md">
            <img
              src={APP_ICON_URL}
              alt="Logo Dongeng Animasi AI"
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          <h1 className="font-display text-[26px] font-bold text-[#33261A]">Dongeng Animasi AI</h1>
          <p className="mt-1 text-[15px] text-[#6E5D4E]">
            {step === "login-default" && "Masuk pertama kali untuk menyiapkan akun utama."}
            {step === "setup-owner" && "Buat akun pengguna utama (hanya 1 pemilik lokal)."}
            {step === "login-owner" && "Masuk dengan akun utama yang tersimpan di perangkat ini."}
            {step === "forgot-password" && "Atur ulang password menggunakan pertanyaan keamanan."}
          </p>
        </div>

        <div className="rounded-[20px] bg-white p-6 shadow-sm border border-[#33261A]/10">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-[14px] bg-red-50 p-3.5 text-[14px] text-red-800 border border-red-200">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-[14px] bg-emerald-50 p-3.5 text-[14px] text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <span>{infoMsg}</span>
            </div>
          )}

          {step === "login-default" && (
            <form onSubmit={handleDefaultLogin} className="space-y-4">
              <div className="rounded-[14px] bg-[#FFF1B8]/60 p-3.5 text-[14px] text-[#33261A]">
                <p className="font-bold">Login Awal Pertama Kali</p>
                <p className="mt-1 text-[13px] text-[#5C4B3B]">
                  Gunakan username <span className="font-bold tabular-nums">123456</span> dan password{" "}
                  <span className="font-bold tabular-nums">123456</span>. Setelah itu akun awal ini akan dinonaktifkan permanen.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-[14px] font-bold text-[#33261A]">
                  Username Awal
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: 123456"
                  className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[14px] font-bold text-[#33261A]">
                  Password Awal
                </label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Contoh: 123456"
                    className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 pr-12 text-[16px] text-[#33261A] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
                    aria-label="Lihat password"
                  >
                    {showPass ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={lockSecondsLeft > 0}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-5 text-[16px] font-bold text-white shadow-sm transition hover:bg-[#5436D6] disabled:cursor-not-allowed disabled:bg-gray-400"
              >
                <Lock className="h-5 w-5" />
                <span>{lockSecondsLeft > 0 ? `Terkunci (${lockSecondsLeft} dtk)` : "Masuk Awal"}</span>
              </button>
            </form>
          )}

          {step === "setup-owner" && (
            <form onSubmit={handleSetupOwner} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Nama Lengkap</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Bunda Rina"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Username Baru</label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="Contoh: bundarina"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Contoh: rina@gmail.com"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Nomor HP Indonesia</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Password Baru</label>
                  <input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Ulangi Password</label>
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Ketik ulang password"
                    className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Pertanyaan Keamanan</label>
                <select
                  value={secQuestion}
                  onChange={(e) => setSecQuestion(e.target.value)}
                  className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[15px] outline-none focus:border-[#6C4CF1]"
                >
                  {SECURITY_QUESTIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Jawaban Keamanan</label>
                <input
                  type="text"
                  value={secAnswer}
                  onChange={(e) => setSecAnswer(e.target.value)}
                  placeholder="Contoh: Miko atau Bandung"
                  className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                  required
                />
              </div>

              <button
                type="submit"
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#FF8A3D] px-5 text-[16px] font-bold text-white shadow-sm transition hover:bg-[#EA7121]"
              >
                <UserCheck className="h-5 w-5" />
                <span>Simpan Akun Utama</span>
              </button>
            </form>
          )}

          {step === "login-owner" && (
            <form onSubmit={handleOwnerLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[14px] font-bold text-[#33261A]">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username utama"
                  className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 text-[16px] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[14px] font-bold text-[#33261A]">Password</label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    className="h-[54px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-4 pr-12 text-[16px] outline-none focus:border-[#6C4CF1] focus:ring-2 focus:ring-[#6C4CF1]/20"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
                    aria-label="Lihat password"
                  >
                    {showPass ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={lockSecondsLeft > 0}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] px-5 text-[16px] font-bold text-white shadow-sm transition hover:bg-[#5436D6] disabled:cursor-not-allowed disabled:bg-gray-400"
              >
                <ArrowRight className="h-5 w-5" />
                <span>{lockSecondsLeft > 0 ? `Terkunci (${lockSecondsLeft} dtk)` : "Masuk"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setInfoMsg("");
                  setStep("forgot-password");
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] text-[14px] font-bold text-[#6C4CF1] hover:bg-[#6C4CF1]/8"
              >
                <HelpCircle className="h-4 w-4" />
                <span>Lupa Password?</span>
              </button>
            </form>
          )}

          {step === "forgot-password" && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="rounded-[14px] bg-[#FFF8EC] p-3.5 text-[14px] text-[#33261A] border border-[#33261A]/10">
                <p className="font-bold">Pertanyaan Keamanan Anda:</p>
                <p className="mt-1 text-[#6C4CF1] font-semibold">
                  {getLocalAccount()?.securityQuestion || SECURITY_QUESTIONS[0]}
                </p>
              </div>

              <div>
                <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Jawaban Keamanan</label>
                <input
                  type="text"
                  value={forgotAnswer}
                  onChange={(e) => setForgotAnswer(e.target.value)}
                  placeholder="Ketik jawaban yang pernah disimpan"
                  className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Password Baru</label>
                <input
                  type="password"
                  value={resetPass}
                  onChange={(e) => setResetPass(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-[14px] font-bold text-[#33261A]">Ulangi Password Baru</label>
                <input
                  type="password"
                  value={resetPassConfirm}
                  onChange={(e) => setResetPassConfirm(e.target.value)}
                  placeholder="Ketik ulang password baru"
                  className="h-[52px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px] outline-none focus:border-[#6C4CF1]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg("");
                    setStep("login-owner");
                  }}
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-[#33261A]/20 text-[15px] font-bold text-[#33261A] hover:bg-[#33261A]/5"
                >
                  <span>Kembali</span>
                </button>
                <button
                  type="submit"
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] text-[15px] font-bold text-white hover:bg-[#5436D6]"
                >
                  <KeyRound className="h-5 w-5" />
                  <span>Ubah Password</span>
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="mt-4 text-center text-[13px] text-[#6E5D4E]">
          Akun disimpan secara lokal dan terenkripsi dengan hash + salt di perangkat ini.
        </p>
      </div>
    </div>
  );
}

interface ProfileModalProps {
  account: LocalAccount;
  onClose: () => void;
  onUpdated: (account: LocalAccount) => void;
  onLogout: () => void;
}

export function ProfileModal({ account, onClose, onUpdated, onLogout }: ProfileModalProps) {
  const [fullName, setFullName] = useState(account.fullName);
  const [email, setEmail] = useState(account.email);
  const [phone, setPhone] = useState(account.phone);
  const [oldPass, setOldPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");

    if (fullName.trim().length < 3) return setErr("Nama lengkap minimal 3 huruf.");
    if (!validateEmail(email)) return setErr("Format email belum benar.");
    if (!validateIndonesianPhone(phone)) return setErr("Format nomor HP Indonesia belum benar.");

    let updated: LocalAccount = {
      ...account,
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
    };

    if (newPass.trim() || oldPass.trim()) {
      const oldHash = await hashSecretWithSalt(oldPass, account.passwordSalt);
      if (oldHash !== account.passwordHash) {
        return setErr("Password lama tidak cocok.");
      }
      if (newPass.length < 6 || newPass === "123456") {
        return setErr("Password baru minimal 6 karakter dan tidak boleh 123456.");
      }
      const nextSalt = generateSalt();
      const nextHash = await hashSecretWithSalt(newPass, nextSalt);
      updated = { ...updated, passwordSalt: nextSalt, passwordHash: nextHash };
      setOldPass("");
      setNewPass("");
    }

    saveLocalAccount(updated);
    onUpdated(updated);
    setMsg("Profil berhasil disimpan.");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[20px] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-[22px] font-bold text-[#33261A]">Profil Pengguna Utama</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#6E5D4E] hover:bg-[#33261A]/5"
            aria-label="Tutup profil"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-[13px] text-[#6E5D4E]">
          Username: <span className="font-bold text-[#33261A]">{account.username}</span> · Tersimpan lokal di perangkat
        </p>

        {err && <div className="mb-3 rounded-[12px] bg-red-50 p-3 text-[13px] text-red-700 border border-red-200">{err}</div>}
        {msg && <div className="mb-3 rounded-[12px] bg-emerald-50 p-3 text-[13px] text-emerald-700 border border-emerald-200">{msg}</div>}

        <form onSubmit={handleSaveProfile} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-[13px] font-bold">Nama Lengkap</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-[50px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px]"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-[13px] font-bold">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-[50px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px]"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-[13px] font-bold">Nomor HP</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-[50px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px]"
              required
            />
          </div>

          <div className="border-t border-[#33261A]/10 pt-3">
            <p className="mb-2 text-[13px] font-bold text-[#6E5D4E]">Ganti Password (opsional)</p>
            <div className="space-y-2.5">
              <input
                type="password"
                value={oldPass}
                onChange={(e) => setOldPass(e.target.value)}
                placeholder="Password lama"
                className="h-[50px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px]"
              />
              <input
                type="password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Password baru (min. 6 karakter)"
                className="h-[50px] w-full rounded-[14px] border border-[#33261A]/20 bg-[#FFF8EC]/60 px-3.5 text-[16px]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#6C4CF1] text-[16px] font-bold text-white hover:bg-[#5436D6]"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>Simpan Perubahan</span>
          </button>
        </form>

        <button
          type="button"
          onClick={onLogout}
          className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[16px] border border-red-200 bg-red-50 text-[16px] font-bold text-red-700 hover:bg-red-100"
        >
          <LogOut className="h-5 w-5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );
}
