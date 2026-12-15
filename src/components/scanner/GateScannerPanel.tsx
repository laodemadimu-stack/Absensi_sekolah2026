import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GraduationCap,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { invokeSendWhatsappQueue } from '../../lib/edgeFunctions';
import { supabase } from '../../lib/supabase';
import { TIMEZONE_LABELS, type GateScanRpcResult } from '../../types/database';
import { CameraQrScanner } from '../qr/CameraQrScanner';

interface GateLogRow {
  id: string;
  entity_type: 'student' | 'teacher';
  full_name: string;
  subtitle: string;
  check_in_at: string | null;
  check_in_status: string | null;
  check_out_at: string | null;
  early_leave_approved?: boolean;
}

function playFeedbackTone(success: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = success ? 880 : 300;
    osc.type = success ? 'sine' : 'square';
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.14 : 0.28));
  } catch {
    // abaikan jika audio diblokir browser
  }
}

export const GateScannerPanel: React.FC = () => {
  const { profile, school } = useAuth();
  const schoolId = profile?.school_id || '';
  const tz = school?.timezone || 'Asia/Jakarta';

  const [scanMode, setScanMode] = useState<'auto' | 'in' | 'out'>('auto');
  const [processing, setProcessing] = useState(false);
  const [lastResult, setLastResult] = useState<GateScanRpcResult | null>(null);
  const [todayLogs, setTodayLogs] = useState<GateLogRow[]>([]);
  const [logFilter, setLogFilter] = useState<'all' | 'student' | 'teacher'>('all');

  // Dialog Izin Pulang Awal
  const [earlyLeaveToken, setEarlyLeaveToken] = useState<string | null>(null);
  const [earlyLeavePerson, setEarlyLeavePerson] = useState<string>('');
  const [earlyLeaveReason, setEarlyLeaveReason] = useState('');

  const loadTodayLogs = useCallback(async () => {
    if (!supabase || !schoolId) return;
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());

    const [sRes, tRes] = await Promise.all([
      supabase
        .from('student_gate_attendances')
        .select('id, check_in_at, check_in_status, check_out_at, early_leave_approved, students(full_name, nis, classrooms(name))')
        .eq('school_id', schoolId)
        .eq('attendance_date', todayStr)
        .order('updated_at', { ascending: false })
        .limit(60),
      supabase
        .from('teacher_gate_attendances')
        .select('id, check_in_at, check_in_status, check_out_at, teachers(full_name, nip)')
        .eq('school_id', schoolId)
        .eq('attendance_date', todayStr)
        .order('updated_at', { ascending: false })
        .limit(40),
    ]);

    const rows: GateLogRow[] = [];

    (sRes.data || []).forEach((row: Record<string, unknown>) => {
      const st = row.students as { full_name?: string; nis?: string; classrooms?: { name?: string } | null } | null;
      rows.push({
        id: String(row.id),
        entity_type: 'student',
        full_name: st?.full_name || 'Siswa',
        subtitle: `${st?.classrooms?.name || 'Siswa'} · NIS ${st?.nis || '-'}`,
        check_in_at: row.check_in_at as string | null,
        check_in_status: row.check_in_status as string | null,
        check_out_at: row.check_out_at as string | null,
        early_leave_approved: Boolean(row.early_leave_approved),
      });
    });

    (tRes.data || []).forEach((row: Record<string, unknown>) => {
      const tch = row.teachers as { full_name?: string; nip?: string } | null;
      rows.push({
        id: String(row.id),
        entity_type: 'teacher',
        full_name: tch?.full_name || 'Guru',
        subtitle: tch?.nip ? `Guru · NIP ${tch.nip}` : 'Guru',
        check_in_at: row.check_in_at as string | null,
        check_in_status: row.check_in_status as string | null,
        check_out_at: row.check_out_at as string | null,
      });
    });

    rows.sort((a, b) => {
      const ta = new Date(a.check_out_at || a.check_in_at || 0).getTime();
      const tb = new Date(b.check_out_at || b.check_in_at || 0).getTime();
      return tb - ta;
    });

    setTodayLogs(rows);
  }, [schoolId, tz]);

  useEffect(() => {
    loadTodayLogs();

    if (!supabase || !schoolId) return;
    const channel = supabase
      .channel(`gate-logs-${schoolId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_gate_attendances', filter: `school_id=eq.${schoolId}` },
        () => loadTodayLogs()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'teacher_gate_attendances', filter: `school_id=eq.${schoolId}` },
        () => loadTodayLogs()
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadTodayLogs, schoolId]);

  const executeScan = async (token: string, reason?: string) => {
    if (!supabase || processing) return;
    setProcessing(true);
    try {
      const { data, error } = await supabase.rpc('process_gate_qr_scan', {
        p_qr_token: token,
        p_scan_mode: scanMode,
        p_early_leave_reason: reason || null,
      });

      if (error) {
        playFeedbackTone(false);
        setLastResult({
          ok: false,
          message: 'Gagal memproses scan: ' + error.message,
        });
        return;
      }

      const res = data as GateScanRpcResult;
      setLastResult(res);
      playFeedbackTone(res.ok);

      if (
        !res.ok &&
        (res.code === 'EARLY_LEAVE_REQUIRED' || res.code === 'EARLY_LEAVE_NOT_ALLOWED')
      ) {
        setEarlyLeaveToken(token);
        setEarlyLeavePerson(res.full_name || 'Pengguna');
        setEarlyLeaveReason('');
      } else if (res.ok) {
        await loadTodayLogs();
        if (res.entity_type === 'student' && res.attendance_id) {
          invokeSendWhatsappQueue({
            school_id: schoolId,
            attendance_id: res.attendance_id,
            force_retry: true,
          }).catch(() => {
            // Abaikan error pengiriman WA agar hasil scan tetap aman tersimpan
          });
        }
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmEarlyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!earlyLeaveToken || !earlyLeaveReason.trim()) return;
    const token = earlyLeaveToken;
    const reason = earlyLeaveReason.trim();
    setEarlyLeaveToken(null);
    await executeScan(token, reason);
  };

  const formatTime = (iso: string | null) => {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  };

  const filteredLogs = todayLogs.filter(
    (row) => logFilter === 'all' || row.entity_type === logFilter
  );

  return (
    <div className="space-y-6">
      {/* Header Scanner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Scanner Gerbang Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {school?.name} · Masuk {school?.check_in_time.slice(0, 5)} (toleransi{' '}
            {school?.late_tolerance_minutes}m) · Pulang {school?.check_out_time.slice(0, 5)} ·{' '}
            {TIMEZONE_LABELS[tz]}
          </p>
        </div>

        {/* Mode Scan Segmented Control */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            { id: 'auto', label: 'Otomatis' },
            { id: 'in', label: 'Hanya Datang' },
            { id: 'out', label: 'Hanya Pulang' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setScanMode(m.id as 'auto' | 'in' | 'out')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                scanMode === m.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid Utama: Scanner Kiri + Kartu Hasil & Riwayat Kanan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <CameraQrScanner
              onScanToken={(tok) => executeScan(tok)}
              disabled={processing}
              placeholder="Scan USB / ketik token kartu QR lalu Enter..."
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          {/* Kartu Hasil Scan Terakhir (Menampilkan Nama & Foto) */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wide">
              Hasil Pemindaian Terakhir
            </h2>

            {!lastResult ? (
              <div className="mt-4 flex items-center gap-4 py-4 text-slate-500">
                <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                  <UserCheck className="h-8 w-8" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700">Siap Memindai Kartu QR</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Arahkan kartu QR siswa atau guru ke kamera. Nama, foto, dan status kehadiran
                    akan tampil otomatis di sini.
                  </p>
                </div>
              </div>
            ) : (
              <div
                className={`mt-4 rounded-xl border p-4 ${
                  lastResult.ok
                    ? lastResult.status === 'terlambat'
                      ? 'border-amber-200 bg-amber-50'
                      : 'border-emerald-200 bg-emerald-50'
                    : 'border-rose-200 bg-rose-50'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Foto Siswa / Guru */}
                  {lastResult.photo_url ? (
                    <img
                      src={lastResult.photo_url}
                      alt={lastResult.full_name || 'Foto'}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-xl object-cover border border-white shadow-xs shrink-0"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-white text-2xl font-bold text-slate-700 border border-slate-200">
                      {(lastResult.full_name || '?').charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      {lastResult.ok ? (
                        lastResult.status === 'terlambat' ? (
                          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                        )
                      ) : (
                        <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0" />
                      )}
                      <span
                        className={`text-xs font-bold ${
                          lastResult.ok
                            ? lastResult.status === 'terlambat'
                              ? 'text-amber-800'
                              : 'text-emerald-800'
                            : 'text-rose-800'
                        }`}
                      >
                        {lastResult.ok
                          ? lastResult.status === 'terlambat'
                            ? 'TERLAMBAT'
                            : lastResult.action === 'check_out'
                              ? 'PULANG TERCATAT'
                              : 'DATANG TEPAT WAKTU'
                          : 'SCAN DITOLAK'}
                      </span>
                      {lastResult.local_time && (
                        <span className="ml-auto font-mono-tabular text-xs font-bold text-slate-700">
                          {lastResult.local_time}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1 text-lg font-bold text-slate-900 truncate">
                      {lastResult.full_name || 'Kartu Tidak Dikenal'}
                    </h3>
                    {lastResult.subtitle && (
                      <p className="text-xs font-medium text-slate-600">{lastResult.subtitle}</p>
                    )}
                    <p className="mt-1.5 text-xs font-semibold text-slate-800">
                      {lastResult.message}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Riwayat Scan Gerbang Hari Ini */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-sky-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Absensi Gerbang Hari Ini ({filteredLogs.length})
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {[
                    { id: 'all', label: 'Semua' },
                    { id: 'student', label: 'Siswa' },
                    { id: 'teacher', label: 'Guru' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLogFilter(f.id as 'all' | 'student' | 'teacher')}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                        logFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={loadTodayLogs}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  aria-label="Segarkan riwayat"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada pemindaian kartu QR di gerbang hari ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {filteredLogs.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          row.entity_type === 'student'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {row.entity_type === 'student' ? (
                          <GraduationCap className="h-4 w-4" />
                        ) : (
                          <Users className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {row.full_name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{row.subtitle}</p>
                      </div>
                    </div>

                    <div className="text-right text-xs font-mono-tabular shrink-0">
                      <p
                        className={`font-semibold ${
                          row.check_in_status === 'terlambat'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        Masuk {formatTime(row.check_in_at)}
                        {row.check_in_status === 'terlambat' ? ' (Terlambat)' : ''}
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {row.check_out_at
                          ? `Pulang ${formatTime(row.check_out_at)}${
                              row.early_leave_approved ? ' (Izin Awal)' : ''
                            }`
                          : 'Belum pulang'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modal Izin Pulang Awal */}
      {earlyLeaveToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">Izin Pulang Awal</h2>
              <button
                type="button"
                onClick={() => setEarlyLeaveToken(null)}
                className="text-slate-500 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-600 leading-relaxed">
              Belum memasuki jam pulang ({school?.check_out_time.slice(0, 5)}). Masukkan alasan
              izin pulang awal untuk <strong>{earlyLeavePerson}</strong> agar scan pulang dapat
              disimpan.
            </p>
            <form onSubmit={handleConfirmEarlyLeave} className="mt-4 space-y-4">
              <input
                required
                value={earlyLeaveReason}
                onChange={(e) => setEarlyLeaveReason(e.target.value)}
                placeholder="Contoh: Sakit / Dijemput orang tua / Dispen lomba"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm min-h-[44px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEarlyLeaveToken(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Setujui &amp; Catat Pulang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
