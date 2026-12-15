import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import type {
  AcademicYear,
  AttendanceAuditLog,
  Classroom,
  Profile,
  Student,
  Subject,
  Teacher,
} from '../../types/database';

type PeriodType = 'harian' | 'mingguan' | 'bulanan' | 'semester';
type ReportSubject = 'students' | 'teachers' | 'audit';

interface StudentReportRow {
  studentId: string;
  nis: string;
  fullName: string;
  classroomName: string;
  gateTepatWaktu: number;
  gateTerlambat: number;
  classHadir: number;
  classSakit: number;
  classIzin: number;
  classAlpa: number;
}

interface TeacherReportRow {
  teacherId: string;
  nip: string;
  fullName: string;
  gateTepatWaktu: number;
  gateTerlambat: number;
  gatePulang: number;
  classSessionsCount: number;
}

export const ReportsPanel: React.FC = () => {
  const { profile, school } = useAuth();
  const schoolId = profile?.school_id || '';
  const tz = school?.timezone || 'Asia/Jakarta';

  const todayStr = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()),
    [tz]
  );

  const [subjectTab, setSubjectTab] = useState<ReportSubject>('students');
  const [period, setPeriod] = useState<PeriodType>('harian');
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [selectedSemesterId, setSelectedSemesterId] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);

  const [studentRows, setStudentRows] = useState<StudentReportRow[]>([]);
  const [teacherRows, setTeacherRows] = useState<TeacherReportRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditLog[]>([]);
  const [profileMap, setProfileMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Modal Koreksi Manual Gerbang (Siswa / Guru)
  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    targetType: 'student' as 'student' | 'teacher',
    targetId: '',
    attendanceDate: todayStr,
    checkInStatus: 'tepat_waktu' as 'tepat_waktu' | 'terlambat',
    checkInTime: '07:00',
    checkOutTime: '',
    earlyLeaveApproved: false,
    reason: '',
  });
  const [savingManual, setSavingManual] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Hitung rentang tanggal sesuai periode
  const dateRange = useMemo(() => {
    if (period === 'semester') {
      const ay = academicYears.find((a) => a.id === selectedSemesterId) || academicYears[0];
      if (ay) return { start: ay.start_date, end: ay.end_date, label: `${ay.name} (${ay.semester})` };
    }
    const base = new Date(anchorDate + 'T00:00:00');
    if (period === 'harian') {
      return { start: anchorDate, end: anchorDate, label: `Harian ${anchorDate}` };
    }
    if (period === 'mingguan') {
      const day = base.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const startD = new Date(base);
      startD.setDate(base.getDate() + diffToMon);
      const endD = new Date(startD);
      endD.setDate(startD.getDate() + 6);
      const s = startD.toISOString().slice(0, 10);
      const e = endD.toISOString().slice(0, 10);
      return { start: s, end: e, label: `Mingguan (${s} s.d. ${e})` };
    }
    // Bulanan
    const yyyyMm = anchorDate.slice(0, 7);
    const [y, m] = yyyyMm.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const s = `${yyyyMm}-01`;
    const e = `${yyyyMm}-${String(lastDay).padStart(2, '0')}`;
    return { start: s, end: e, label: `Bulanan (${yyyyMm})` };
  }, [period, anchorDate, selectedSemesterId, academicYears]);

  const loadMasterAndReport = useCallback(async () => {
    if (!supabase || !schoolId) return;
    setLoading(true);

    const [ayRes, cRes, subRes, stRes, tRes] = await Promise.all([
      supabase.from('academic_years').select('*').eq('school_id', schoolId).order('start_date', { ascending: false }),
      supabase.from('classrooms').select('*').eq('school_id', schoolId).order('name'),
      supabase.from('subjects').select('*').eq('school_id', schoolId).order('name'),
      supabase.from('students').select('*').eq('school_id', schoolId).eq('is_active', true).order('full_name'),
      supabase.from('teachers').select('*').eq('school_id', schoolId).eq('is_active', true).order('full_name'),
    ]);

    const ays = (ayRes.data || []) as AcademicYear[];
    setAcademicYears(ays);
    if (!selectedSemesterId && ays.length > 0) {
      const active = ays.find((a) => a.is_active) || ays[0];
      setSelectedSemesterId(active.id);
    }

    const clsList = (cRes.data || []) as Classroom[];
    const stList = (stRes.data || []) as Student[];
    const tList = (tRes.data || []) as Teacher[];
    setClassrooms(clsList);
    setSubjects((subRes.data || []) as Subject[]);
    setStudents(stList);
    setTeachers(tList);

    const { start, end } = dateRange;

    const [sGateRes, tGateRes, cAttRes, sessRes, auditRes, profRes] = await Promise.all([
      supabase
        .from('student_gate_attendances')
        .select('student_id, check_in_status')
        .eq('school_id', schoolId)
        .gte('attendance_date', start)
        .lte('attendance_date', end),
      supabase
        .from('teacher_gate_attendances')
        .select('teacher_id, check_in_status, check_out_at')
        .eq('school_id', schoolId)
        .gte('attendance_date', start)
        .lte('attendance_date', end),
      supabase
        .from('class_student_attendances')
        .select('student_id, status, class_sessions!inner(session_date, classroom_id, schedules!inner(subject_id))')
        .eq('school_id', schoolId)
        .gte('class_sessions.session_date', start)
        .lte('class_sessions.session_date', end),
      supabase
        .from('class_sessions')
        .select('teacher_id, classroom_id, schedules(subject_id)')
        .eq('school_id', schoolId)
        .gte('session_date', start)
        .lte('session_date', end),
      supabase
        .from('attendance_audit_logs')
        .select('*')
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('profiles')
        .select('id, full_name')
        .eq('school_id', schoolId),
    ]);

    const sGate = sGateRes.data || [];
    const tGate = tGateRes.data || [];
    const cAtt = cAttRes.data || [];
    const sessList = sessRes.data || [];

    // Rekap Siswa
    const filteredStudents = stList.filter(
      (st) => classFilter === 'all' || st.classroom_id === classFilter
    );

    const sReport: StudentReportRow[] = filteredStudents.map((st) => {
      const gates = sGate.filter((g: { student_id: string }) => g.student_id === st.id);
      const classes = cAtt.filter((ca: Record<string, unknown>) => {
        if (ca.student_id !== st.id) return false;
        if (subjectFilter === 'all') return true;
        const cs = ca.class_sessions as { schedules?: { subject_id?: string } } | undefined;
        return cs?.schedules?.subject_id === subjectFilter;
      });

      return {
        studentId: st.id,
        nis: st.nis,
        fullName: st.full_name,
        classroomName: clsList.find((c) => c.id === st.classroom_id)?.name || '—',
        gateTepatWaktu: gates.filter((g: { check_in_status: string | null }) => g.check_in_status === 'tepat_waktu').length,
        gateTerlambat: gates.filter((g: { check_in_status: string | null }) => g.check_in_status === 'terlambat').length,
        classHadir: classes.filter((c: { status: string }) => c.status === 'hadir').length,
        classSakit: classes.filter((c: { status: string }) => c.status === 'sakit').length,
        classIzin: classes.filter((c: { status: string }) => c.status === 'izin').length,
        classAlpa: classes.filter((c: { status: string }) => c.status === 'alpa').length,
      };
    });

    // Rekap Guru
    const tReport: TeacherReportRow[] = tList.map((t) => {
      const gates = tGate.filter((g: { teacher_id: string }) => g.teacher_id === t.id);
      const tSessions = sessList.filter((se: Record<string, unknown>) => {
        if (se.teacher_id !== t.id) return false;
        if (classFilter !== 'all' && se.classroom_id !== classFilter) return false;
        if (subjectFilter !== 'all') {
          const sch = se.schedules as { subject_id?: string } | undefined;
          if (sch?.subject_id !== subjectFilter) return false;
        }
        return true;
      });

      return {
        teacherId: t.id,
        nip: t.nip || '—',
        fullName: t.full_name,
        gateTepatWaktu: gates.filter((g: { check_in_status: string | null }) => g.check_in_status === 'tepat_waktu').length,
        gateTerlambat: gates.filter((g: { check_in_status: string | null }) => g.check_in_status === 'terlambat').length,
        gatePulang: gates.filter((g: { check_out_at: string | null }) => Boolean(g.check_out_at)).length,
        classSessionsCount: tSessions.length,
      };
    });

    const pMap: Record<string, string> = {};
    ((profRes.data || []) as Pick<Profile, 'id' | 'full_name'>[]).forEach((p) => {
      pMap[p.id] = p.full_name;
    });
    setProfileMap(pMap);

    setStudentRows(sReport);
    setTeacherRows(tReport);
    setAuditLogs((auditRes.data || []) as AttendanceAuditLog[]);
    setLoading(false);
  }, [schoolId, dateRange, classFilter, subjectFilter, selectedSemesterId]);

  useEffect(() => {
    loadMasterAndReport();
  }, [loadMasterAndReport]);

  const toUtcIsoFromLocal = (dateStr: string, timeStr: string) => {
    const offset = tz === 'Asia/Makassar' ? '+08:00' : tz === 'Asia/Jayapura' ? '+09:00' : '+07:00';
    return new Date(`${dateStr}T${timeStr}:00${offset}`).toISOString();
  };

  const handleSaveManualCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId || !profile) return;
    if (!manualForm.targetId) {
      setManualFeedback({ ok: false, text: 'Pilih siswa atau guru terlebih dahulu.' });
      return;
    }
    if (!manualForm.reason.trim()) {
      setManualFeedback({ ok: false, text: 'Alasan perubahan absensi manual wajib diisi.' });
      return;
    }

    setSavingManual(true);
    setManualFeedback(null);

    try {
      const checkInIso = toUtcIsoFromLocal(manualForm.attendanceDate, manualForm.checkInTime || '07:00');
      const checkOutIso = manualForm.checkOutTime
        ? toUtcIsoFromLocal(manualForm.attendanceDate, manualForm.checkOutTime)
        : null;

      if (manualForm.targetType === 'student') {
        const { data: existing } = await supabase
          .from('student_gate_attendances')
          .select('*')
          .eq('school_id', schoolId)
          .eq('student_id', manualForm.targetId)
          .eq('attendance_date', manualForm.attendanceDate)
          .maybeSingle();

        const payload = {
          school_id: schoolId,
          student_id: manualForm.targetId,
          attendance_date: manualForm.attendanceDate,
          check_in_at: checkInIso,
          check_in_status: manualForm.checkInStatus,
          check_out_at: checkOutIso ?? existing?.check_out_at ?? null,
          early_leave_approved: manualForm.earlyLeaveApproved,
          early_leave_reason: manualForm.earlyLeaveApproved ? manualForm.reason.trim() : existing?.early_leave_reason ?? null,
          notes: `Koreksi manual: ${manualForm.reason.trim()}`,
        };

        const { data: savedRow, error: saveErr } = existing
          ? await supabase
              .from('student_gate_attendances')
              .update(payload)
              .eq('id', existing.id)
              .select('*')
              .single()
          : await supabase
              .from('student_gate_attendances')
              .insert(payload)
              .select('*')
              .single();

        if (saveErr) throw saveErr;

        await supabase.from('attendance_audit_logs').insert({
          school_id: schoolId,
          entity_type: 'student_gate',
          record_id: savedRow.id,
          changed_by: profile.id,
          previous_value: existing
            ? {
                check_in_status: existing.check_in_status,
                check_in_at: existing.check_in_at,
                check_out_at: existing.check_out_at,
              }
            : null,
          new_value: {
            check_in_status: savedRow.check_in_status,
            check_in_at: savedRow.check_in_at,
            check_out_at: savedRow.check_out_at,
          },
          reason: manualForm.reason.trim(),
        });
      } else {
        const { data: existing } = await supabase
          .from('teacher_gate_attendances')
          .select('*')
          .eq('school_id', schoolId)
          .eq('teacher_id', manualForm.targetId)
          .eq('attendance_date', manualForm.attendanceDate)
          .maybeSingle();

        const payload = {
          school_id: schoolId,
          teacher_id: manualForm.targetId,
          attendance_date: manualForm.attendanceDate,
          check_in_at: checkInIso,
          check_in_status: manualForm.checkInStatus,
          check_out_at: checkOutIso ?? existing?.check_out_at ?? null,
          notes: `Koreksi manual: ${manualForm.reason.trim()}`,
        };

        const { data: savedRow, error: saveErr } = existing
          ? await supabase
              .from('teacher_gate_attendances')
              .update(payload)
              .eq('id', existing.id)
              .select('*')
              .single()
          : await supabase
              .from('teacher_gate_attendances')
              .insert(payload)
              .select('*')
              .single();

        if (saveErr) throw saveErr;

        await supabase.from('attendance_audit_logs').insert({
          school_id: schoolId,
          entity_type: 'teacher_gate',
          record_id: savedRow.id,
          changed_by: profile.id,
          previous_value: existing
            ? {
                check_in_status: existing.check_in_status,
                check_in_at: existing.check_in_at,
                check_out_at: existing.check_out_at,
              }
            : null,
          new_value: {
            check_in_status: savedRow.check_in_status,
            check_in_at: savedRow.check_in_at,
            check_out_at: savedRow.check_out_at,
          },
          reason: manualForm.reason.trim(),
        });
      }

      setManualModal(false);
      setManualFeedback({
        ok: true,
        text: 'Perubahan absensi manual berhasil disimpan dan tercatat di Log Audit.',
      });
      await loadMasterAndReport();
    } catch (err) {
      setManualFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan koreksi absensi manual.',
      });
    } finally {
      setSavingManual(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    if (subjectTab === 'students') {
      const rows = studentRows.map((r, i) => ({
        No: i + 1,
        NIS: r.nis,
        'Nama Siswa': r.fullName,
        Kelas: r.classroomName,
        'Gerbang Tepat Waktu': r.gateTepatWaktu,
        'Gerbang Terlambat': r.gateTerlambat,
        'Kelas Hadir': r.classHadir,
        'Kelas Sakit': r.classSakit,
        'Kelas Izin': r.classIzin,
        'Kelas Alpa': r.classAlpa,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Rekap Siswa');
      XLSX.writeFile(wb, `laporan-absensi-siswa-${dateRange.start}-${dateRange.end}.xlsx`);
    } else if (subjectTab === 'teachers') {
      const rows = teacherRows.map((r, i) => ({
        No: i + 1,
        NIP: r.nip,
        'Nama Guru': r.fullName,
        'Gerbang Tepat Waktu': r.gateTepatWaktu,
        'Gerbang Terlambat': r.gateTerlambat,
        'Tercatat Pulang': r.gatePulang,
        'Sesi Mengajar Kelas': r.classSessionsCount,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Rekap Guru');
      XLSX.writeFile(wb, `laporan-absensi-guru-${dateRange.start}-${dateRange.end}.xlsx`);
    } else {
      const rows = auditLogs.map((a) => ({
        Waktu: new Date(a.created_at).toLocaleString('id-ID'),
        Tipe: a.entity_type,
        Alasan: a.reason,
        'Nilai Lama': JSON.stringify(a.previous_value),
        'Nilai Baru': JSON.stringify(a.new_value),
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Log Audit');
      XLSX.writeFile(wb, `log-audit-absensi-${todayStr}.xlsx`);
    }
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(school?.name || 'Absensi Sekolah QR', 14, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const title =
      subjectTab === 'students'
        ? `Laporan Rekap Absensi Siswa · ${dateRange.label}`
        : subjectTab === 'teachers'
          ? `Laporan Rekap Absensi Guru · ${dateRange.label}`
          : 'Log Audit Perubahan Absensi Manual';
    doc.text(title, 14, 22);

    if (subjectTab === 'students') {
      autoTable(doc, {
        startY: 28,
        head: [['No', 'NIS', 'Nama Siswa', 'Kelas', 'Tepat Waktu', 'Terlambat', 'Hadir', 'Sakit', 'Izin', 'Alpa']],
        body: studentRows.map((r, i) => [
          i + 1,
          r.nis,
          r.fullName,
          r.classroomName,
          r.gateTepatWaktu,
          r.gateTerlambat,
          r.classHadir,
          r.classSakit,
          r.classIzin,
          r.classAlpa,
        ]),
      });
      doc.save(`laporan-absensi-siswa-${dateRange.start}-${dateRange.end}.pdf`);
    } else if (subjectTab === 'teachers') {
      autoTable(doc, {
        startY: 28,
        head: [['No', 'NIP', 'Nama Guru', 'Tepat Waktu', 'Terlambat', 'Pulang', 'Sesi Kelas']],
        body: teacherRows.map((r, i) => [
          i + 1,
          r.nip,
          r.fullName,
          r.gateTepatWaktu,
          r.gateTerlambat,
          r.gatePulang,
          r.classSessionsCount,
        ]),
      });
      doc.save(`laporan-absensi-guru-${dateRange.start}-${dateRange.end}.pdf`);
    } else {
      autoTable(doc, {
        startY: 28,
        head: [['Waktu', 'Tipe', 'Alasan', 'Nilai Lama', 'Nilai Baru']],
        body: auditLogs.map((a) => [
          new Date(a.created_at).toLocaleString('id-ID'),
          a.entity_type,
          a.reason,
          JSON.stringify(a.previous_value),
          JSON.stringify(a.new_value),
        ]),
      });
      doc.save(`log-audit-absensi-${todayStr}.pdf`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Laporan Kehadiran &amp; Ekspor
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Rekap harian, mingguan, bulanan, dan semester untuk siswa dan guru ({dateRange.label}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setManualFeedback(null);
              setManualForm({
                targetType: subjectTab === 'teachers' ? 'teacher' : 'student',
                targetId:
                  subjectTab === 'teachers' ? teachers[0]?.id || '' : students[0]?.id || '',
                attendanceDate: anchorDate,
                checkInStatus: 'tepat_waktu',
                checkInTime: school?.check_in_time?.slice(0, 5) || '07:00',
                checkOutTime: '',
                earlyLeaveApproved: false,
                reason: '',
              });
              setManualModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Koreksi Manual</span>
          </button>
          <button
            type="button"
            onClick={loadMasterAndReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[40px]"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[40px]"
          >
            <FileText className="h-4 w-4" />
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {manualFeedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            manualFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{manualFeedback.text}</span>
          <button type="button" onClick={() => setManualFeedback(null)} aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Subjek & Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'students', label: `Siswa (${students.length})` },
              { id: 'teachers', label: `Guru (${teachers.length})` },
              { id: 'audit', label: `Log Audit (${auditLogs.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubjectTab(t.id as ReportSubject)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  subjectTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {subjectTab !== 'audit' && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'harian', label: 'Harian' },
                  { id: 'mingguan', label: 'Mingguan' },
                  { id: 'bulanan', label: 'Bulanan' },
                  { id: 'semester', label: 'Semester' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                    period === p.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {subjectTab !== 'audit' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {period === 'semester' ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Pilih Tahun Ajaran / Semester
                </label>
                <select
                  value={selectedSemesterId}
                  onChange={(e) => setSelectedSemesterId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[40px]"
                >
                  {academicYears.map((ay) => (
                    <option key={ay.id} value={ay.id}>
                      {ay.name} · {ay.semester}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Tanggal Acuan
                </label>
                <input
                  type="date"
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold min-h-[40px]"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Filter Kelas
              </label>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[40px]"
              >
                <option value="all">Semua Kelas</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Filter Mata Pelajaran
              </label>
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[40px]"
              >
                <option value="all">Semua Mata Pelajaran</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Tabel Laporan */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {subjectTab === 'students' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">NIS &amp; Nama Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Gerbang Tepat</th>
                  <th className="px-4 py-3 text-right">Gerbang Telat</th>
                  <th className="px-4 py-3 text-right">Kelas Hadir</th>
                  <th className="px-4 py-3 text-right">Sakit</th>
                  <th className="px-4 py-3 text-right">Izin</th>
                  <th className="px-5 py-3 text-right">Alpa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentRows.map((r) => (
                  <tr key={r.studentId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{r.fullName}</p>
                      <p className="font-mono text-slate-500">{r.nis}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.classroomName}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700">
                      {r.gateTepatWaktu}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-amber-700">
                      {r.gateTerlambat}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-slate-900">
                      {r.classHadir}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-sky-700">
                      {r.classSakit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-amber-700">
                      {r.classIzin}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-tabular font-semibold text-rose-700">
                      {r.classAlpa}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subjectTab === 'teachers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">NIP &amp; Nama Guru</th>
                  <th className="px-4 py-3 text-right">Gerbang Tepat Waktu</th>
                  <th className="px-4 py-3 text-right">Gerbang Terlambat</th>
                  <th className="px-4 py-3 text-right">Tercatat Pulang</th>
                  <th className="px-5 py-3 text-right">Sesi Mengajar Kelas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teacherRows.map((r) => (
                  <tr key={r.teacherId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{r.fullName}</p>
                      <p className="font-mono text-slate-500">{r.nip}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-emerald-700">
                      {r.gateTepatWaktu}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-amber-700">
                      {r.gateTerlambat}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-slate-700">
                      {r.gatePulang}
                    </td>
                    <td className="px-5 py-3 text-right font-mono-tabular font-semibold text-sky-700">
                      {r.classSessionsCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subjectTab === 'audit' && (
          <div className="overflow-x-auto">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <History className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                Belum ada riwayat perubahan absensi manual.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Waktu Perubahan</th>
                    <th className="px-4 py-3">Diubah Oleh</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3">Alasan Perubahan</th>
                    <th className="px-4 py-3">Nilai Lama</th>
                    <th className="px-5 py-3">Nilai Baru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="px-5 py-3 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {new Date(a.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {profileMap[a.changed_by] || a.changed_by.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{a.entity_type}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{a.reason}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">
                        {JSON.stringify(a.previous_value)}
                      </td>
                      <td className="px-5 py-3 font-mono text-emerald-700">
                        {JSON.stringify(a.new_value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* MODAL KOREKSI ABSENSI MANUAL + LOG AUDIT */}
      {manualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Koreksi Absensi Gerbang Manual</h2>
                <p className="text-xs text-slate-500">
                  Setiap perubahan dicatat otomatis pada Log Audit (siapa, kapan, alasan).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualModal(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualCorrection} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subjek</label>
                  <select
                    value={manualForm.targetType}
                    onChange={(e) => {
                      const nextType = e.target.value as 'student' | 'teacher';
                      setManualForm((p) => ({
                        ...p,
                        targetType: nextType,
                        targetId:
                          nextType === 'student' ? students[0]?.id || '' : teachers[0]?.id || '',
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                  >
                    <option value="student">Siswa</option>
                    <option value="teacher">Guru</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={manualForm.attendanceDate}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, attendanceDate: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih {manualForm.targetType === 'student' ? 'Siswa' : 'Guru'} *
                </label>
                <select
                  required
                  value={manualForm.targetId}
                  onChange={(e) => setManualForm((p) => ({ ...p, targetId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  {manualForm.targetType === 'student'
                    ? students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} ({s.nis})
                        </option>
                      ))
                    : teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name} {t.nip ? `(${t.nip})` : ''}
                        </option>
                      ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={manualForm.checkInStatus}
                    onChange={(e) =>
                      setManualForm((p) => ({
                        ...p,
                        checkInStatus: e.target.value as 'tepat_waktu' | 'terlambat',
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold min-h-[42px]"
                  >
                    <option value="tepat_waktu">Tepat Waktu</option>
                    <option value="terlambat">Terlambat</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Datang
                  </label>
                  <input
                    type="time"
                    required
                    value={manualForm.checkInTime}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, checkInTime: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Pulang
                  </label>
                  <input
                    type="time"
                    value={manualForm.checkOutTime}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, checkOutTime: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>

              {manualForm.targetType === 'student' && (
                <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualForm.earlyLeaveApproved}
                    onChange={(e) =>
                      setManualForm((p) => ({ ...p, earlyLeaveApproved: e.target.checked }))
                    }
                    className="h-4 w-4 accent-sky-600"
                  />
                  <span>Izinkan pulang awal (sebelum jam pulang resmi)</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan Perubahan Manual *
                </label>
                <input
                  required
                  value={manualForm.reason}
                  onChange={(e) => setManualForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Contoh: Kartu QR siswa tertinggal / izin pulang karena sakit"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300"
                >
                  {savingManual ? 'Menyimpan...' : 'Simpan & Catat Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
