import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  DAY_LABELS,
  TIMEZONE_LABELS,
  type ClassAttendanceStatus,
  type ClassSession,
  type ClassroomScanRpcResult,
  type Schedule,
  type Teacher,
} from '../../types/database';
import { CameraQrScanner } from '../qr/CameraQrScanner';

interface StudentChecklistRow {
  attendance_id: string;
  student_id: string;
  full_name: string;
  nis: string;
  photo_url: string | null;
  status: ClassAttendanceStatus;
  gate_warning: boolean;
  notes: string;
}

interface GuruScheduleItem extends Schedule {
  classroom_name?: string;
  subject_name?: string;
}

interface GuruSessionHistory extends ClassSession {
  classroom_name?: string;
  subject_name?: string;
}

function calcDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const GuruClassroomPanel: React.FC<{ mode: 'scan' | 'schedule' }> = ({ mode }) => {
  const { profile, school } = useAuth();
  const schoolId = profile?.school_id || '';
  const tz = school?.timezone || 'Asia/Jakarta';

  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [schedules, setSchedules] = useState<GuruScheduleItem[]>([]);
  const [sessionsHistory, setSessionsHistory] = useState<GuruSessionHistory[]>([]);
  const [loading, setLoading] = useState(true);

  // GPS state
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(
    null
  );
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Active classroom scan & student checklist
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ClassroomScanRpcResult | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionMeta, setActiveSessionMeta] = useState<{
    classroomName: string;
    subjectName: string;
    timeRange: string;
    isSubmitted: boolean;
  } | null>(null);
  const [studentRows, setStudentRows] = useState<StudentChecklistRow[]>([]);
  const [initialStatuses, setInitialStatuses] = useState<Record<string, ClassAttendanceStatus>>({});
  const [editReason, setEditReason] = useState('');
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Perangkat/browser Anda tidak mendukung GPS.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsError('Gagal mendapatkan lokasi GPS: ' + err.message);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );
  }, []);

  const loadGuruSchedules = useCallback(async () => {
    if (!supabase || !profile?.id || !schoolId) return;
    setLoading(true);
    const { data: tch } = await supabase
      .from('teachers')
      .select('*')
      .eq('profile_id', profile.id)
      .eq('school_id', schoolId)
      .maybeSingle();

    const typedTeacher = tch as Teacher | null;
    setTeacher(typedTeacher);

    if (typedTeacher) {
      const [schRes, sessRes] = await Promise.all([
        supabase
          .from('schedules')
          .select('*, classrooms(name), subjects(name)')
          .eq('school_id', schoolId)
          .eq('teacher_id', typedTeacher.id)
          .eq('is_active', true)
          .order('day_of_week')
          .order('start_time'),
        supabase
          .from('class_sessions')
          .select('*, classrooms(name), schedules(subjects(name))')
          .eq('school_id', schoolId)
          .eq('teacher_id', typedTeacher.id)
          .order('session_date', { ascending: false })
          .order('checked_in_at', { ascending: false })
          .limit(30),
      ]);

      const mappedSchedules: GuruScheduleItem[] = (schRes.data || []).map(
        (r: Record<string, unknown>) => ({
          ...(r as unknown as Schedule),
          classroom_name: (r.classrooms as { name?: string } | null)?.name || 'Kelas',
          subject_name: (r.subjects as { name?: string } | null)?.name || 'Mapel',
        })
      );
      setSchedules(mappedSchedules);

      const mappedSessions: GuruSessionHistory[] = (sessRes.data || []).map(
        (r: Record<string, unknown>) => ({
          ...(r as unknown as ClassSession),
          classroom_name: (r.classrooms as { name?: string } | null)?.name || 'Kelas',
          subject_name:
            ((r.schedules as { subjects?: { name?: string } | null } | null)?.subjects?.name) ||
            'Mapel',
        })
      );
      setSessionsHistory(mappedSessions);
    }

    setLoading(false);
  }, [profile?.id, schoolId]);

  useEffect(() => {
    loadGuruSchedules();
    if (mode === 'scan') {
      fetchGps();
    }
  }, [loadGuruSchedules, fetchGps, mode]);

  const loadSessionChecklist = async (sessionId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('class_student_attendances')
      .select('id, student_id, status, gate_warning, notes, students(full_name, nis, photo_url)')
      .eq('class_session_id', sessionId);

    if (error) {
      setSaveFeedback({ ok: false, text: 'Gagal memuat daftar siswa: ' + error.message });
      return;
    }

    const mapped: StudentChecklistRow[] = (data || [])
      .map((r: Record<string, unknown>) => {
        const st = r.students as {
          full_name?: string;
          nis?: string;
          photo_url?: string | null;
        } | null;
        return {
          attendance_id: String(r.id),
          student_id: String(r.student_id),
          full_name: st?.full_name || 'Siswa',
          nis: st?.nis || '-',
          photo_url: st?.photo_url || null,
          status: r.status as ClassAttendanceStatus,
          gate_warning: Boolean(r.gate_warning),
          notes: (r.notes as string) || '',
        };
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'));

    const initMap: Record<string, ClassAttendanceStatus> = {};
    mapped.forEach((m) => {
      initMap[m.attendance_id] = m.status;
    });

    setInitialStatuses(initMap);
    setStudentRows(mapped);
  };

  const handleScanClassQr = async (qrToken: string) => {
    if (!supabase || scanning) return;
    setScanning(true);
    setSaveFeedback(null);

    try {
      const requiresGps = school?.latitude != null && school?.longitude != null;
      if (requiresGps && !gpsCoords) {
        setScanResult({
          ok: false,
          code: 'GPS_REQUIRED',
          message:
            'Koordinat GPS Anda belum terbaca. Tekan "Perbarui GPS" terlebih dahulu lalu pindai ulang.',
        });
        fetchGps();
        return;
      }

      const { data, error } = await supabase.rpc('process_classroom_qr_scan', {
        p_qr_token: qrToken,
        p_lat: gpsCoords?.lat ?? null,
        p_lng: gpsCoords?.lng ?? null,
      });

      if (error) {
        setScanResult({ ok: false, message: error.message });
        return;
      }

      const res = data as ClassroomScanRpcResult;
      setScanResult(res);

      if (res.ok && res.session_id) {
        setActiveSessionId(res.session_id);
        setActiveSessionMeta({
          classroomName: res.classroom_name || 'Kelas',
          subjectName: res.subject_name || 'Mata Pelajaran',
          timeRange: `${res.start_time || ''} – ${res.end_time || ''}`,
          isSubmitted: Boolean(res.is_submitted),
        });
        await loadSessionChecklist(res.session_id);
        await loadGuruSchedules();
      }
    } finally {
      setScanning(false);
    }
  };

  const handleStatusChange = (attendanceId: string, status: ClassAttendanceStatus) => {
    setStudentRows((prev) =>
      prev.map((row) => (row.attendance_id === attendanceId ? { ...row, status } : row))
    );
  };

  const handleSaveClassAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeSessionId || !profile) return;

    const changedRows = studentRows.filter(
      (r) => initialStatuses[r.attendance_id] !== r.status
    );

    if (activeSessionMeta?.isSubmitted && changedRows.length > 0 && !editReason.trim()) {
      setSaveFeedback({
        ok: false,
        text: 'Absensi kelas ini sudah pernah disimpan. Masukkan alasan perubahan untuk log audit.',
      });
      return;
    }

    setSavingAttendance(true);
    setSaveFeedback(null);

    try {
      // Simpan status tiap siswa
      for (const row of studentRows) {
        const { error: updErr } = await supabase
          .from('class_student_attendances')
          .update({
            status: row.status,
            notes: row.notes.trim() || null,
            updated_by: profile.id,
          })
          .eq('id', row.attendance_id);
        if (updErr) throw updErr;
      }

      // Tandai sesi telah disimpan
      const { error: sessErr } = await supabase
        .from('class_sessions')
        .update({
          is_submitted: true,
          submitted_at: new Date().toISOString(),
        })
        .eq('id', activeSessionId);
      if (sessErr) throw sessErr;

      // Catat audit log jika mengubah absensi yang sudah tersimpan sebelumnya
      if (activeSessionMeta?.isSubmitted && changedRows.length > 0) {
        const auditPayloads = changedRows.map((row) => ({
          school_id: schoolId,
          entity_type: 'class_attendance',
          record_id: row.attendance_id,
          changed_by: profile.id,
          previous_value: { status: initialStatuses[row.attendance_id] },
          new_value: { status: row.status },
          reason: editReason.trim(),
        }));
        await supabase.from('attendance_audit_logs').insert(auditPayloads);
      }

      const nextInit: Record<string, ClassAttendanceStatus> = {};
      studentRows.forEach((r) => {
        nextInit[r.attendance_id] = r.status;
      });
      setInitialStatuses(nextInit);
      setActiveSessionMeta((prev) => (prev ? { ...prev, isSubmitted: true } : prev));
      setEditReason('');
      setSaveFeedback({
        ok: true,
        text: `Absensi ${studentRows.length} siswa di kelas ${activeSessionMeta?.classroomName} berhasil disimpan.`,
      });
      await loadGuruSchedules();
    } catch (err) {
      setSaveFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan absensi kelas.',
      });
    } finally {
      setSavingAttendance(false);
    }
  };

  const estimatedDistance =
    gpsCoords && school?.latitude != null && school?.longitude != null
      ? Math.round(calcDistanceMeters(school.latitude, school.longitude, gpsCoords.lat, gpsCoords.lng))
      : null;

  const withinRadius =
    estimatedDistance == null || estimatedDistance <= (school?.gps_radius_meters ?? 150);

  if (mode === 'schedule') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Jadwal Mengajar &amp; Riwayat Kelas
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Daftar jadwal mengajar aktif dan sesi kelas yang sudah Anda scan ({TIMEZONE_LABELS[tz]}).
            </p>
          </div>
          <button
            type="button"
            onClick={loadGuruSchedules}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>

        {!loading && !teacher ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            Akun Anda belum ditautkan ke data guru. Hubungi Kepala Sekolah untuk menautkan profil
            guru.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
                <Calendar className="h-4 w-4 text-sky-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Jadwal Mengajar ({schedules.length})
                </h2>
              </div>
              {schedules.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada jadwal mengajar yang ditetapkan untuk Anda.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {schedules.map((sch) => (
                    <div key={sch.id} className="flex items-center justify-between px-6 py-3.5">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {sch.classroom_name} · {sch.subject_name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {DAY_LABELS[sch.day_of_week]}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-sky-700">
                        {sch.start_time.slice(0, 5)} – {sch.end_time.slice(0, 5)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
                <Clock className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Riwayat Masuk Kelas ({sessionsHistory.length})
                </h2>
              </div>
              {sessionsHistory.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada riwayat scan QR kelas.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sessionsHistory.map((sess) => (
                    <div key={sess.id} className="flex items-center justify-between px-6 py-3.5">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {sess.classroom_name} · {sess.subject_name}
                        </p>
                        <p className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                          {sess.session_date} · Masuk{' '}
                          {new Intl.DateTimeFormat('id-ID', {
                            timeZone: tz,
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          }).format(new Date(sess.checked_in_at))}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          sess.is_submitted ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {sess.is_submitted ? 'Tersimpan' : 'Belum Disimpan'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    );
  }

  // MODE SCAN QR KELAS & ABSENSI SISWA
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Scan QR Kelas &amp; Absensi Siswa
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Scan QR ruangan kelas saat jadwal dimulai. Sistem memverifikasi jadwal Anda dan jarak
            GPS dalam radius sekolah.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchGps}
          disabled={gpsLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[42px]"
        >
          <LocateFixed className={`h-4 w-4 text-sky-600 ${gpsLoading ? 'animate-spin' : ''}`} />
          <span>{gpsLoading ? 'Mencari GPS...' : 'Perbarui Lokasi GPS'}</span>
        </button>
      </div>

      {/* Status Lokasi GPS */}
      <div
        className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
          gpsError
            ? 'border-rose-200 bg-rose-50 text-rose-800'
            : !withinRadius
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-white text-slate-700'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <MapPin className="h-4 w-4 text-sky-600 shrink-0" />
          {gpsError ? (
            <span className="font-semibold">{gpsError}</span>
          ) : gpsCoords ? (
            <span>
              GPS Perangkat:{' '}
              <strong className="font-mono-tabular">
                {gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)}
              </strong>{' '}
              (akurasi ±{gpsCoords.accuracy}m)
              {estimatedDistance != null && (
                <>
                  {' '}
                  · Jarak ke sekolah:{' '}
                  <strong className="font-mono-tabular">{estimatedDistance}m</strong> (batas{' '}
                  {school?.gps_radius_meters}m)
                </>
              )}
            </span>
          ) : (
            <span>Mengambil koordinat GPS perangkat...</span>
          )}
        </div>
        {estimatedDistance != null && (
          <span className={`font-bold ${withinRadius ? 'text-emerald-700' : 'text-rose-700'}`}>
            {withinRadius ? 'Di Dalam Radius Sekolah' : 'Di Luar Radius Sekolah'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scanner Kiri */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <CameraQrScanner
              onScanToken={handleScanClassQr}
              disabled={scanning || !teacher}
              placeholder="Tempel token QR ruangan kelas lalu Enter..."
            />
          </div>

          {scanResult && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                scanResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {scanResult.ok ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0" />
                )}
                <div>
                  <p className="font-bold text-sm">
                    {scanResult.ok ? 'Verifikasi Kelas Berhasil' : 'Verifikasi Kelas Ditolak'}
                  </p>
                  <p className="mt-1 leading-relaxed">{scanResult.message}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Daftar Absensi Siswa Kanan */}
        <div className="lg:col-span-7">
          {!activeSessionId || !activeSessionMeta ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-sm font-bold text-slate-800">
                Belum Ada Kelas yang Dipindai
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Pindai QR yang tertempel di ruang kelas pada jam pelajaran Anda. Daftar siswa akan
                otomatis muncul dengan status awal Hadir.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleSaveClassAttendance}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 bg-slate-50">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {activeSessionMeta.classroomName} · {activeSessionMeta.subjectName}
                  </h2>
                  <p className="text-xs font-mono-tabular text-slate-500">
                    Jam {activeSessionMeta.timeRange} · {studentRows.length} siswa · default Hadir
                  </p>
                </div>
                <span
                  className={`text-xs font-bold ${
                    activeSessionMeta.isSubmitted ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {activeSessionMeta.isSubmitted ? 'Sudah Tersimpan' : 'Belum Disimpan'}
                </span>
              </div>

              {saveFeedback && (
                <div
                  className={`mx-6 mt-4 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                    saveFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {saveFeedback.text}
                </div>
              )}

              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {studentRows.map((row) => (
                  <div
                    key={row.attendance_id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-slate-900">{row.full_name}</p>
                        {row.gate_warning && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Belum scan gerbang</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-500">NIS {row.nis}</p>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
                      {(
                        [
                          { id: 'hadir', label: 'Hadir', activeCls: 'bg-emerald-600 text-white' },
                          { id: 'sakit', label: 'Sakit', activeCls: 'bg-sky-600 text-white' },
                          { id: 'izin', label: 'Izin', activeCls: 'bg-amber-600 text-white' },
                          { id: 'alpa', label: 'Alpa', activeCls: 'bg-rose-600 text-white' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleStatusChange(row.attendance_id, opt.id)}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                            row.status === opt.id
                              ? opt.activeCls
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 space-y-3">
                {activeSessionMeta.isSubmitted && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Alasan Perubahan (Wajib untuk Log Audit jika mengubah data tersimpan)
                    </label>
                    <input
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="Contoh: Ralat siswa terlambat masuk kelas / surat izin menyusul"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs min-h-[40px]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingAttendance || studentRows.length === 0}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-sky-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[44px]"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingAttendance ? 'Menyimpan...' : 'Simpan Absensi Kelas'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
