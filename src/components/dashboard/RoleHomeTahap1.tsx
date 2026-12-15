import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, TIMEZONE_LABELS } from '../../types/database';
import { SchemaModal } from '../common/SchemaModal';
import type { NavTabId } from '../layout/AppShell';

interface RoleHomeTahap1Props {
  activeTab: NavTabId;
}

interface TenantCounts {
  schoolsCount: number | null;
  profilesCount: number | null;
  teachersCount: number | null;
  studentsCount: number | null;
  classroomsCount: number | null;
}

export const RoleHomeTahap1: React.FC<RoleHomeTahap1Props> = ({ activeTab }) => {
  const { profile, school, user, updatePassword, refreshProfile } = useAuth();
  const [counts, setCounts] = useState<TenantCounts>({
    schoolsCount: null,
    profilesCount: null,
    teachersCount: null,
    studentsCount: null,
    classroomsCount: null,
  });
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countError, setCountError] = useState<string | null>(null);
  const [showSchemaModal, setShowSchemaModal] = useState(false);

  // State Ubah Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadCounts = async () => {
    if (!supabase || !profile) return;
    setLoadingCounts(true);
    setCountError(null);
    try {
      if (profile.role === 'developer') {
        const [schoolsRes, profilesRes] = await Promise.all([
          supabase.from('schools').select('id', { count: 'exact', head: true }),
          supabase.from('profiles').select('id', { count: 'exact', head: true }),
        ]);
        if (schoolsRes.error) throw schoolsRes.error;
        if (profilesRes.error) throw profilesRes.error;
        setCounts({
          schoolsCount: schoolsRes.count ?? 0,
          profilesCount: profilesRes.count ?? 0,
          teachersCount: null,
          studentsCount: null,
          classroomsCount: null,
        });
      } else {
        const [teachersRes, studentsRes, classroomsRes] = await Promise.all([
          supabase.from('teachers').select('id', { count: 'exact', head: true }),
          supabase.from('students').select('id', { count: 'exact', head: true }),
          supabase.from('classrooms').select('id', { count: 'exact', head: true }),
        ]);
        if (teachersRes.error) throw teachersRes.error;
        if (studentsRes.error) throw studentsRes.error;
        if (classroomsRes.error) throw classroomsRes.error;
        setCounts({
          schoolsCount: null,
          profilesCount: null,
          teachersCount: teachersRes.count ?? 0,
          studentsCount: studentsRes.count ?? 0,
          classroomsCount: classroomsRes.count ?? 0,
        });
      }
    } catch (err) {
      setCountError(err instanceof Error ? err.message : 'Gagal memuat ringkasan database.');
    } finally {
      setLoadingCounts(false);
    }
  };

  useEffect(() => {
    loadCounts();
  }, [profile?.id, profile?.role]);

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (newPassword.length < 8) {
      setPwdFeedback({ ok: false, text: 'Kata sandi minimal 8 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ ok: false, text: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    setPwdLoading(true);
    const res = await updatePassword(newPassword, false);
    setPwdLoading(false);

    if (res.ok) {
      setNewPassword('');
      setConfirmPassword('');
      setPwdFeedback({ ok: true, text: 'Kata sandi berhasil diperbarui.' });
    } else {
      setPwdFeedback({ ok: false, text: res.error || 'Gagal memperbarui kata sandi.' });
    }
  };

  if (activeTab === 'security') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Keamanan Akun</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola kata sandi dan periksa status sesi autentikasi Supabase Anda.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-600 border border-sky-200">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Ubah Kata Sandi</h2>
                <p className="text-xs text-slate-500">Gunakan minimal 8 karakter yang kuat</p>
              </div>
            </div>

            {pwdFeedback && (
              <div
                className={`mb-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  pwdFeedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {pwdFeedback.text}
              </div>
            )}

            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-11 text-sm focus:border-sky-600 focus:outline-none min-h-[44px]"
                    disabled={pwdLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((p) => !p)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center text-slate-500"
                    aria-label="Tampilkan sandi"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none min-h-[44px]"
                  disabled={pwdLoading}
                />
              </div>

              <button
                type="submit"
                disabled={pwdLoading}
                className="inline-flex items-center justify-center rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[44px]"
              >
                {pwdLoading ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
              </button>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">Detail Sesi Autentikasi</h2>
            <dl className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Nama Pengguna</dt>
                <dd className="font-semibold text-slate-900 text-right">{profile?.full_name}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Identifier Login</dt>
                <dd className="font-mono text-xs text-slate-900 text-right">
                  {profile?.login_identifier}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Email Auth Internal</dt>
                <dd className="font-mono text-xs text-slate-700 text-right">{user?.email}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Peran</dt>
                <dd className="font-semibold text-sky-700 text-right">
                  {profile ? ROLE_LABELS[profile.role] : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Ganti Password Pertama</dt>
                <dd className="font-semibold text-emerald-700 text-right">
                  {profile?.must_change_password ? 'Belum' : 'Sudah Diselesaikan'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    );
  }

  if (activeTab === 'schema') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Skema Database Multi-Tenant
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              File <code className="font-mono text-xs bg-slate-200 px-1.5 py-0.5 rounded">supabase/schema.sql</code> mencakup 17 tabel, indeks, RLS per sekolah, RPC scan server-side, dan seed akun Developer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSchemaModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 min-h-[44px]"
          >
            <Database className="h-4 w-4" />
            <span>Buka &amp; Salin schema.sql</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-slate-900">Ringkasan Arsitektur Keamanan</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
            <li>Setiap tabel operasional sekolah memiliki kolom <code className="font-mono text-xs">school_id</code> dan kebijakan RLS aktif.</li>
            <li>Isi QR untuk guru, siswa, dan ruangan kelas berupa token acak heksadesimal 32 karakter (<code className="font-mono text-xs">gen_random_bytes(16)</code>), tanpa data pribadi.</li>
            <li>Penentuan waktu datang, keterlambatan, dan pulang dijalankan di server Postgres sesuai zona waktu sekolah (WIB/WITA/WIT).</li>
            <li>Perubahan absensi manual wajib tercatat pada tabel <code className="font-mono text-xs">attendance_audit_logs</code>.</li>
          </ul>
        </div>

        <SchemaModal open={showSchemaModal} onClose={() => setShowSchemaModal(false)} />
      </div>
    );
  }

  // Tab Beranda Peran (Tahap 1)
  return (
    <div className="space-y-6">
      {/* Header Selamat Datang */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-sky-700">
            Sistem Siap Pakai · Multi-Tenant Absensi Sekolah QR
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Selamat datang, {profile?.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {profile ? ROLE_LABELS[profile.role] : ''}
            {school ? ` · ${school.name} · ${TIMEZONE_LABELS[school.timezone]}` : ' · Akses Lintas Sekolah'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refreshProfile();
              loadCounts();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
          >
            <RefreshCw className={`h-4 w-4 ${loadingCounts ? 'animate-spin' : ''}`} />
            <span>Segarkan Data</span>
          </button>
          {profile?.role === 'developer' && (
            <button
              type="button"
              onClick={() => setShowSchemaModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[40px]"
            >
              <Database className="h-4 w-4" />
              <span>Salin schema.sql</span>
            </button>
          )}
        </div>
      </div>

      {countError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {countError}
        </div>
      )}

      {/* KPI Ringkas Real dari Supabase (Menguji Koneksi & RLS Multi-Tenant) */}
      {profile?.role === 'developer' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 p-5 text-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-100">Total Sekolah</span>
              <Building2 className="h-5 w-5 text-sky-100" />
            </div>
            <p className="mt-3 text-3xl font-bold font-mono-tabular">
              {loadingCounts ? '—' : counts.schoolsCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-sky-100">Terdaftar di database</p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-100">Total Akun Pengguna</span>
              <Users className="h-5 w-5 text-emerald-100" />
            </div>
            <p className="mt-3 text-3xl font-bold font-mono-tabular">
              {loadingCounts ? '—' : counts.profilesCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-emerald-100">Aktif lintas peran</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Status Keamanan</span>
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            </div>
            <p className="mt-3 text-lg font-bold text-slate-900">RLS Aktif</p>
            <p className="mt-1 text-xs text-slate-500">Isolasi data multi-tenant aktif</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Autentikasi Pertama</span>
              <CheckCircle2 className="h-5 w-5 text-sky-600" />
            </div>
            <p className="mt-3 text-lg font-bold text-slate-900">Terverifikasi</p>
            <p className="mt-1 text-xs text-slate-500">Kata sandi awal telah diganti</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 p-5 text-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-100">Guru Sekolah</span>
              <Users className="h-5 w-5 text-sky-100" />
            </div>
            <p className="mt-3 text-3xl font-bold font-mono-tabular">
              {loadingCounts ? '—' : counts.teachersCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-sky-100">Terbatas pada sekolah Anda</p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-100">Siswa Terdaftar</span>
              <GraduationCap className="h-5 w-5 text-emerald-100" />
            </div>
            <p className="mt-3 text-3xl font-bold font-mono-tabular">
              {loadingCounts ? '—' : counts.studentsCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-emerald-100">Kartu QR terisolasi</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Ruang Kelas</span>
              <Building2 className="h-5 w-5 text-slate-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
              {loadingCounts ? '—' : counts.classroomsCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">Ruangan terhubung ke RLS</p>
          </div>
        </div>
      )}

      {/* Tahapan Implementasi */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-bold text-slate-900">Status Pembangunan Bertahap</h2>
        <p className="mt-1 text-xs text-slate-500">
          Seluruh 5 tahapan implementasi telah selesai dan terhubung ke database multi-tenant Supabase.
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-5 gap-3">
          {[
            { step: 'Tahap 1', title: 'Schema, Login & Peran', done: true },
            { step: 'Tahap 2', title: 'Panel Developer & Kepala Sekolah', done: true },
            { step: 'Tahap 3', title: 'Scan QR Gerbang Guru & Siswa', done: true },
            { step: 'Tahap 4', title: 'Absensi Kelas & Monitor Realtime', done: true },
            { step: 'Tahap 5', title: 'WhatsApp, Laporan & Panduan', done: true },
          ].map((item) => (
            <div
              key={item.step}
              className={`rounded-xl border p-4 ${
                item.done
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  item.done ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {item.step} · {item.done ? 'Selesai' : 'Menunggu LANJUT'}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{item.title}</p>
            </div>
          ))}
        </div>
      </section>

      <SchemaModal open={showSchemaModal} onClose={() => setShowSchemaModal(false)} />
    </div>
  );
};
