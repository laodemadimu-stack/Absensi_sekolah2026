import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  DAY_LABELS,
  TIMEZONE_LABELS,
  type ClassSession,
  type Classroom,
  type Holiday,
  type Schedule,
  type Subject,
  type Teacher,
} from '../../types/database';

type MonitorColorState = 'green' | 'red' | 'gray';

interface ClassMonitorCard {
  classroomId: string;
  classroomName: string;
  subjectName: string;
  teacherName: string;
  timeRange: string;
  state: MonitorColorState;
  statusLabel: string;
  checkedInTime: string | null;
}

function getSchoolLocalTimeParts(tz: string, dateObj: Date) {
  const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(dateObj);
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(dateObj);

  const hh = Number(timeParts.find((p) => p.type === 'hour')?.value || 0);
  const mm = Number(timeParts.find((p) => p.type === 'minute')?.value || 0);
  const ss = Number(timeParts.find((p) => p.type === 'second')?.value || 0);

  // ISO day of week: 1 = Senin ... 7 = Minggu
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const isoDow = utcDay === 0 ? 7 : utcDay;

  return {
    dateStr,
    isoDow,
    minutesNow: hh * 60 + mm,
    clockFormatted: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
  };
}

function timeToMinutes(hhmmss: string): number {
  const [h, m] = hhmmss.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export const MonitorKelasRealtime: React.FC = () => {
  const { profile, school } = useAuth();
  const schoolId = profile?.school_id || '';
  const tz = school?.timezone || 'Asia/Jakarta';
  const toleranceMinutes = school?.class_late_tolerance_minutes ?? 10;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [todayHoliday, setTodayHoliday] = useState<Holiday | null>(null);
  const [loading, setLoading] = useState(true);

  const localInfo = useMemo(() => getSchoolLocalTimeParts(tz, now), [tz, now]);

  const loadMonitorData = useCallback(async () => {
    if (!supabase || !schoolId) return;
    const todayDate = getSchoolLocalTimeParts(tz, new Date()).dateStr;

    const [cRes, schRes, subRes, tRes, sessRes, holRes] = await Promise.all([
      supabase.from('classrooms').select('*').eq('school_id', schoolId).eq('is_active', true).order('name'),
      supabase.from('schedules').select('*').eq('school_id', schoolId).eq('is_active', true),
      supabase.from('subjects').select('*').eq('school_id', schoolId),
      supabase.from('teachers').select('*').eq('school_id', schoolId),
      supabase
        .from('class_sessions')
        .select('*')
        .eq('school_id', schoolId)
        .eq('session_date', todayDate),
      supabase
        .from('holidays')
        .select('*')
        .eq('school_id', schoolId)
        .eq('holiday_date', todayDate)
        .maybeSingle(),
    ]);

    setClassrooms((cRes.data || []) as Classroom[]);
    setSchedules((schRes.data || []) as Schedule[]);
    setSubjects((subRes.data || []) as Subject[]);
    setTeachers((tRes.data || []) as Teacher[]);
    setSessions((sessRes.data || []) as ClassSession[]);
    setTodayHoliday((holRes.data as Holiday | null) || null);
    setLoading(false);
  }, [schoolId, tz]);

  // Ticker waktu otomatis setiap 5 detik agar warna berubah ke merah saat toleransi lewat tanpa refresh
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  // Subscription Supabase Realtime untuk class_sessions & schedules
  useEffect(() => {
    loadMonitorData();

    if (!supabase || !schoolId) return;
    const channel = supabase
      .channel(`monitor-kelas-${schoolId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'class_sessions', filter: `school_id=eq.${schoolId}` },
        () => loadMonitorData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'schedules', filter: `school_id=eq.${schoolId}` },
        () => loadMonitorData()
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadMonitorData, schoolId]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Jangan paksa keluar jika user pakai mode overlay fallback, tapi sinkronkan jika keluar via Esc
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        await containerRef.current?.requestFullscreen();
      } catch {
        // Tetap gunakan overlay layar penuh penuh-viewport jika iframe membatasi Fullscreen API
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // abaikan
        }
      }
    }
  };

  const cards: ClassMonitorCard[] = useMemo(() => {
    const { isoDow, minutesNow } = localInfo;

    return classrooms.map((cls) => {
      if (todayHoliday) {
        return {
          classroomId: cls.id,
          classroomName: cls.name,
          subjectName: 'Hari Libur',
          teacherName: todayHoliday.description,
          timeRange: '—',
          state: 'gray',
          statusLabel: 'Hari Libur',
          checkedInTime: null,
        };
      }

      const todaySchedules = schedules
        .filter((s) => s.classroom_id === cls.id && s.day_of_week === isoDow)
        .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

      // Cari jadwal yang sedang berlangsung saat ini
      const activeSchedule = todaySchedules.find((s) => {
        const startM = timeToMinutes(s.start_time);
        const endM = timeToMinutes(s.end_time);
        return minutesNow >= startM && minutesNow <= endM;
      });

      if (activeSchedule) {
        const subject = subjects.find((sub) => sub.id === activeSchedule.subject_id)?.name || 'Mapel';
        const teacher =
          teachers.find((t) => t.id === activeSchedule.teacher_id)?.full_name || 'Guru';
        const session = sessions.find((se) => se.schedule_id === activeSchedule.id);
        const startM = timeToMinutes(activeSchedule.start_time);

        if (session) {
          const checkInText = new Intl.DateTimeFormat('id-ID', {
            timeZone: tz,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(session.checked_in_at));

          return {
            classroomId: cls.id,
            classroomName: cls.name,
            subjectName: subject,
            teacherName: teacher,
            timeRange: `${activeSchedule.start_time.slice(0, 5)} – ${activeSchedule.end_time.slice(0, 5)}`,
            state: 'green',
            statusLabel: 'Guru Sudah Masuk',
            checkedInTime: checkInText,
          };
        }

        if (minutesNow > startM + toleranceMinutes) {
          return {
            classroomId: cls.id,
            classroomName: cls.name,
            subjectName: subject,
            teacherName: teacher,
            timeRange: `${activeSchedule.start_time.slice(0, 5)} – ${activeSchedule.end_time.slice(0, 5)}`,
            state: 'red',
            statusLabel: `Belum Masuk (> ${toleranceMinutes}m)`,
            checkedInTime: null,
          };
        }

        return {
          classroomId: cls.id,
          classroomName: cls.name,
          subjectName: subject,
          teacherName: teacher,
          timeRange: `${activeSchedule.start_time.slice(0, 5)} – ${activeSchedule.end_time.slice(0, 5)}`,
          state: 'gray',
          statusLabel: 'Masa Toleransi Masuk',
          checkedInTime: null,
        };
      }

      // Jika tidak sedang berlangsung, cari jadwal berikutnya hari ini
      const nextSchedule = todaySchedules.find((s) => timeToMinutes(s.start_time) > minutesNow);
      if (nextSchedule) {
        const subject = subjects.find((sub) => sub.id === nextSchedule.subject_id)?.name || 'Mapel';
        const teacher =
          teachers.find((t) => t.id === nextSchedule.teacher_id)?.full_name || 'Guru';
        return {
          classroomId: cls.id,
          classroomName: cls.name,
          subjectName: subject,
          teacherName: teacher,
          timeRange: `${nextSchedule.start_time.slice(0, 5)} – ${nextSchedule.end_time.slice(0, 5)}`,
          state: 'gray',
          statusLabel: 'Belum Waktunya',
          checkedInTime: null,
        };
      }

      return {
        classroomId: cls.id,
        classroomName: cls.name,
        subjectName: 'Tidak Ada Jadwal Aktif',
        teacherName: '—',
        timeRange: '—',
        state: 'gray',
        statusLabel: 'Tidak Ada Jadwal',
        checkedInTime: null,
      };
    });
  }, [classrooms, schedules, subjects, teachers, sessions, todayHoliday, localInfo, toleranceMinutes, tz]);

  const counts = useMemo(
    () => ({
      green: cards.filter((c) => c.state === 'green').length,
      red: cards.filter((c) => c.state === 'red').length,
      gray: cards.filter((c) => c.state === 'gray').length,
    }),
    [cards]
  );

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-950 p-6 sm:p-8 text-white'
          : 'space-y-6'
      }
    >
      {/* Header Monitor */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Monitor className={`h-5 w-5 ${isFullscreen ? 'text-sky-400' : 'text-sky-600'}`} />
            <h1
              className={`text-2xl font-bold tracking-tight ${
                isFullscreen ? 'text-white' : 'text-slate-900'
              }`}
            >
              Monitor Kelas Realtime · {school?.name}
            </h1>
          </div>
          <p className={`mt-1 text-xs ${isFullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
            {DAY_LABELS[localInfo.isoDow]}, {localInfo.dateStr} · Toleransi masuk{' '}
            {toleranceMinutes} menit · Pembaruan otomatis tanpa refresh
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`rounded-lg border px-3.5 py-2 text-sm font-bold font-mono-tabular ${
              isFullscreen
                ? 'border-slate-700 bg-slate-900 text-sky-400'
                : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            {localInfo.clockFormatted} · {TIMEZONE_LABELS[tz].split(' ')[0]}
          </div>

          <button
            type="button"
            onClick={loadMonitorData}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold min-h-[40px] ${
              isFullscreen
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[40px]"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span>{isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh'}</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Hitung Status */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div
          className={`rounded-xl border p-4 ${
            isFullscreen
              ? 'border-emerald-700/60 bg-emerald-950/60'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          <p
            className={`text-xs font-bold ${
              isFullscreen ? 'text-emerald-300' : 'text-emerald-800'
            }`}
          >
            HIJAU · Guru Masuk
          </p>
          <p
            className={`mt-1 text-2xl sm:text-3xl font-bold font-mono-tabular ${
              isFullscreen ? 'text-white' : 'text-emerald-950'
            }`}
          >
            {counts.green}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            isFullscreen ? 'border-rose-700/60 bg-rose-950/60' : 'border-rose-200 bg-rose-50'
          }`}
        >
          <p className={`text-xs font-bold ${isFullscreen ? 'text-rose-300' : 'text-rose-800'}`}>
            MERAH · Belum Masuk
          </p>
          <p
            className={`mt-1 text-2xl sm:text-3xl font-bold font-mono-tabular ${
              isFullscreen ? 'text-white' : 'text-rose-950'
            }`}
          >
            {counts.red}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            isFullscreen
              ? 'border-slate-700 bg-slate-900'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p className={`text-xs font-bold ${isFullscreen ? 'text-slate-300' : 'text-slate-600'}`}>
            ABU-ABU · Belum Waktunya / Kosong
          </p>
          <p
            className={`mt-1 text-2xl sm:text-3xl font-bold font-mono-tabular ${
              isFullscreen ? 'text-white' : 'text-slate-900'
            }`}
          >
            {counts.gray}
          </p>
        </div>
      </div>

      {/* Grid Kotak Kelas */}
      {cards.length === 0 ? (
        <div
          className={`rounded-xl border p-10 text-center text-sm ${
            isFullscreen
              ? 'border-slate-800 bg-slate-900 text-slate-300'
              : 'border-slate-200 bg-white text-slate-500'
          }`}
        >
          Belum ada ruang kelas aktif di sekolah ini.
        </div>
      ) : (
        <div
          className={`grid gap-4 ${
            isFullscreen
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
          }`}
        >
          {cards.map((card) => {
            const theme =
              card.state === 'green'
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : card.state === 'red'
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : isFullscreen
                    ? 'border-slate-700 bg-slate-800 text-slate-100'
                    : 'border-slate-300 bg-slate-100 text-slate-800';

            const mutedText =
              card.state === 'gray'
                ? isFullscreen
                  ? 'text-slate-300'
                  : 'text-slate-600'
                : 'text-white/90';

            return (
              <article
                key={card.classroomId}
                className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${theme}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl font-extrabold tracking-tight">{card.classroomName}</h2>
                  <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                    {card.state === 'green' && <CheckCircle2 className="h-4 w-4" />}
                    {card.state === 'red' && <AlertCircle className="h-4 w-4" />}
                    {card.state === 'gray' && <Clock className="h-4 w-4" />}
                    <span>{card.statusLabel}</span>
                  </span>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-bold leading-snug">{card.subjectName}</p>
                  <p className={`text-xs font-medium ${mutedText}`}>Guru: {card.teacherName}</p>
                </div>

                <div
                  className={`flex items-center justify-between border-t pt-3 text-xs font-mono-tabular ${
                    card.state === 'gray'
                      ? isFullscreen
                        ? 'border-slate-700 text-slate-300'
                        : 'border-slate-200 text-slate-600'
                      : 'border-white/25 text-white'
                  }`}
                >
                  <span>Jam: {card.timeRange}</span>
                  {card.checkedInTime && <span>Scan {card.checkedInTime}</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
