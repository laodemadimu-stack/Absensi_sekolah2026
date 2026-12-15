import React, { useState } from 'react';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, mapLoginIdentifierToEmail } from '../../lib/supabase';
import { SchemaModal } from '../common/SchemaModal';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export const LoginPage: React.FC = () => {
  const { signIn, authError, clearAuthError } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showSchemaModal, setShowSchemaModal] = useState(false);

  const isDevLogin = identifier.trim().toLowerCase() === 'admin@admin';
  const mappedPreview = identifier.trim() ? mapLoginIdentifierToEmail(identifier) : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearAuthError();

    if (!identifier.trim() || !password) {
      setFormError('Username atau email serta kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    const result = await signIn(identifier, password);
    setSubmitting(false);

    if (!result.ok && result.error) {
      setFormError(result.error);
    }
  };

  const activeError = formError || authError;

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col lg:flex-row">
      {/* Panel Kiri: Identitas Sistem & Ringkasan Peran (Desktop) */}
      <aside className="hidden lg:flex lg:w-[44%] xl:w-[42%] flex-col justify-between bg-[#1e2430] text-slate-100 p-10 xl:p-14">
        <div>
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <QrCode className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Absensi Sekolah QR</h1>
              <p className="text-xs text-slate-400">Platform Kehadiran Multi-Sekolah</p>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <h2 className="text-3xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Kontrol kehadiran gerbang dan ruang kelas dalam satu sistem terpadu.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Dirancang untuk multi-tenant sekolah dengan isolasi data per sekolah, verifikasi
              lokasi GPS di dalam kelas, monitor kepala sekolah secara realtime, dan notifikasi
              WhatsApp otomatis ke orang tua.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 max-w-md">
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/50 p-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-sky-400 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">4 Peran Terisolasi (RLS)</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Developer · Kepala Sekolah · Guru · Petugas Scan
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/50 p-4">
              <div className="flex items-center gap-3">
                <UserCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-white">Siswa Tanpa Login</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Cukup gunakan kartu QR acak terenkripsi di gerbang sekolah
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-800 pt-6 text-xs text-slate-400">
          <span>WIB · WITA · WIT Multi-Zona Waktu</span>
          <button
            type="button"
            onClick={() => setShowSchemaModal(true)}
            className="inline-flex items-center gap-1.5 font-medium text-sky-400 hover:text-sky-300 transition-colors"
          >
            <Database className="h-3.5 w-3.5" />
            <span>Lihat schema.sql</span>
          </button>
        </div>
      </aside>

      {/* Panel Kanan: Form Masuk */}
      <main className="flex-1 flex flex-col justify-between p-5 sm:p-8 lg:p-14">
        <div className="flex items-center justify-between gap-4 lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white">
              <QrCode className="h-5 w-5" />
            </div>
            <span className="text-base font-bold text-slate-900 whitespace-nowrap">
              Absensi Sekolah QR
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSchemaModal(true)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
            >
              <Database className="h-4 w-4" />
              <span>schema.sql</span>
            </button>
            <PWAInstallButton variant="header" />
          </div>
        </div>

        <div className="mx-auto w-full max-w-md my-auto py-8">
          {!isSupabaseConfigured && (
            <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold text-sm text-amber-900">
                    Koneksi Supabase Belum Dikonfigurasi
                  </p>
                  <p className="mt-1">
                    Tambahkan <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">VITE_SUPABASE_URL</code> dan{' '}
                    <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> pada
                    variabel lingkungan, lalu jalankan{' '}
                    <button
                      type="button"
                      onClick={() => setShowSchemaModal(true)}
                      className="font-semibold underline text-amber-900 hover:text-amber-700"
                    >
                      supabase/schema.sql
                    </button>{' '}
                    di SQL Editor Supabase Anda.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Masuk ke Sistem
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Gunakan akun Developer, Kepala Sekolah, Guru, atau Petugas Scan.
              </p>
            </div>

            {activeError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-800"
              >
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Username atau Email
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Admin@admin atau email@sekolah.sch.id"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 min-h-[44px]"
                  disabled={submitting}
                />
                {isDevLogin && (
                  <p className="mt-1.5 text-xs text-sky-700 font-medium">
                    Login Developer terdeteksi · dipetakan ke{' '}
                    <span className="font-mono">{mappedPreview}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 min-h-[44px]"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:text-slate-700"
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !isSupabaseConfigured}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300 min-h-[46px]"
              >
                <Lock className="h-4 w-4" />
                <span>{submitting ? 'Memeriksa Kredensial...' : 'Masuk ke Dashboard'}</span>
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-5 text-xs text-slate-500 space-y-1.5">
              <p className="font-semibold text-slate-700">Informasi Akses Awal:</p>
              <p>
                Akun Developer bawaan: <span className="font-mono text-slate-800">Admin@admin</span>{' '}
                (wajib ganti kata sandi saat login pertama kali).
              </p>
              <p>
                Akun Kepala Sekolah didaftarkan oleh Developer. Akun Guru &amp; Petugas Scan dibuat
                oleh Kepala Sekolah.
              </p>
            </div>
          </div>
        </div>

        <footer className="text-center lg:text-left text-xs text-slate-500">
          Absensi Sekolah QR · Multi-Tenant SaaS &amp; PWA
        </footer>
      </main>

      <SchemaModal open={showSchemaModal} onClose={() => setShowSchemaModal(false)} />
    </div>
  );
};
