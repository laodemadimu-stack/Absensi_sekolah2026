import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  Edit3,
  KeyRound,
  MapPin,
  MessageSquare,
  Plus,
  Power,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { invokeManageAccounts } from '../../lib/edgeFunctions';
import { supabase } from '../../lib/supabase';
import { WhatsappQueuePanel } from '../whatsapp/WhatsappQueuePanel';
import {
  TIMEZONE_LABELS,
  type ActivityLog,
  type Profile,
  type School,
  type SchoolTimezone,
  type WaProvider,
  type WhatsappSettings,
} from '../../types/database';

export type DevTabId =
  | 'dev-overview'
  | 'dev-schools'
  | 'dev-principals'
  | 'dev-whatsapp'
  | 'dev-logs';

interface DeveloperPanelProps {
  activeTab: DevTabId;
  onNavigate: (tab: DevTabId) => void;
}

interface SchoolWithCounts extends School {
  teachers_count?: number;
  students_count?: number;
}

export const DeveloperPanel: React.FC<DeveloperPanelProps> = ({ activeTab, onNavigate }) => {
  const { profile } = useAuth();
  const [schools, setSchools] = useState<SchoolWithCounts[]>([]);
  const [principals, setPrincipals] = useState<Profile[]>([]);
  const [waSettings, setWaSettings] = useState<WhatsappSettings[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [totalTeachers, setTotalTeachers] = useState(0);
  const [totalStudents, setTotalStudents] = useState(0);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Filter & Search
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [logSchoolFilter, setLogSchoolFilter] = useState<string>('all');

  // Modal Sekolah
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [schoolForm, setSchoolForm] = useState({
    name: '',
    npsn: '',
    address: '',
    timezone: 'Asia/Jakarta' as SchoolTimezone,
    latitude: '',
    longitude: '',
    gps_radius_meters: '150',
    check_in_time: '07:00',
    late_tolerance_minutes: '15',
    check_out_time: '14:00',
    class_late_tolerance_minutes: '10',
  });
  const [savingSchool, setSavingSchool] = useState(false);

  // Modal Tambah Kepala Sekolah
  const [principalModalOpen, setPrincipalModalOpen] = useState(false);
  const [principalForm, setPrincipalForm] = useState({
    school_id: '',
    full_name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [savingPrincipal, setSavingPrincipal] = useState(false);

  // Modal Reset Password
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);

  // Form WhatsApp
  const [selectedWaSchoolId, setSelectedWaSchoolId] = useState<string>('global');
  const [waForm, setWaForm] = useState({
    provider: 'fonnte' as WaProvider,
    is_enabled: true,
    send_on_check_in: true,
    send_on_late: true,
    send_on_check_out: true,
    message_template:
      'Yth. Orang tua/wali {nama_siswa}, ananda telah {status} di {nama_sekolah} pada {tanggal} pukul {jam}.',
  });
  const [savingWa, setSavingWa] = useState(false);

  const loadAll = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [schoolsRes, profilesRes, teachersRes, studentsRes, waRes, logsRes] = await Promise.all([
        supabase.from('schools').select('*').order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('*')
          .eq('role', 'kepala_sekolah')
          .order('created_at', { ascending: false }),
        supabase.from('teachers').select('id, school_id'),
        supabase.from('students').select('id, school_id'),
        supabase.from('whatsapp_settings').select('*'),
        supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100),
      ]);

      const teacherList = teachersRes.data || [];
      const studentList = studentsRes.data || [];
      setTotalTeachers(teacherList.length);
      setTotalStudents(studentList.length);

      const schoolRows = (schoolsRes.data || []) as School[];
      const enrichedSchools: SchoolWithCounts[] = schoolRows.map((s) => ({
        ...s,
        teachers_count: teacherList.filter((t) => t.school_id === s.id).length,
        students_count: studentList.filter((st) => st.school_id === s.id).length,
      }));
      setSchools(enrichedSchools);
      setPrincipals((profilesRes.data || []) as Profile[]);
      setWaSettings((waRes.data || []) as WhatsappSettings[]);
      setLogs((logsRes.data || []) as ActivityLog[]);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memuat data panel Developer.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Sinkronkan form WhatsApp saat sekolah pilihan berubah
  useEffect(() => {
    const match =
      selectedWaSchoolId === 'global'
        ? waSettings.find((w) => w.school_id === null)
        : waSettings.find((w) => w.school_id === selectedWaSchoolId);

    if (match) {
      setWaForm({
        provider: match.provider,
        is_enabled: match.is_enabled,
        send_on_check_in: match.send_on_check_in,
        send_on_late: match.send_on_late,
        send_on_check_out: match.send_on_check_out,
        message_template: match.message_template,
      });
    } else {
      setWaForm({
        provider: 'fonnte',
        is_enabled: true,
        send_on_check_in: true,
        send_on_late: true,
        send_on_check_out: true,
        message_template:
          'Yth. Orang tua/wali {nama_siswa}, ananda telah {status} di {nama_sekolah} pada {tanggal} pukul {jam}.',
      });
    }
  }, [selectedWaSchoolId, waSettings]);

  const openCreateSchool = () => {
    setEditingSchool(null);
    setSchoolForm({
      name: '',
      npsn: '',
      address: '',
      timezone: 'Asia/Jakarta',
      latitude: '',
      longitude: '',
      gps_radius_meters: '150',
      check_in_time: '07:00',
      late_tolerance_minutes: '15',
      check_out_time: '14:00',
      class_late_tolerance_minutes: '10',
    });
    setSchoolModalOpen(true);
  };

  const openEditSchool = (s: School) => {
    setEditingSchool(s);
    setSchoolForm({
      name: s.name,
      npsn: s.npsn || '',
      address: s.address || '',
      timezone: s.timezone,
      latitude: s.latitude != null ? String(s.latitude) : '',
      longitude: s.longitude != null ? String(s.longitude) : '',
      gps_radius_meters: String(s.gps_radius_meters),
      check_in_time: s.check_in_time.slice(0, 5),
      late_tolerance_minutes: String(s.late_tolerance_minutes),
      check_out_time: s.check_out_time.slice(0, 5),
      class_late_tolerance_minutes: String(s.class_late_tolerance_minutes),
    });
    setSchoolModalOpen(true);
  };

  const handleGetCurrentGPS = () => {
    if (!navigator.geolocation) {
      setFeedback({ ok: false, text: 'Browser tidak mendukung geolokasi GPS.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSchoolForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
      },
      (err) => {
        setFeedback({ ok: false, text: 'Gagal mengambil GPS: ' + err.message });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !profile) return;
    if (!schoolForm.name.trim()) {
      setFeedback({ ok: false, text: 'Nama sekolah wajib diisi.' });
      return;
    }

    setSavingSchool(true);
    setFeedback(null);
    const payload = {
      name: schoolForm.name.trim(),
      npsn: schoolForm.npsn.trim() || null,
      address: schoolForm.address.trim() || null,
      timezone: schoolForm.timezone,
      latitude: schoolForm.latitude.trim() ? Number(schoolForm.latitude) : null,
      longitude: schoolForm.longitude.trim() ? Number(schoolForm.longitude) : null,
      gps_radius_meters: Math.max(10, Number(schoolForm.gps_radius_meters) || 150),
      check_in_time: schoolForm.check_in_time + ':00',
      late_tolerance_minutes: Math.max(0, Number(schoolForm.late_tolerance_minutes) || 0),
      check_out_time: schoolForm.check_out_time + ':00',
      class_late_tolerance_minutes: Math.max(0, Number(schoolForm.class_late_tolerance_minutes) || 10),
    };

    try {
      if (editingSchool) {
        const { error } = await supabase.from('schools').update(payload).eq('id', editingSchool.id);
        if (error) throw error;
        await supabase.from('activity_logs').insert({
          school_id: editingSchool.id,
          actor_id: profile.id,
          action: 'UPDATE_SCHOOL',
          details: { name: payload.name },
        });
        setFeedback({ ok: true, text: `Data sekolah "${payload.name}" berhasil diperbarui.` });
      } else {
        const { data: inserted, error } = await supabase
          .from('schools')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await supabase.from('activity_logs').insert({
          school_id: inserted.id,
          actor_id: profile.id,
          action: 'CREATE_SCHOOL',
          details: { name: payload.name },
        });
        setFeedback({ ok: true, text: `Sekolah "${payload.name}" berhasil ditambahkan.` });
      }
      setSchoolModalOpen(false);
      await loadAll();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan data sekolah.',
      });
    } finally {
      setSavingSchool(false);
    }
  };

  const handleToggleSchoolActive = async (school: School) => {
    if (!supabase || !profile) return;
    const nextState = !school.is_active;
    const { error } = await supabase
      .from('schools')
      .update({ is_active: nextState })
      .eq('id', school.id);

    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }

    await supabase.from('activity_logs').insert({
      school_id: school.id,
      actor_id: profile.id,
      action: nextState ? 'ACTIVATE_SCHOOL' : 'DEACTIVATE_SCHOOL',
      details: { school_name: school.name },
    });
    setFeedback({
      ok: true,
      text: `Sekolah "${school.name}" ${nextState ? 'diaktifkan' : 'dinonaktifkan'}.`,
    });
    await loadAll();
  };

  const handleCreatePrincipal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrincipal(true);
    setFeedback(null);

    const res = await invokeManageAccounts({
      action: 'create_user',
      role: 'kepala_sekolah',
      school_id: principalForm.school_id,
      full_name: principalForm.full_name,
      email: principalForm.email,
      phone: principalForm.phone,
      password: principalForm.password,
    });

    setSavingPrincipal(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal membuat akun Kepala Sekolah.' });
      return;
    }

    setPrincipalModalOpen(false);
    setPrincipalForm({ school_id: '', full_name: '', email: '', phone: '', password: '' });
    setFeedback({
      ok: true,
      text: `Akun Kepala Sekolah (${res.email}) berhasil dibuat. Pengguna wajib mengganti sandi saat login pertama.`,
    });
    await loadAll();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResettingPwd(true);
    const res = await invokeManageAccounts({
      action: 'reset_password',
      target_user_id: resetTarget.id,
      new_password: resetPasswordVal,
    });
    setResettingPwd(false);

    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal mereset kata sandi.' });
      return;
    }

    setResetTarget(null);
    setResetPasswordVal('');
    setFeedback({
      ok: true,
      text: `Kata sandi ${resetTarget.full_name} berhasil direset. Wajib ganti sandi saat login berikutnya.`,
    });
    await loadAll();
  };

  const handleTogglePrincipalStatus = async (p: Profile) => {
    const res = await invokeManageAccounts({
      action: 'toggle_user_status',
      target_user_id: p.id,
      is_active: !p.is_active,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal mengubah status akun.' });
      return;
    }
    setFeedback({
      ok: true,
      text: `Akun ${p.full_name} ${!p.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
    });
    await loadAll();
  };

  const handleSaveWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !profile) return;
    setSavingWa(true);
    setFeedback(null);

    try {
      const targetSchoolId = selectedWaSchoolId === 'global' ? null : selectedWaSchoolId;
      const existing =
        targetSchoolId === null
          ? waSettings.find((w) => w.school_id === null)
          : waSettings.find((w) => w.school_id === targetSchoolId);

      const payload = {
        school_id: targetSchoolId,
        provider: waForm.provider,
        is_enabled: waForm.is_enabled,
        send_on_check_in: waForm.send_on_check_in,
        send_on_late: waForm.send_on_late,
        send_on_check_out: waForm.send_on_check_out,
        message_template: waForm.message_template,
        updated_by: profile.id,
        updated_at: new Date().toISOString(),
      };

      if (existing) {
        const { error } = await supabase
          .from('whatsapp_settings')
          .update(payload)
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('whatsapp_settings').insert(payload);
        if (error) throw error;
      }

      await supabase.from('activity_logs').insert({
        school_id: targetSchoolId,
        actor_id: profile.id,
        action: 'UPDATE_WHATSAPP_SETTINGS',
        details: { provider: waForm.provider, is_enabled: waForm.is_enabled },
      });

      setFeedback({ ok: true, text: 'Pengaturan adapter WhatsApp berhasil disimpan.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan WhatsApp.',
      });
    } finally {
      setSavingWa(false);
    }
  };

  const filteredSchools = schools.filter((s) => {
    const matchSearch =
      !schoolSearch.trim() ||
      s.name.toLowerCase().includes(schoolSearch.toLowerCase()) ||
      (s.npsn || '').includes(schoolSearch);
    const matchFilter =
      schoolFilter === 'all' ||
      (schoolFilter === 'active' && s.is_active) ||
      (schoolFilter === 'inactive' && !s.is_active);
    return matchSearch && matchFilter;
  });

  const activeSchoolsCount = schools.filter((s) => s.is_active).length;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current hover:opacity-70"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: DASHBOARD SEMUA SEKOLAH */}
      {activeTab === 'dev-overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Pusat Kontrol Multi-Sekolah
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Pantau seluruh sekolah terdaftar, akun kepala sekolah, dan log aktivitas sistem.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadAll}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Segarkan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNavigate('dev-schools');
                  openCreateSchool();
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[40px]"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Sekolah</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-100">Sekolah Terdaftar</span>
                <Building2 className="h-5 w-5 text-sky-100" />
              </div>
              <p className="mt-3 text-3xl font-bold font-mono-tabular">{schools.length}</p>
              <p className="mt-1 text-xs text-sky-100">
                {activeSchoolsCount} aktif · {schools.length - activeSchoolsCount} nonaktif
              </p>
            </div>

            <div className="rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-100">Kepala Sekolah</span>
                <Users className="h-5 w-5 text-emerald-100" />
              </div>
              <p className="mt-3 text-3xl font-bold font-mono-tabular">{principals.length}</p>
              <p className="mt-1 text-xs text-emerald-100">Akun penanggung jawab</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Total Guru &amp; Siswa</span>
                <Users className="h-5 w-5 text-slate-400" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
                {totalTeachers + totalStudents}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {totalTeachers} guru · {totalStudents} siswa
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Log Aktivitas</span>
                <Activity className="h-5 w-5 text-slate-400" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
                {logs.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">100 kejadian terakhir</p>
            </div>
          </div>

          {/* Tabel Ringkas Sekolah */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">Daftar Sekolah Terdaftar</h2>
              <button
                type="button"
                onClick={() => onNavigate('dev-schools')}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                Kelola Semua Sekolah →
              </button>
            </div>
            {schools.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-slate-600">
                  Belum ada sekolah yang terdaftar.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('dev-schools');
                    openCreateSchool();
                  }}
                  className="mt-3 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>Daftarkan Sekolah Pertama</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Sekolah</th>
                      <th className="px-4 py-3">Zona Waktu</th>
                      <th className="px-4 py-3">Jam Operasional</th>
                      <th className="px-4 py-3 text-right">Guru / Siswa</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schools.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/80">
                        <td className="px-6 py-3.5">
                          <p className="font-semibold text-slate-900">{s.name}</p>
                          <p className="text-xs text-slate-500">
                            {s.npsn ? `NPSN ${s.npsn}` : 'NPSN belum diisi'}
                            {s.address ? ` · ${s.address}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {TIMEZONE_LABELS[s.timezone]}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-mono-tabular text-slate-700">
                          {s.check_in_time.slice(0, 5)} – {s.check_out_time.slice(0, 5)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs font-mono-tabular text-slate-700">
                          {s.teachers_count ?? 0} / {s.students_count ?? 0}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold">
                          <span className={s.is_active ? 'text-emerald-700' : 'text-rose-700'}>
                            {s.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: KELOLA SEKOLAH */}
      {activeTab === 'dev-schools' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Kelola Sekolah</h1>
              <p className="mt-1 text-sm text-slate-600">
                Tambah, ubah konfigurasi jam &amp; GPS, atau nonaktifkan sekolah.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateSchool}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Sekolah Baru</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={schoolSearch}
                onChange={(e) => setSchoolSearch(e.target.value)}
                placeholder="Cari nama sekolah atau NPSN..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm focus:border-sky-600 focus:outline-none min-h-[42px]"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'active', label: 'Aktif' },
                { id: 'inactive', label: 'Nonaktif' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSchoolFilter(f.id as 'all' | 'active' | 'inactive')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    schoolFilter === f.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {filteredSchools.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tidak ada data sekolah yang sesuai filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Nama Sekolah &amp; Alamat</th>
                      <th className="px-4 py-3">Zona &amp; Jam</th>
                      <th className="px-4 py-3">Koordinat &amp; Radius GPS</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSchools.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-4">
                          <p className="font-semibold text-slate-900">{s.name}</p>
                          <p className="text-xs text-slate-500">
                            {s.npsn ? `NPSN ${s.npsn}` : 'Tanpa NPSN'}
                            {s.address ? ` · ${s.address}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-700">
                          <p className="font-medium">{TIMEZONE_LABELS[s.timezone]}</p>
                          <p className="font-mono-tabular text-slate-500 mt-0.5">
                            Masuk {s.check_in_time.slice(0, 5)} (+{s.late_tolerance_minutes}m) ·
                            Pulang {s.check_out_time.slice(0, 5)}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-xs font-mono-tabular text-slate-600">
                          {s.latitude != null && s.longitude != null
                            ? `${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)} · ${s.gps_radius_meters}m`
                            : `Belum diatur · ${s.gps_radius_meters}m`}
                        </td>
                        <td className="px-4 py-4 text-xs font-semibold">
                          <span className={s.is_active ? 'text-emerald-700' : 'text-rose-700'}>
                            {s.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => openEditSchool(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSchoolActive(s)}
                            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                              s.is_active
                                ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>{s.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AKUN KEPALA SEKOLAH */}
      {activeTab === 'dev-principals' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Akun Kepala Sekolah
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Pendaftaran &amp; reset akun Kepala Sekolah diproses melalui Edge Function terverifikasi.
              </p>
            </div>
            <button
              type="button"
              disabled={schools.length === 0}
              onClick={() => {
                setPrincipalForm({
                  school_id: schools[0]?.id || '',
                  full_name: '',
                  email: '',
                  phone: '',
                  password: '',
                });
                setPrincipalModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[42px]"
            >
              <UserPlus className="h-4 w-4" />
              <span>Daftarkan Kepala Sekolah</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {principals.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada akun Kepala Sekolah terdaftar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Nama &amp; Email Login</th>
                      <th className="px-4 py-3">Sekolah</th>
                      <th className="px-4 py-3">Status Sandi</th>
                      <th className="px-4 py-3">Status Akun</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {principals.map((p) => {
                      const schoolName =
                        schools.find((s) => s.id === p.school_id)?.name || 'Sekolah Tidak Ditemukan';
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-4">
                            <p className="font-semibold text-slate-900">{p.full_name}</p>
                            <p className="text-xs font-mono text-slate-500">{p.login_identifier}</p>
                          </td>
                          <td className="px-4 py-4 text-xs font-medium text-slate-700">
                            {schoolName}
                          </td>
                          <td className="px-4 py-4 text-xs text-slate-600">
                            {p.must_change_password ? 'Wajib Ganti Saat Login' : 'Sandi Pribadi Aktif'}
                          </td>
                          <td className="px-4 py-4 text-xs font-semibold">
                            <span className={p.is_active ? 'text-emerald-700' : 'text-rose-700'}>
                              {p.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(p);
                                setResetPasswordVal('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>Reset Sandi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePrincipalStatus(p)}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                                p.is_active
                                  ? 'border border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              <span>{p.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PENGATURAN WHATSAPP */}
      {activeTab === 'dev-whatsapp' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Koneksi &amp; Adapter WhatsApp
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Pilih gateway Fonnte atau WhatsApp Cloud API Resmi. Token API disimpan aman sebagai
              secret di Edge Function Supabase.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleSaveWhatsapp}
              className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Cakupan Pengaturan
                </label>
                <select
                  value={selectedWaSchoolId}
                  onChange={(e) => setSelectedWaSchoolId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm min-h-[44px]"
                >
                  <option value="global">Default Global (Semua Sekolah)</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      Khusus Sekolah: {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Provider / Adapter WhatsApp
                  </label>
                  <select
                    value={waForm.provider}
                    onChange={(e) =>
                      setWaForm((prev) => ({ ...prev, provider: e.target.value as WaProvider }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm min-h-[44px]"
                  >
                    <option value="fonnte">Fonnte Gateway</option>
                    <option value="whatsapp_cloud">WhatsApp Cloud API Resmi (Meta)</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <label className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 cursor-pointer min-h-[44px]">
                    <span className="text-sm font-semibold text-slate-800">
                      Aktifkan Notifikasi WA
                    </span>
                    <input
                      type="checkbox"
                      checked={waForm.is_enabled}
                      onChange={(e) =>
                        setWaForm((prev) => ({ ...prev, is_enabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-sky-600"
                    />
                  </label>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Kirim Otomatis Saat Siswa:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { key: 'send_on_check_in', label: 'Datang Tepat Waktu' },
                    { key: 'send_on_late', label: 'Datang Terlambat' },
                    { key: 'send_on_check_out', label: 'Pulang Sekolah' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={waForm[item.key as keyof typeof waForm] as boolean}
                        onChange={(e) =>
                          setWaForm((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-sky-600"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Template Pesan Notifikasi
                </label>
                <textarea
                  rows={3}
                  value={waForm.message_template}
                  onChange={(e) =>
                    setWaForm((prev) => ({ ...prev, message_template: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-sky-600 focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Placeholder tersedia:{' '}
                  <span className="font-mono text-slate-700">
                    {'{nama_siswa} {status} {nama_sekolah} {tanggal} {jam}'}
                  </span>
                </p>
              </div>

              <button
                type="submit"
                disabled={savingWa}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[44px]"
              >
                <Check className="h-4 w-4" />
                <span>{savingWa ? 'Menyimpan...' : 'Simpan Konfigurasi WhatsApp'}</span>
              </button>
            </form>

            <aside className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-slate-900">
                <MessageSquare className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold">Keamanan Token API</h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Sesuai arsitektur keamanan, token Fonnte atau Access Token Meta Cloud API tidak
                disimpan di tabel database yang dapat dibaca browser. Atur token pada{' '}
                <strong>Supabase Dashboard → Edge Functions → Secrets</strong>:
              </p>
              <div className="rounded-lg bg-slate-950 p-3.5 text-[11px] font-mono text-slate-200 space-y-1">
                <p>FONNTE_TOKEN=...</p>
                <p>WA_CLOUD_ACCESS_TOKEN=...</p>
                <p>WA_CLOUD_PHONE_NUMBER_ID=...</p>
                <p>WA_CLOUD_TEMPLATE_NAME=...</p>
              </div>
            </aside>
          </div>

          <WhatsappQueuePanel />
        </div>
      )}

      {/* TAB 5: LOG AKTIVITAS */}
      {activeTab === 'dev-logs' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Log Aktivitas Sistem
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Riwayat operasi pengelolaan sekolah, akun, dan pengaturan sistem.
              </p>
            </div>

            <select
              value={logSchoolFilter}
              onChange={(e) => setLogSchoolFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
            >
              <option value="all">Semua Sekolah</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-6 py-3">Waktu</th>
                    <th className="px-4 py-3">Aksi</th>
                    <th className="px-4 py-3">Sekolah</th>
                    <th className="px-6 py-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs
                    .filter((l) => logSchoolFilter === 'all' || l.school_id === logSchoolFilter)
                    .map((l) => {
                      const sName = schools.find((s) => s.id === l.school_id)?.name || 'Sistem Global';
                      return (
                        <tr key={l.id} className="hover:bg-slate-50/70">
                          <td className="px-6 py-3 font-mono-tabular text-slate-600 whitespace-nowrap">
                            {new Date(l.created_at).toLocaleString('id-ID')}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                            {l.action}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{sName}</td>
                          <td className="px-6 py-3 font-mono text-slate-500">
                            {l.details ? JSON.stringify(l.details) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / UBAH SEKOLAH */}
      {schoolModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-lg font-bold text-slate-900">
                {editingSchool ? 'Ubah Data Sekolah' : 'Tambah Sekolah Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSchool} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Sekolah *
                  </label>
                  <input
                    required
                    value={schoolForm.name}
                    onChange={(e) => setSchoolForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Contoh: SMA Negeri 1 Nusantara"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN</label>
                  <input
                    value={schoolForm.npsn}
                    onChange={(e) => setSchoolForm((p) => ({ ...p, npsn: e.target.value }))}
                    placeholder="8 digit NPSN"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                <input
                  value={schoolForm.address}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Alamat lengkap sekolah"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Zona Waktu
                  </label>
                  <select
                    value={schoolForm.timezone}
                    onChange={(e) =>
                      setSchoolForm((p) => ({ ...p, timezone: e.target.value as SchoolTimezone }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                  >
                    <option value="Asia/Jakarta">WIB (UTC+7)</option>
                    <option value="Asia/Makassar">WITA (UTC+8)</option>
                    <option value="Asia/Jayapura">WIT (UTC+9)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Masuk Gerbang
                  </label>
                  <input
                    type="time"
                    value={schoolForm.check_in_time}
                    onChange={(e) => setSchoolForm((p) => ({ ...p, check_in_time: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Pulang Gerbang
                  </label>
                  <input
                    type="time"
                    value={schoolForm.check_out_time}
                    onChange={(e) =>
                      setSchoolForm((p) => ({ ...p, check_out_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Toleransi Terlambat Gerbang (menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={schoolForm.late_tolerance_minutes}
                    onChange={(e) =>
                      setSchoolForm((p) => ({ ...p, late_tolerance_minutes: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Toleransi Masuk Kelas (menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={schoolForm.class_late_tolerance_minutes}
                    onChange={(e) =>
                      setSchoolForm((p) => ({ ...p, class_late_tolerance_minutes: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Radius GPS (meter)
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={schoolForm.gps_radius_meters}
                    onChange={(e) =>
                      setSchoolForm((p) => ({ ...p, gps_radius_meters: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Latitude GPS
                  </label>
                  <input
                    value={schoolForm.latitude}
                    onChange={(e) => setSchoolForm((p) => ({ ...p, latitude: e.target.value }))}
                    placeholder="-6.200000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Longitude GPS
                  </label>
                  <input
                    value={schoolForm.longitude}
                    onChange={(e) => setSchoolForm((p) => ({ ...p, longitude: e.target.value }))}
                    placeholder="106.816666"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleGetCurrentGPS}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 min-h-[42px]"
                >
                  <MapPin className="h-4 w-4 text-sky-600" />
                  <span>Ambil GPS Saat Ini</span>
                </button>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setSchoolModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[42px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSchool}
                  className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[42px]"
                >
                  {savingSchool ? 'Menyimpan...' : 'Simpan Sekolah'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DAFTARKAN KEPALA SEKOLAH */}
      {principalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h2 className="text-lg font-bold text-slate-900">Daftarkan Kepala Sekolah</h2>
              <button
                type="button"
                onClick={() => setPrincipalModalOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePrincipal} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Sekolah *
                </label>
                <select
                  required
                  value={principalForm.school_id}
                  onChange={(e) =>
                    setPrincipalForm((p) => ({ ...p, school_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={principalForm.full_name}
                  onChange={(e) =>
                    setPrincipalForm((p) => ({ ...p, full_name: e.target.value }))
                  }
                  placeholder="Nama Kepala Sekolah"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Login *
                </label>
                <input
                  type="email"
                  required
                  value={principalForm.email}
                  onChange={(e) => setPrincipalForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="kepsek@sekolah.sch.id"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  No. HP / WhatsApp
                </label>
                <input
                  value={principalForm.phone}
                  onChange={(e) => setPrincipalForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="0812..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Sementara (Min. 8 Karakter) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={principalForm.password}
                  onChange={(e) =>
                    setPrincipalForm((p) => ({ ...p, password: e.target.value }))
                  }
                  placeholder="Minimal 8 karakter"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setPrincipalModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 min-h-[42px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPrincipal}
                  className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[42px]"
                >
                  {savingPrincipal ? 'Mendaftarkan...' : 'Buat Akun Kepala Sekolah'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RESET PASSWORD */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Reset Kata Sandi</h2>
            <p className="mt-1 text-xs text-slate-600">
              Akun: <strong>{resetTarget.full_name}</strong> ({resetTarget.login_identifier})
            </p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Sementara Baru (Min. 8 Karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 min-h-[42px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resettingPwd}
                  className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
                >
                  {resettingPwd ? 'Mereset...' : 'Reset Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
