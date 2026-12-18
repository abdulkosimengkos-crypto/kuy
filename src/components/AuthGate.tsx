import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  checkAdminEmailExistsLocal,
  checkUserEmailExistsLocal,
  loginAdminLocal,
  loginUserLocal,
  loginWithEmailAndPinLocal,
  registerAdminLocal,
  registerUserLocal,
} from '../services/localAppDb';
import { AuthUser, LifeManagementData } from '../types';
import { CreatorFooter } from './CreatorFooter';
import { ThemeToggle } from './ThemeToggle';

export const OFFLINE_LAST_USER_KEY = 'mk_offline_last_user';
export const offlineDataKey = (identifier: string) =>
  `mk_offline_data_${identifier.toLowerCase()}`;
export const offlineDirtyKey = (identifier: string) =>
  `mk_offline_dirty_${identifier.toLowerCase()}`;

interface AuthGateProps {
  onAuthenticated: (token: string, user: AuthUser) => void;
  onEnterOffline: (user: AuthUser, cachedData: LifeManagementData) => void;
}

export function AuthGate({ onAuthenticated, onEnterOffline }: AuthGateProps) {
  const isOnline = useOnlineStatus();
  const [mode, setMode] = useState<'login' | 'register' | 'admin'>('login');
  const [showForgotReset, setShowForgotReset] = useState(false);

  // User Login & Register State (Serverless localStorage — Email & Password can be identical + Mandatory 4-Digit PIN)
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [registerPin, setRegisterPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false);

  // Forgot Password Login via Email + 4-Digit PIN (100% Free)
  const [resetEmail, setResetEmail] = useState('');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  // Pegawai / Admin Login & Register State
  const [adminSubMode, setAdminSubMode] = useState<'login' | 'register'>('login');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminSecondPasscode, setAdminSecondPasscode] = useState('');
  const [adminEmailRegistered, setAdminEmailRegistered] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const [offlineCache, setOfflineCache] = useState<{
    user: AuthUser;
    data: LifeManagementData;
  } | null>(null);

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem(OFFLINE_LAST_USER_KEY);
      if (!rawUser) return;
      const parsedUser = JSON.parse(rawUser) as AuthUser;
      const id = parsedUser.email || parsedUser.username;
      if (!id) return;
      const rawData = localStorage.getItem(offlineDataKey(id));
      if (!rawData) return;
      const parsedData = JSON.parse(rawData) as LifeManagementData;
      setOfflineCache({ user: parsedUser, data: parsedData });
    } catch {
      setOfflineCache(null);
    }
  }, []);

  const handleModeSwitch = (nextMode: 'login' | 'register' | 'admin') => {
    setMode(nextMode);
    setShowForgotReset(false);
    setErrorMsg(null);
    setEmailAlreadyRegistered(false);
    setAdminEmailRegistered(false);
  };

  const handleCheckUserEmail = (candidateEmail: string) => {
    setEmailAlreadyRegistered(checkUserEmailExistsLocal(candidateEmail));
  };

  const handleCheckAdminEmail = (candidateEmail: string) => {
    setAdminEmailRegistered(checkAdminEmailExistsLocal(candidateEmail));
  };

  const handleLoginSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const res = loginUserLocal({ email, password });
    if (!res.ok || !res.token || !res.user) {
      setErrorMsg(res.error || 'Email atau Kata Sandi salah.');
      return;
    }
    onAuthenticated(res.token, res.user);
  };

  const handleRegisterSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!password) {
      setErrorMsg('Kata Sandi wajib diisi / Password is required.');
      return;
    }
    if (confirmPassword && password !== confirmPassword) {
      setErrorMsg('Konfirmasi Kata Sandi tidak cocok / Password confirmation does not match.');
      return;
    }
    if (!/^\d{4}$/.test(registerPin.trim())) {
      setErrorMsg('Setiap akun wajib membuat PIN keamanan 4 digit angka (0–9).');
      return;
    }

    const res = registerUserLocal({
      email,
      username: name,
      password,
      pin: registerPin.trim(),
    });
    if (!res.ok || !res.token || !res.user) {
      if (res.alreadyRegistered) {
        setEmailAlreadyRegistered(true);
      }
      setErrorMsg(res.error || 'Gagal membuat akun.');
      return;
    }
    onAuthenticated(res.token, res.user);
  };

  const handlePinRecoveryLogin = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newResetPassword && newResetPassword !== confirmResetPassword) {
      setErrorMsg('Konfirmasi Kata Sandi baru tidak cocok.');
      return;
    }
    const res = loginWithEmailAndPinLocal({
      email: resetEmail || email,
      pin: recoveryPin,
      newPassword: newResetPassword.trim() || undefined,
    });
    if (!res.ok || !res.token || !res.user) {
      setErrorMsg(res.error || 'Email atau PIN 4 digit tidak cocok.');
      return;
    }
    onAuthenticated(res.token, res.user);
  };

  const handleAdminSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (adminSubMode === 'register') {
      if (adminConfirmPassword && adminPassword !== adminConfirmPassword) {
        setErrorMsg('Konfirmasi Kata Sandi pegawai tidak cocok.');
        return;
      }
      const res = registerAdminLocal({
        email: adminEmail,
        username: adminName,
        password: adminPassword,
        secondPasscode: adminSecondPasscode,
      });
      if (!res.ok || !res.token || !res.user) {
        if (res.alreadyRegistered) {
          setAdminEmailRegistered(true);
        }
        setErrorMsg(res.error || 'Gagal mendaftarkan pegawai ke database Admin.');
        return;
      }
      onAuthenticated(res.token, res.user);
      return;
    }

    const res = loginAdminLocal({
      email: adminEmail,
      password: adminPassword,
      secondPasscode: adminSecondPasscode,
    });
    if (!res.ok || !res.token || !res.user) {
      setErrorMsg(res.error || 'Gagal masuk mode Pegawai / Admin.');
      return;
    }
    onAuthenticated(res.token, res.user);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-4 sm:p-8">
      {/* Front Theme Bar (Before Login) */}
      <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
        <div className="text-xs">
          <span className="font-bold text-slate-900">Tema Tampilan</span>{' '}
          <span className="text-slate-500">/ Display Theme</span>
        </div>
        <ThemeToggle />
      </div>

      <div className="w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Editorial Left Panel */}
        <div className="lg:col-span-6 bg-slate-50/70 p-8 sm:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200">
          <div>
            <p className="text-xs font-semibold tracking-wide text-violet-700">
              Sistem Terpadu / Integrated Platform
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Manajemen Kehidupan
            </h1>
            <p className="mt-1 text-base font-medium text-blue-600">
              Life Management System
            </p>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 max-w-md">
              Kelola arus keuangan, jadwal harian Senin–Minggu, target akademik
              hingga 12 semester, karier, rencana induk hidup & Google Sheets
              langsung di perangkat Anda tanpa server.
            </p>
          </div>

          <div className="my-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {!imageFailed ? (
              <img
                src="/src/assets/images/life_management_hero_1796802142663.jpg"
                alt="Ilustrasi Manajemen Kehidupan / Life Management Illustration"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-56 w-full object-cover"
              />
            ) : (
              <div className="h-56 w-full bg-gradient-to-br from-violet-100 via-blue-50 to-orange-100 flex flex-col items-center justify-center p-6 text-center">
                <ShieldCheck className="h-10 w-10 text-violet-600 mb-2" />
                <p className="font-display font-semibold text-slate-800">
                  Manajemen Kehidupan
                </p>
                <p className="text-xs text-slate-600">Life Management System</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-200 text-xs">
            <div>
              <p className="font-semibold text-violet-700">Keuangan</p>
              <p className="text-slate-500">Financial Records</p>
            </div>
            <div>
              <p className="font-semibold text-blue-600">Jadwal & Kuliah</p>
              <p className="text-slate-500">Schedule & Study</p>
            </div>
            <div>
              <p className="font-semibold text-orange-600">Google Sheets</p>
              <p className="text-slate-500">Link & Export</p>
            </div>
          </div>
        </div>

        {/* Auth Form Right Panel */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
          <div className="mb-5">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'admin'
                ? adminSubMode === 'register'
                  ? 'Daftar Pegawai Admin Baru'
                  : 'Masuk Pegawai / Admin'
                : showForgotReset
                  ? 'Lupa Kata Sandi · Masuk Pakai PIN'
                  : mode === 'register'
                    ? 'Buat Akun Baru (100% Gratis)'
                    : 'Masuk Akun / Sign In'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {mode === 'admin'
                ? 'Pegawai pengelola dapat membuat akun atau masuk ke database Admin tanpa server menggunakan Email, Kata Sandi, dan Kode Sandi Ke-2 Pengelola.'
                : showForgotReset
                  ? 'Masuk gratis menggunakan Email akun Anda yang sama + PIN keamanan 4 digit yang dibuat saat daftar.'
                  : mode === 'register'
                    ? 'Semua fitur 100% gratis! Buat akun dengan Email, Kata Sandi & PIN 4 digit langsung di HP/perangkat ini tanpa server.'
                    : 'Masukkan Email dan Kata Sandi Anda untuk langsung masuk ke dashboard (tersedia login via PIN 4 digit jika lupa sandi).'}
            </p>
          </div>

          {!isOnline && (
            <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2.5 text-xs text-blue-950">
              <div className="flex items-start gap-2.5">
                <WifiOff className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Mode Offline / Tanpa Koneksi</p>
                  <p className="text-blue-900">
                    Daftar, Masuk, Admin & seluruh catatan bekerja penuh tanpa server maupun internet. Hanya tautan Google Sheets & eksternal yang butuh koneksi.
                  </p>
                </div>
              </div>

              {offlineCache && (
                <button
                  type="button"
                  onClick={() => onEnterOffline(offlineCache.user, offlineCache.data)}
                  className="w-full rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Buka Sesi Terakhir ({offlineCache.user.username})
                </button>
              )}
            </div>
          )}

          {/* Primary 3-Tab Switcher: Masuk | Daftar | Admin */}
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleModeSwitch('login')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-2 px-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'login'
                  ? 'bg-white text-violet-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Masuk</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('register')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-2 px-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'register'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span>Daftar</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('admin')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-2 px-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'admin'
                  ? 'bg-white text-orange-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Admin</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-3 rounded-lg border border-orange-300 bg-orange-50 p-3.5 text-sm text-orange-900"
            >
              <AlertCircle className="h-5 w-5 shrink-0 text-orange-600 mt-0.5" />
              <div className="space-y-2">
                <p className="font-medium leading-snug">{errorMsg}</p>
                {mode === 'register' && emailAlreadyRegistered && (
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('login')}
                    className="rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                  >
                    Langsung Masuk dengan Email Ini
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: MASUK (User Email + Remembered Password) */}
          {mode === 'login' && !showForgotReset && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Alamat Email <span className="text-slate-500">/ Email Address</span>
                </label>
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Kata Sandi <span className="text-slate-500">/ Password</span>
                </label>
                <div className="relative mt-1">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi saat Anda daftar..."
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                    aria-label="Lihat atau sembunyikan Kata Sandi"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
              >
                <LogIn className="h-4 w-4" />
                <span>Masuk ke Dashboard / Sign In</span>
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setResetEmail(email);
                    setRecoveryPin('');
                    setNewResetPassword('');
                    setConfirmResetPassword('');
                    setShowForgotReset(true);
                  }}
                  className="font-semibold text-violet-700 hover:underline"
                >
                  Lupa Kata Sandi? Masuk Pakai Email &amp; PIN 4 Digit (Gratis)
                </button>
              </div>
            </form>
          )}

          {/* TAB 1B: LUPA KATA SANDI (Gratis via Email + PIN 4 Digit) */}
          {mode === 'login' && showForgotReset && (
            <form onSubmit={handlePinRecoveryLogin} className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs">
                <span className="font-semibold text-violet-900">
                  Masuk Darurat Pakai Email + PIN 4 Digit (Gratis)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowForgotReset(false);
                  }}
                  className="font-semibold text-violet-700 hover:underline"
                >
                  Kembali Masuk
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Alamat Email Akun Terdaftar
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="nama@email.com"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800">
                  PIN Keamanan 4 Digit <span className="text-slate-500">(Wajib Angka 4 Digit)</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={recoveryPin}
                  onChange={(e) =>
                    setRecoveryPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Masukkan 4 digit PIN Anda..."
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-base font-bold tracking-[0.4em] text-slate-900"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5 text-xs">
                <p className="font-semibold text-slate-700">
                  Opsional: Sekalian atur Kata Sandi baru (kosongkan jika hanya ingin langsung masuk)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    placeholder="Kata sandi baru (opsional)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmResetPassword}
                    onChange={(e) => setConfirmResetPassword(e.target.value)}
                    placeholder="Ulangi sandi baru (opsional)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
              >
                <KeyRound className="h-4 w-4" />
                <span>Verifikasi PIN &amp; Masuk Dashboard</span>
              </button>
            </form>
          )}

          {/* TAB 2: DAFTAR (Direct Email + Password — Email & Password boleh sama, langsung otomatis masuk!) */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Nama Lengkap / Panggilan{' '}
                  <span className="text-slate-500">(Opsional / Full Name)</span>
                </label>
                <input
                  id="reg-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Alamat Email <span className="text-slate-500">/ Email Address</span>
                </label>
                <input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setEmail(nextVal);
                    handleCheckUserEmail(nextVal);
                  }}
                  placeholder="nama@email.com"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                {emailAlreadyRegistered && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                      <span>
                        Email ini sudah pernah terdaftar! Masukkan kata sandi Anda saat daftar untuk otomatis masuk.
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('login')}
                      className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                    >
                      Pindah ke Masuk
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reg-pass"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Kata Sandi <span className="text-slate-500">(Boleh sama dgn email)</span>
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="reg-pass"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Buat kata sandi..."
                      required
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-500 hover:text-slate-800"
                      aria-label="Lihat atau sembunyikan Kata Sandi"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="reg-confirm"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Ulangi Kata Sandi <span className="text-slate-500">(Opsional)</span>
                  </label>
                  <input
                    id="reg-confirm"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi jika perlu..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-pin"
                  className="block text-xs font-semibold text-slate-800"
                >
                  PIN Keamanan 4 Digit{' '}
                  <span className="text-orange-600 font-bold">(Wajib · Untuk Masuk Jika Lupa Sandi)</span>
                </label>
                <input
                  id="reg-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={registerPin}
                  onChange={(e) =>
                    setRegisterPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Buat 4 angka PIN keamanan (contoh: 1234)"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-bold tracking-[0.35em] text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
              >
                <UserPlus className="h-4 w-4" />
                <span>Buat Akun Gratis &amp; Masuk Otomatis</span>
              </button>
            </form>
          )}

          {/* TAB 3: ADMIN / PEGAWAI (Multi-Staff Register & Login without server) */}
          {mode === 'admin' && (
            <form onSubmit={handleAdminSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAdminSubMode('login');
                    setErrorMsg(null);
                  }}
                  className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors ${
                    adminSubMode === 'login'
                      ? 'bg-white text-orange-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Masuk Pegawai / Admin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminSubMode('register');
                    setErrorMsg(null);
                  }}
                  className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors ${
                    adminSubMode === 'register'
                      ? 'bg-white text-orange-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Pegawai Baru
                </button>
              </div>

              {adminSubMode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Nama Pegawai / Pengelola <span className="text-slate-500">(Opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Nama lengkap pegawai..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Email Pegawai / Admin
                </label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setAdminEmail(nextVal);
                    if (adminSubMode === 'register') {
                      handleCheckAdminEmail(nextVal);
                    }
                  }}
                  placeholder="email.pegawai@domain.com"
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                />
                {adminSubMode === 'register' && adminEmailRegistered && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900">
                    <span>Email pegawai ini sudah terdaftar di database Admin.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSubMode('login');
                        setErrorMsg(null);
                      }}
                      className="rounded bg-orange-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-700"
                    >
                      Pindah ke Masuk Pegawai
                    </button>
                  </div>
                )}
              </div>

              <div
                className={`grid grid-cols-1 ${
                  adminSubMode === 'register' ? 'sm:grid-cols-2' : ''
                } gap-3`}
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Kata Sandi Akun <span className="text-slate-500">(Boleh sama dgn email)</span>
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Kata sandi akun pegawai..."
                    required
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                  />
                </div>
                {adminSubMode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Ulangi Sandi <span className="text-slate-500">(Opsional)</span>
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="Ulangi jika perlu..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Kode Sandi Ke-2 Pengelola <span className="text-slate-500">(Wajib Pegawai)</span>
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={adminSecondPasscode}
                    onChange={(e) => setAdminSecondPasscode(e.target.value)}
                    placeholder="Masukkan kode sandi ke-2 pengelola..."
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3.5 pr-11 text-sm text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                    aria-label="Lihat atau sembunyikan Sandi"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-700"
              >
                <ShieldAlert className="h-4 w-4" />
                <span>
                  {adminSubMode === 'register'
                    ? 'Daftar Pegawai & Masuk Database Admin'
                    : 'Masuk Database Admin / Admin Sign In'}
                </span>
              </button>
            </form>
          )}

          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">
              100% Gratis · Website Tanpa Server (1 HP Saja)
            </p>
            <p>
              • Setiap akun wajib membuat <strong>PIN 4 digit</strong> agar tetap bisa login bila lupa kata sandi (asal email sama).
            </p>
            <p>
              • Data tersimpan aman di 1 perangkat / HP ini saja tanpa server dan tidak tersinkron ke HP lain. Nikmati seluruh fiturnya secara gratis — Salam, Abdul Kosim.
            </p>
          </div>
        </div>
      </div>

      {/* Creator Attribution & Social Links */}
      <CreatorFooter className="w-full max-w-5xl" />
    </div>
  );
}
