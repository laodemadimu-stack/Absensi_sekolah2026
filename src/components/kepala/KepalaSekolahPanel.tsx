import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  Edit3,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  MapPin,
  Plus,
  Power,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { invokeManageAccounts } from '../../lib/edgeFunctions';
import { supabase } from '../../lib/supabase';
import { ExcelImportModal } from '../import/ExcelImportModal';
import {
  DAY_LABELS,
  ROLE_LABELS,
  TIMEZONE_LABELS,
  normalizeWhatsappNumber,
  type AcademicYear,
  type Classroom,
  type Holiday,
  type Profile,
  type Schedule,
  type SchoolTimezone,
  type Student,
  type Subject,
  type Teacher,
} from '../../types/database';

export type HeadTabId =
  | 'head-overview'
  | 'head-master'
  | 'head-schedules'
  | 'head-accounts'
  | 'head-settings';

interface KepalaSekolahPanelProps {
  activeTab: HeadTabId;
  onNavigate: (tab: HeadTabId) => void;
}

export const KepalaSekolahPanel: React.FC<KepalaSekolahPanelProps> = ({
  activeTab,
  onNavigate,
}) => {
  const { profile, school, refreshProfile } = useAuth();
  const schoolId = profile?.school_id || '';

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [schoolAccounts, setSchoolAccounts] = useState<Profile[]>([]);
  const [todayGateCount, setTodayGateCount] = useState({ students: 0, teachers: 0 });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Sub-tab kontrol
  const [masterSubTab, setMasterSubTab] = useState<'teachers' | 'students' | 'classrooms' | 'subjects'>('teachers');
  const [schedSubTab, setSchedSubTab] = useState<'schedules' | 'years' | 'holidays'>('schedules');
  const [importModalType, setImportModalType] = useState<'students' | 'teachers' | null>(null);

  // Filter
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('all');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [scheduleDayFilter, setScheduleDayFilter] = useState<string>('all');
  const [scheduleClassFilter, setScheduleClassFilter] = useState<string>('all');

  // Form Guru
  const [teacherModal, setTeacherModal] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [teacherForm, setTeacherForm] = useState({
    nip: '',
    full_name: '',
    phone: '',
    photo_url: '',
  });

  // Form Siswa
  const [studentModal, setStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [studentForm, setStudentForm] = useState({
    nis: '',
    nisn: '',
    full_name: '',
    classroom_id: '',
    parent_name: '',
    parent_whatsapp: '',
    photo_url: '',
  });

  // Form Kelas
  const [classroomModal, setClassroomModal] = useState(false);
  const [editingClassroom, setEditingClassroom] = useState<Classroom | null>(null);
  const [classroomForm, setClassroomForm] = useState({
    name: '',
    grade_level: '',
    homeroom_teacher_id: '',
  });

  // Form Mapel
  const [subjectModal, setSubjectModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subjectForm, setSubjectForm] = useState({ code: '', name: '' });

  // Form Tahun Ajaran
  const [yearModal, setYearModal] = useState(false);
  const [yearForm, setYearForm] = useState({
    name: '2026/2027',
    semester: 'Ganjil' as 'Ganjil' | 'Genap',
    start_date: '',
    end_date: '',
  });

  // Form Hari Libur
  const [holidayForm, setHolidayForm] = useState({ holiday_date: '', description: '' });

  // Form Jadwal
  const [scheduleModal, setScheduleModal] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    academic_year_id: '',
    classroom_id: '',
    subject_id: '',
    teacher_id: '',
    day_of_week: '1',
    start_time: '07:30',
    end_time: '09:00',
  });

  // Form Akun Guru / Petugas Scan
  const [accountModal, setAccountModal] = useState(false);
  const [accountForm, setAccountForm] = useState({
    role: 'guru' as 'guru' | 'petugas_scan',
    teacher_id: '',
    full_name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  // Form Pengaturan Sekolah
  const [settingsForm, setSettingsForm] = useState({
    timezone: (school?.timezone || 'Asia/Jakarta') as SchoolTimezone,
    check_in_time: school?.check_in_time?.slice(0, 5) || '07:00',
    late_tolerance_minutes: String(school?.late_tolerance_minutes ?? 15),
    check_out_time: school?.check_out_time?.slice(0, 5) || '14:00',
    class_late_tolerance_minutes: String(school?.class_late_tolerance_minutes ?? 10),
    latitude: school?.latitude != null ? String(school.latitude) : '',
    longitude: school?.longitude != null ? String(school.longitude) : '',
    gps_radius_meters: String(school?.gps_radius_meters ?? 150),
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (school) {
      setSettingsForm({
        timezone: school.timezone,
        check_in_time: school.check_in_time.slice(0, 5),
        late_tolerance_minutes: String(school.late_tolerance_minutes),
        check_out_time: school.check_out_time.slice(0, 5),
        class_late_tolerance_minutes: String(school.class_late_tolerance_minutes),
        latitude: school.latitude != null ? String(school.latitude) : '',
        longitude: school.longitude != null ? String(school.longitude) : '',
        gps_radius_meters: String(school.gps_radius_meters),
      });
    }
  }, [school]);

  const loadSchoolData = useCallback(async () => {
    if (!supabase || !schoolId) return;
    setLoading(true);
    try {
      const tz = school?.timezone || 'Asia/Jakarta';
      const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());

      const [
        tRes,
        sRes,
        cRes,
        subRes,
        ayRes,
        hRes,
        schRes,
        accRes,
        sGateRes,
        tGateRes,
      ] = await Promise.all([
        supabase.from('teachers').select('*').eq('school_id', schoolId).order('full_name'),
        supabase.from('students').select('*').eq('school_id', schoolId).order('full_name'),
        supabase.from('classrooms').select('*').eq('school_id', schoolId).order('name'),
        supabase.from('subjects').select('*').eq('school_id', schoolId).order('name'),
        supabase.from('academic_years').select('*').eq('school_id', schoolId).order('start_date', { ascending: false }),
        supabase.from('holidays').select('*').eq('school_id', schoolId).order('holiday_date'),
        supabase.from('schedules').select('*').eq('school_id', schoolId).order('day_of_week').order('start_time'),
        supabase
          .from('profiles')
          .select('*')
          .eq('school_id', schoolId)
          .in('role', ['guru', 'petugas_scan'])
          .order('full_name'),
        supabase
          .from('student_gate_attendances')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', schoolId)
          .eq('attendance_date', todayStr),
        supabase
          .from('teacher_gate_attendances')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', schoolId)
          .eq('attendance_date', todayStr),
      ]);

      setTeachers((tRes.data || []) as Teacher[]);
      setStudents((sRes.data || []) as Student[]);
      setClassrooms((cRes.data || []) as Classroom[]);
      setSubjects((subRes.data || []) as Subject[]);
      setAcademicYears((ayRes.data || []) as AcademicYear[]);
      setHolidays((hRes.data || []) as Holiday[]);
      setSchedules((schRes.data || []) as Schedule[]);
      setSchoolAccounts((accRes.data || []) as Profile[]);
      setTodayGateCount({
        students: sGateRes.count ?? 0,
        teachers: tGateRes.count ?? 0,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memuat data sekolah.',
      });
    } finally {
      setLoading(false);
    }
  }, [schoolId, school?.timezone]);

  useEffect(() => {
    loadSchoolData();
  }, [loadSchoolData]);

  // --- HANDLER GURU ---
  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const payload = {
      school_id: schoolId,
      nip: teacherForm.nip.trim() || null,
      full_name: teacherForm.full_name.trim(),
      phone: teacherForm.phone.trim() || null,
      photo_url: teacherForm.photo_url.trim() || null,
    };
    const { error } = editingTeacher
      ? await supabase.from('teachers').update(payload).eq('id', editingTeacher.id)
      : await supabase.from('teachers').insert(payload);
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setTeacherModal(false);
    setFeedback({ ok: true, text: 'Data guru berhasil disimpan.' });
    await loadSchoolData();
  };

  const handleToggleTeacher = async (t: Teacher) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('teachers')
      .update({ is_active: !t.is_active })
      .eq('id', t.id);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    await loadSchoolData();
  };

  // --- HANDLER SISWA ---
  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const payload = {
      school_id: schoolId,
      nis: studentForm.nis.trim(),
      nisn: studentForm.nisn.trim() || null,
      full_name: studentForm.full_name.trim(),
      classroom_id: studentForm.classroom_id || null,
      parent_name: studentForm.parent_name.trim() || null,
      parent_whatsapp: studentForm.parent_whatsapp.trim() || null,
      photo_url: studentForm.photo_url.trim() || null,
    };
    const { error } = editingStudent
      ? await supabase.from('students').update(payload).eq('id', editingStudent.id)
      : await supabase.from('students').insert(payload);
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setStudentModal(false);
    setFeedback({ ok: true, text: 'Data siswa berhasil disimpan.' });
    await loadSchoolData();
  };

  const handleToggleStudent = async (st: Student) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('students')
      .update({ is_active: !st.is_active })
      .eq('id', st.id);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    await loadSchoolData();
  };

  // --- HANDLER KELAS ---
  const handleSaveClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const payload = {
      school_id: schoolId,
      name: classroomForm.name.trim(),
      grade_level: classroomForm.grade_level.trim() || null,
      homeroom_teacher_id: classroomForm.homeroom_teacher_id || null,
    };
    const { error } = editingClassroom
      ? await supabase.from('classrooms').update(payload).eq('id', editingClassroom.id)
      : await supabase.from('classrooms').insert(payload);
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setClassroomModal(false);
    setFeedback({ ok: true, text: 'Data kelas berhasil disimpan.' });
    await loadSchoolData();
  };

  // --- HANDLER MAPEL ---
  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const payload = {
      school_id: schoolId,
      code: subjectForm.code.trim() || null,
      name: subjectForm.name.trim(),
    };
    const { error } = editingSubject
      ? await supabase.from('subjects').update(payload).eq('id', editingSubject.id)
      : await supabase.from('subjects').insert(payload);
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setSubjectModal(false);
    setFeedback({ ok: true, text: 'Mata pelajaran berhasil disimpan.' });
    await loadSchoolData();
  };

  const handleDeleteSubject = async (id: string) => {
    if (!supabase) return;
    const { error } = await supabase.from('subjects').delete().eq('id', id);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    await loadSchoolData();
  };

  // --- HANDLER TAHUN AJARAN & HARI LIBUR ---
  const handleSaveYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const { error } = await supabase.from('academic_years').insert({
      school_id: schoolId,
      name: yearForm.name.trim(),
      semester: yearForm.semester,
      start_date: yearForm.start_date,
      end_date: yearForm.end_date,
      is_active: academicYears.length === 0,
    });
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setYearModal(false);
    setFeedback({ ok: true, text: 'Tahun ajaran berhasil ditambahkan.' });
    await loadSchoolData();
  };

  const handleActivateYear = async (yearId: string) => {
    if (!supabase || !schoolId) return;
    await supabase.from('academic_years').update({ is_active: false }).eq('school_id', schoolId);
    const { error } = await supabase
      .from('academic_years')
      .update({ is_active: true })
      .eq('id', yearId);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setFeedback({ ok: true, text: 'Tahun ajaran aktif diperbarui.' });
    await loadSchoolData();
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    const { error } = await supabase.from('holidays').insert({
      school_id: schoolId,
      holiday_date: holidayForm.holiday_date,
      description: holidayForm.description.trim(),
    });
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setHolidayForm({ holiday_date: '', description: '' });
    setFeedback({ ok: true, text: 'Hari libur berhasil ditambahkan.' });
    await loadSchoolData();
  };

  const handleDeleteHoliday = async (id: string) => {
    if (!supabase) return;
    await supabase.from('holidays').delete().eq('id', id);
    await loadSchoolData();
  };

  // --- HANDLER JADWAL ---
  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const { error } = await supabase.from('schedules').insert({
      school_id: schoolId,
      academic_year_id: scheduleForm.academic_year_id || null,
      classroom_id: scheduleForm.classroom_id,
      subject_id: scheduleForm.subject_id,
      teacher_id: scheduleForm.teacher_id,
      day_of_week: Number(scheduleForm.day_of_week),
      start_time: scheduleForm.start_time + ':00',
      end_time: scheduleForm.end_time + ':00',
    });
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    setScheduleModal(false);
    setFeedback({ ok: true, text: 'Jadwal pelajaran berhasil ditambahkan.' });
    await loadSchoolData();
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!supabase) return;
    await supabase.from('schedules').delete().eq('id', id);
    await loadSchoolData();
  };

  // --- HANDLER AKUN GURU & PETUGAS ---
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId) return;
    setSaving(true);
    const res = await invokeManageAccounts({
      action: 'create_user',
      role: accountForm.role,
      school_id: schoolId,
      full_name: accountForm.full_name,
      email: accountForm.email,
      phone: accountForm.phone,
      password: accountForm.password,
      teacher_id: accountForm.role === 'guru' && accountForm.teacher_id ? accountForm.teacher_id : undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal membuat akun.' });
      return;
    }
    setAccountModal(false);
    setAccountForm({ role: 'guru', teacher_id: '', full_name: '', email: '', phone: '', password: '' });
    setFeedback({ ok: true, text: `Akun ${res.email} berhasil dibuat.` });
    await loadSchoolData();
  };

  const handleResetAccountPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSaving(true);
    const res = await invokeManageAccounts({
      action: 'reset_password',
      target_user_id: resetTarget.id,
      new_password: resetPwd,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal mereset sandi.' });
      return;
    }
    setResetTarget(null);
    setResetPwd('');
    setFeedback({ ok: true, text: 'Kata sandi akun berhasil direset.' });
    await loadSchoolData();
  };

  const handleToggleAccount = async (p: Profile) => {
    const res = await invokeManageAccounts({
      action: 'toggle_user_status',
      target_user_id: p.id,
      is_active: !p.is_active,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Gagal mengubah status akun.' });
      return;
    }
    await loadSchoolData();
  };

  // --- HANDLER PENGATURAN SEKOLAH ---
  const handleGetGps = () => {
    if (!navigator.geolocation) {
      setFeedback({ ok: false, text: 'Browser tidak mendukung GPS.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSettingsForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
      },
      (err) => setFeedback({ ok: false, text: 'Gagal mengambil lokasi GPS: ' + err.message }),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !schoolId) return;
    setSaving(true);
    const { error } = await supabase
      .from('schools')
      .update({
        timezone: settingsForm.timezone,
        check_in_time: settingsForm.check_in_time + ':00',
        late_tolerance_minutes: Math.max(0, Number(settingsForm.late_tolerance_minutes) || 0),
        check_out_time: settingsForm.check_out_time + ':00',
        class_late_tolerance_minutes: Math.max(0, Number(settingsForm.class_late_tolerance_minutes) || 0),
        latitude: settingsForm.latitude.trim() ? Number(settingsForm.latitude) : null,
        longitude: settingsForm.longitude.trim() ? Number(settingsForm.longitude) : null,
        gps_radius_meters: Math.max(10, Number(settingsForm.gps_radius_meters) || 150),
      })
      .eq('id', schoolId);
    setSaving(false);
    if (error) {
      setFeedback({ ok: false, text: error.message });
      return;
    }
    await refreshProfile();
    setFeedback({ ok: true, text: 'Pengaturan jam, zona waktu, dan GPS sekolah tersimpan.' });
  };

  const activeYear = academicYears.find((y) => y.is_active);
  const activeTeachers = teachers.filter((t) => t.is_active);
  const activeStudents = students.filter((s) => s.is_active);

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
          <button type="button" onClick={() => setFeedback(null)} aria-label="Tutup pesan">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: DASHBOARD SEKOLAH */}
      {activeTab === 'head-overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Dashboard {school?.name}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {activeYear
                  ? `Tahun Ajaran ${activeYear.name} · Semester ${activeYear.semester}`
                  : 'Belum ada tahun ajaran aktif'}
                {school ? ` · ${TIMEZONE_LABELS[school.timezone]}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={loadSchoolData}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-100">Guru Aktif</span>
                <Users className="h-5 w-5 text-sky-100" />
              </div>
              <p className="mt-3 text-3xl font-bold font-mono-tabular">{activeTeachers.length}</p>
              <p className="mt-1 text-xs text-sky-100">
                {todayGateCount.teachers} scan gerbang hari ini
              </p>
            </div>

            <div className="rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-100">Siswa Aktif</span>
                <GraduationCap className="h-5 w-5 text-emerald-100" />
              </div>
              <p className="mt-3 text-3xl font-bold font-mono-tabular">{activeStudents.length}</p>
              <p className="mt-1 text-xs text-emerald-100">
                {todayGateCount.students} scan gerbang hari ini
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Kelas &amp; Mapel</span>
                <BookOpen className="h-5 w-5 text-slate-400" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
                {classrooms.length} / {subjects.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">{schedules.length} slot jadwal aktif</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Jam Operasional</span>
                <Clock className="h-5 w-5 text-slate-400" />
              </div>
              <p className="mt-3 text-xl font-bold text-slate-900 font-mono-tabular">
                {school?.check_in_time.slice(0, 5)} – {school?.check_out_time.slice(0, 5)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Toleransi gerbang {school?.late_tolerance_minutes}m · kelas{' '}
                {school?.class_late_tolerance_minutes}m
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-900">Akses Cepat Manajemen</h2>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { tab: 'head-master' as HeadTabId, label: 'Kelola Guru, Siswa & Kelas' },
                  { tab: 'head-schedules' as HeadTabId, label: 'Atur Jadwal & Hari Libur' },
                  { tab: 'head-accounts' as HeadTabId, label: 'Buat Akun Guru & Petugas' },
                  { tab: 'head-settings' as HeadTabId, label: 'Atur Jam, Zona & GPS' },
                ].map((btn) => (
                  <button
                    key={btn.tab}
                    type="button"
                    onClick={() => onNavigate(btn.tab)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 min-h-[44px]"
                  >
                    {btn.label} →
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-900">Lokasi GPS &amp; Hari Libur</h2>
              <p className="mt-2 text-xs text-slate-600">
                Koordinat Sekolah:{' '}
                <span className="font-mono text-slate-900">
                  {school?.latitude != null && school?.longitude != null
                    ? `${school.latitude.toFixed(5)}, ${school.longitude.toFixed(5)} (Radius ${school.gps_radius_meters}m)`
                    : 'Belum diatur — silakan atur di menu Pengaturan Sekolah'}
                </span>
              </p>
              <p className="mt-2 text-xs text-slate-600">
                Hari Libur Terdaftar:{' '}
                <span className="font-semibold text-slate-900">{holidays.length} tanggal</span>
              </p>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: MASTER DATA (GURU, SISWA, KELAS, MAPEL) */}
      {activeTab === 'head-master' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Master Data Sekolah
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Kelola data guru, siswa, nomor WhatsApp orang tua, kelas, dan mata pelajaran.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {[
                { id: 'teachers', label: `Guru (${teachers.length})` },
                { id: 'students', label: `Siswa (${students.length})` },
                { id: 'classrooms', label: `Kelas (${classrooms.length})` },
                { id: 'subjects', label: `Mapel (${subjects.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setMasterSubTab(t.id as 'teachers' | 'students' | 'classrooms' | 'subjects')
                  }
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    masterSubTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* SUB-TAB GURU */}
          {masterSubTab === 'teachers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Cari nama guru atau NIP..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportModalType('teachers')}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[42px]"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>Impor Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTeacher(null);
                      setTeacherForm({ nip: '', full_name: '', phone: '', photo_url: '' });
                      setTeacherModal(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Guru</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-6 py-3">Nama Guru &amp; NIP</th>
                        <th className="px-4 py-3">No. HP</th>
                        <th className="px-4 py-3">Token QR</th>
                        <th className="px-4 py-3">Akun Login</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-6 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {teachers
                        .filter(
                          (t) =>
                            !teacherSearch.trim() ||
                            t.full_name.toLowerCase().includes(teacherSearch.toLowerCase()) ||
                            (t.nip || '').includes(teacherSearch)
                        )
                        .map((t) => (
                          <tr key={t.id} className="hover:bg-slate-50/70">
                            <td className="px-6 py-3.5">
                              <p className="font-semibold text-slate-900">{t.full_name}</p>
                              <p className="text-xs font-mono text-slate-500">
                                {t.nip ? `NIP ${t.nip}` : 'Tanpa NIP'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 text-xs font-mono-tabular text-slate-700">
                              {t.phone || '—'}
                            </td>
                            <td className="px-4 py-3.5 text-xs font-mono text-slate-500">
                              {t.qr_token.slice(0, 12)}…
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              {t.profile_id ? (
                                <span className="font-semibold text-emerald-700">Tertaut</span>
                              ) : (
                                <span className="text-slate-500">Belum ada akun</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-xs font-semibold">
                              <span className={t.is_active ? 'text-emerald-700' : 'text-rose-700'}>
                                {t.is_active ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTeacher(t);
                                  setTeacherForm({
                                    nip: t.nip || '',
                                    full_name: t.full_name,
                                    phone: t.phone || '',
                                    photo_url: t.photo_url || '',
                                  });
                                  setTeacherModal(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Ubah</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleTeacher(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                              >
                                <Power className="h-3.5 w-3.5" />
                                <span>{t.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB SISWA */}
          {masterSubTab === 'students' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-[200px] max-w-xs flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Cari nama atau NIS..."
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm min-h-[42px]"
                    />
                  </div>
                  <select
                    value={studentClassFilter}
                    onChange={(e) => setStudentClassFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[42px]"
                  >
                    <option value="all">Semua Kelas</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportModalType('students')}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[42px]"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>Impor Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStudent(null);
                      setStudentForm({
                        nis: '',
                        nisn: '',
                        full_name: '',
                        classroom_id: classrooms[0]?.id || '',
                        parent_name: '',
                        parent_whatsapp: '',
                        photo_url: '',
                      });
                      setStudentModal(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Siswa</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-6 py-3">Siswa &amp; NIS</th>
                        <th className="px-4 py-3">Kelas</th>
                        <th className="px-4 py-3">Orang Tua &amp; WhatsApp</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-6 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students
                        .filter((st) => {
                          const mSearch =
                            !studentSearch.trim() ||
                            st.full_name.toLowerCase().includes(studentSearch.toLowerCase()) ||
                            st.nis.includes(studentSearch);
                          const mClass =
                            studentClassFilter === 'all' || st.classroom_id === studentClassFilter;
                          return mSearch && mClass;
                        })
                        .map((st) => {
                          const clsName =
                            classrooms.find((c) => c.id === st.classroom_id)?.name || 'Belum diatur';
                          return (
                            <tr key={st.id} className="hover:bg-slate-50/70">
                              <td className="px-6 py-3.5">
                                <p className="font-semibold text-slate-900">{st.full_name}</p>
                                <p className="text-xs font-mono text-slate-500">
                                  NIS {st.nis}
                                  {st.nisn ? ` · NISN ${st.nisn}` : ''}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                                {clsName}
                              </td>
                              <td className="px-4 py-3.5 text-xs">
                                <p className="text-slate-700">{st.parent_name || '—'}</p>
                                <p className="font-mono text-slate-500">
                                  {st.parent_whatsapp || 'Belum ada nomor WA'}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 text-xs font-semibold">
                                <span
                                  className={st.is_active ? 'text-emerald-700' : 'text-rose-700'}
                                >
                                  {st.is_active ? 'Aktif' : 'Nonaktif'}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudent(st);
                                    setStudentForm({
                                      nis: st.nis,
                                      nisn: st.nisn || '',
                                      full_name: st.full_name,
                                      classroom_id: st.classroom_id || '',
                                      parent_name: st.parent_name || '',
                                      parent_whatsapp: st.parent_whatsapp || '',
                                      photo_url: st.photo_url || '',
                                    });
                                    setStudentModal(true);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>Ubah</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStudent(st)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                                >
                                  <Power className="h-3.5 w-3.5" />
                                  <span>{st.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                                </button>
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

          {/* SUB-TAB KELAS */}
          {masterSubTab === 'classrooms' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditingClassroom(null);
                    setClassroomForm({ name: '', grade_level: '', homeroom_teacher_id: '' });
                    setClassroomModal(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Kelas</span>
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Nama Kelas</th>
                      <th className="px-4 py-3">Tingkat</th>
                      <th className="px-4 py-3">Wali Kelas</th>
                      <th className="px-4 py-3">Token QR Ruangan</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classrooms.map((c) => {
                      const wali = teachers.find((t) => t.id === c.homeroom_teacher_id)?.full_name;
                      return (
                        <tr key={c.id}>
                          <td className="px-6 py-3.5 font-semibold text-slate-900">{c.name}</td>
                          <td className="px-4 py-3.5 text-xs text-slate-600">
                            {c.grade_level || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-700">{wali || '—'}</td>
                          <td className="px-4 py-3.5 text-xs font-mono text-slate-500">
                            {c.qr_token.slice(0, 12)}…
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClassroom(c);
                                setClassroomForm({
                                  name: c.name,
                                  grade_level: c.grade_level || '',
                                  homeroom_teacher_id: c.homeroom_teacher_id || '',
                                });
                                setClassroomModal(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Ubah</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-TAB MATA PELAJARAN */}
          {masterSubTab === 'subjects' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubject(null);
                    setSubjectForm({ code: '', name: '' });
                    setSubjectModal(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Mata Pelajaran</span>
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Kode</th>
                      <th className="px-4 py-3">Nama Mata Pelajaran</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
                          {sub.code || '—'}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-900">{sub.name}</td>
                        <td className="px-6 py-3.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSubject(sub);
                              setSubjectForm({ code: sub.code || '', name: sub.name });
                              setSubjectModal(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(sub.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JADWAL, TAHUN AJARAN & HARI LIBUR */}
      {activeTab === 'head-schedules' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Jadwal, Tahun Ajaran &amp; Hari Libur
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Jadwal pelajaran dipakai untuk validasi scan QR kelas dan monitor kelas realtime.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {[
                { id: 'schedules', label: 'Jadwal Pelajaran' },
                { id: 'years', label: 'Tahun Ajaran' },
                { id: 'holidays', label: 'Hari Libur' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSchedSubTab(t.id as 'schedules' | 'years' | 'holidays')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    schedSubTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {schedSubTab === 'schedules' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <select
                    value={scheduleDayFilter}
                    onChange={(e) => setScheduleDayFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[42px]"
                  >
                    <option value="all">Semua Hari</option>
                    {Object.entries(DAY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    value={scheduleClassFilter}
                    onChange={(e) => setScheduleClassFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[42px]"
                  >
                    <option value="all">Semua Kelas</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={classrooms.length === 0 || subjects.length === 0 || teachers.length === 0}
                  onClick={() => {
                    setScheduleForm({
                      academic_year_id: activeYear?.id || academicYears[0]?.id || '',
                      classroom_id: classrooms[0]?.id || '',
                      subject_id: subjects[0]?.id || '',
                      teacher_id: teachers[0]?.id || '',
                      day_of_week: '1',
                      start_time: '07:30',
                      end_time: '09:00',
                    });
                    setScheduleModal(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[42px]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Jadwal</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Hari &amp; Jam</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Mata Pelajaran</th>
                      <th className="px-4 py-3">Guru Pengampu</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schedules
                      .filter((sch) => {
                        const mDay =
                          scheduleDayFilter === 'all' ||
                          String(sch.day_of_week) === scheduleDayFilter;
                        const mCls =
                          scheduleClassFilter === 'all' ||
                          sch.classroom_id === scheduleClassFilter;
                        return mDay && mCls;
                      })
                      .map((sch) => {
                        const cls = classrooms.find((c) => c.id === sch.classroom_id)?.name || '—';
                        const sub = subjects.find((s) => s.id === sch.subject_id)?.name || '—';
                        const tch = teachers.find((t) => t.id === sch.teacher_id)?.full_name || '—';
                        return (
                          <tr key={sch.id}>
                            <td className="px-6 py-3.5 text-xs">
                              <span className="font-semibold text-slate-900">
                                {DAY_LABELS[sch.day_of_week]}
                              </span>{' '}
                              <span className="font-mono-tabular text-slate-600">
                                {sch.start_time.slice(0, 5)} – {sch.end_time.slice(0, 5)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-slate-800">{cls}</td>
                            <td className="px-4 py-3.5 text-slate-700">{sub}</td>
                            <td className="px-4 py-3.5 text-slate-700">{tch}</td>
                            <td className="px-6 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSchedule(sch.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Hapus</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {schedSubTab === 'years' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setYearModal(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white min-h-[42px]"
                >
                  <Calendar className="h-4 w-4" />
                  <span>Tambah Tahun Ajaran</span>
                </button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Tahun Ajaran</th>
                      <th className="px-4 py-3">Semester</th>
                      <th className="px-4 py-3">Rentang Tanggal</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {academicYears.map((ay) => (
                      <tr key={ay.id}>
                        <td className="px-6 py-3.5 font-semibold text-slate-900">{ay.name}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">{ay.semester}</td>
                        <td className="px-4 py-3.5 text-xs font-mono-tabular text-slate-600">
                          {ay.start_date} s.d. {ay.end_date}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold">
                          <span className={ay.is_active ? 'text-emerald-700' : 'text-slate-500'}>
                            {ay.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          {!ay.is_active && (
                            <button
                              type="button"
                              onClick={() => handleActivateYear(ay.id)}
                              className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700"
                            >
                              Jadikan Aktif
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {schedSubTab === 'holidays' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleAddHoliday}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit"
              >
                <h2 className="text-base font-bold text-slate-900">Tambah Hari Libur</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={holidayForm.holiday_date}
                    onChange={(e) =>
                      setHolidayForm((p) => ({ ...p, holiday_date: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keterangan Libur
                  </label>
                  <input
                    required
                    value={holidayForm.description}
                    onChange={(e) =>
                      setHolidayForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="Contoh: Hari Kemerdekaan RI"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-sky-600 py-2.5 text-xs font-semibold text-white min-h-[42px]"
                >
                  Simpan Hari Libur
                </button>
              </form>

              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Tanggal</th>
                      <th className="px-4 py-3">Keterangan</th>
                      <th className="px-6 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {holidays.map((h) => (
                      <tr key={h.id}>
                        <td className="px-6 py-3.5 font-mono-tabular text-xs font-semibold text-slate-900">
                          {h.holiday_date}
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">{h.description}</td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteHoliday(h.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AKUN GURU & PETUGAS SCAN */}
      {activeTab === 'head-accounts' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Akun Guru &amp; Petugas Scan Gerbang
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Buat dan kelola akun login untuk guru dan petugas scanner gerbang sekolah Anda.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAccountForm({
                  role: 'guru',
                  teacher_id: '',
                  full_name: '',
                  email: '',
                  phone: '',
                  password: '',
                });
                setAccountModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 min-h-[42px]"
            >
              <UserPlus className="h-4 w-4" />
              <span>Buat Akun Baru</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-6 py-3">Nama &amp; Email</th>
                  <th className="px-4 py-3">Peran</th>
                  <th className="px-4 py-3">Status Sandi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schoolAccounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-slate-900">{acc.full_name}</p>
                      <p className="text-xs font-mono text-slate-500">{acc.login_identifier}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold text-sky-700">
                      {ROLE_LABELS[acc.role]}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {acc.must_change_password ? 'Wajib Ganti Saat Login' : 'Sandi Pribadi'}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold">
                      <span className={acc.is_active ? 'text-emerald-700' : 'text-rose-700'}>
                        {acc.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(acc);
                          setResetPwd('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Reset Sandi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleAccount(acc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{acc.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: PENGATURAN SEKOLAH */}
      {activeTab === 'head-settings' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Pengaturan Jam, Zona Waktu &amp; GPS Sekolah
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Konfigurasi batas keterlambatan gerbang, jam pulang, zona waktu, dan radius GPS kelas.
            </p>
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Zona Waktu Sekolah
                </label>
                <select
                  value={settingsForm.timezone}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, timezone: e.target.value as SchoolTimezone }))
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
                  value={settingsForm.check_in_time}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, check_in_time: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jam Pulang Gerbang
                </label>
                <input
                  type="time"
                  value={settingsForm.check_out_time}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, check_out_time: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Batas Terlambat Gerbang (menit)
                </label>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.late_tolerance_minutes}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, late_tolerance_minutes: e.target.value }))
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
                  value={settingsForm.class_late_tolerance_minutes}
                  onChange={(e) =>
                    setSettingsForm((p) => ({
                      ...p,
                      class_late_tolerance_minutes: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Radius GPS Sekolah (meter)
                </label>
                <input
                  type="number"
                  min={10}
                  value={settingsForm.gps_radius_meters}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, gps_radius_meters: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Latitude Sekolah
                </label>
                <input
                  value={settingsForm.latitude}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, latitude: e.target.value }))}
                  placeholder="-6.200000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Longitude Sekolah
                </label>
                <input
                  value={settingsForm.longitude}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, longitude: e.target.value }))}
                  placeholder="106.816666"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
                />
              </div>
              <button
                type="button"
                onClick={handleGetGps}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 min-h-[42px]"
              >
                <MapPin className="h-4 w-4 text-sky-600" />
                <span>Ambil Lokasi GPS Saat Ini</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[44px]"
            >
              <Settings className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah'}</span>
            </button>
          </form>
        </div>
      )}

      {/* MODAL GURU */}
      {teacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingTeacher ? 'Ubah Data Guru' : 'Tambah Guru'}
            </h2>
            <form onSubmit={handleSaveTeacher} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={teacherForm.full_name}
                  onChange={(e) => setTeacherForm((p) => ({ ...p, full_name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NIP</label>
                <input
                  value={teacherForm.nip}
                  onChange={(e) => setTeacherForm((p) => ({ ...p, nip: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP</label>
                <input
                  value={teacherForm.phone}
                  onChange={(e) => setTeacherForm((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTeacherModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SISWA */}
      {studentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingStudent ? 'Ubah Data Siswa' : 'Tambah Siswa'}
            </h2>
            <form onSubmit={handleSaveStudent} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIS *</label>
                  <input
                    required
                    value={studentForm.nis}
                    onChange={(e) => setStudentForm((p) => ({ ...p, nis: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NISN</label>
                  <input
                    value={studentForm.nisn}
                    onChange={(e) => setStudentForm((p) => ({ ...p, nisn: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap Siswa *
                </label>
                <input
                  required
                  value={studentForm.full_name}
                  onChange={(e) => setStudentForm((p) => ({ ...p, full_name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
                <select
                  value={studentForm.classroom_id}
                  onChange={(e) =>
                    setStudentForm((p) => ({ ...p, classroom_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  <option value="">— Pilih Kelas —</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Orang Tua / Wali
                  </label>
                  <input
                    value={studentForm.parent_name}
                    onChange={(e) =>
                      setStudentForm((p) => ({ ...p, parent_name: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp Orang Tua
                  </label>
                  <input
                    value={studentForm.parent_whatsapp}
                    onChange={(e) =>
                      setStudentForm((p) => ({ ...p, parent_whatsapp: e.target.value }))
                    }
                    placeholder="08123456789"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                  {studentForm.parent_whatsapp.trim() && (
                    <p className="mt-1 text-[11px] font-mono text-emerald-700">
                      Format tersimpan: {normalizeWhatsappNumber(studentForm.parent_whatsapp)}
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  URL Foto Siswa (Opsional)
                </label>
                <input
                  value={studentForm.photo_url}
                  onChange={(e) => setStudentForm((p) => ({ ...p, photo_url: e.target.value }))}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStudentModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan Siswa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KELAS */}
      {classroomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingClassroom ? 'Ubah Kelas' : 'Tambah Kelas'}
            </h2>
            <form onSubmit={handleSaveClassroom} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kelas *
                </label>
                <input
                  required
                  value={classroomForm.name}
                  onChange={(e) => setClassroomForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Contoh: X IPA 1"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat</label>
                <input
                  value={classroomForm.grade_level}
                  onChange={(e) =>
                    setClassroomForm((p) => ({ ...p, grade_level: e.target.value }))
                  }
                  placeholder="Contoh: 10 / VII"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Wali Kelas
                </label>
                <select
                  value={classroomForm.homeroom_teacher_id}
                  onChange={(e) =>
                    setClassroomForm((p) => ({ ...p, homeroom_teacher_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  <option value="">— Pilih Wali Kelas —</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClassroomModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan Kelas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MAPEL */}
      {subjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingSubject ? 'Ubah Mata Pelajaran' : 'Tambah Mata Pelajaran'}
            </h2>
            <form onSubmit={handleSaveSubject} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kode Mapel
                </label>
                <input
                  value={subjectForm.code}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="Contoh: MAT"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Mata Pelajaran *
                </label>
                <input
                  required
                  value={subjectForm.name}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Contoh: Matematika Wajib"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjectModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAHUN AJARAN */}
      {yearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Tambah Tahun Ajaran</h2>
            <form onSubmit={handleSaveYear} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Tahun Ajaran *
                </label>
                <input
                  required
                  value={yearForm.name}
                  onChange={(e) => setYearForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="2026/2027"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                <select
                  value={yearForm.semester}
                  onChange={(e) =>
                    setYearForm((p) => ({ ...p, semester: e.target.value as 'Ganjil' | 'Genap' }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mulai</label>
                  <input
                    type="date"
                    required
                    value={yearForm.start_date}
                    onChange={(e) => setYearForm((p) => ({ ...p, start_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Selesai</label>
                  <input
                    type="date"
                    required
                    value={yearForm.end_date}
                    onChange={(e) => setYearForm((p) => ({ ...p, end_date: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setYearModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL JADWAL */}
      {scheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Tambah Jadwal Pelajaran</h2>
            <form onSubmit={handleSaveSchedule} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas *</label>
                <select
                  required
                  value={scheduleForm.classroom_id}
                  onChange={(e) =>
                    setScheduleForm((p) => ({ ...p, classroom_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mata Pelajaran *
                </label>
                <select
                  required
                  value={scheduleForm.subject_id}
                  onChange={(e) => setScheduleForm((p) => ({ ...p, subject_id: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Guru Pengampu *
                </label>
                <select
                  required
                  value={scheduleForm.teacher_id}
                  onChange={(e) => setScheduleForm((p) => ({ ...p, teacher_id: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hari</label>
                  <select
                    value={scheduleForm.day_of_week}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, day_of_week: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm min-h-[42px]"
                  >
                    {Object.entries(DAY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mulai</label>
                  <input
                    type="time"
                    required
                    value={scheduleForm.start_time}
                    onChange={(e) =>
                      setScheduleForm((p) => ({ ...p, start_time: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Selesai</label>
                  <input
                    type="time"
                    required
                    value={scheduleForm.end_time}
                    onChange={(e) => setScheduleForm((p) => ({ ...p, end_time: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm min-h-[42px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScheduleModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BUAT AKUN GURU / PETUGAS SCAN */}
      {accountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Buat Akun Guru / Petugas Scan</h2>
            <form onSubmit={handleCreateAccount} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                <select
                  value={accountForm.role}
                  onChange={(e) =>
                    setAccountForm((p) => ({
                      ...p,
                      role: e.target.value as 'guru' | 'petugas_scan',
                      teacher_id: '',
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                >
                  <option value="guru">Guru</option>
                  <option value="petugas_scan">Petugas Scan Gerbang</option>
                </select>
              </div>

              {accountForm.role === 'guru' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tautkan ke Data Guru
                  </label>
                  <select
                    value={accountForm.teacher_id}
                    onChange={(e) => {
                      const t = teachers.find((x) => x.id === e.target.value);
                      setAccountForm((p) => ({
                        ...p,
                        teacher_id: e.target.value,
                        full_name: t ? t.full_name : p.full_name,
                        phone: t?.phone || p.phone,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
                  >
                    <option value="">— Pilih Data Guru (Opsional) —</option>
                    {teachers
                      .filter((t) => !t.profile_id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  value={accountForm.full_name}
                  onChange={(e) => setAccountForm((p) => ({ ...p, full_name: e.target.value }))}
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
                  value={accountForm.email}
                  onChange={(e) => setAccountForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kata Sandi Awal (Min. 8 Karakter) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={accountForm.password}
                  onChange={(e) => setAccountForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAccountModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  {saving ? 'Membuat...' : 'Buat Akun'}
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
            <h2 className="text-lg font-bold text-slate-900">Reset Kata Sandi Akun</h2>
            <p className="mt-1 text-xs text-slate-600">
              {resetTarget.full_name} ({resetTarget.login_identifier})
            </p>
            <form onSubmit={handleResetAccountPwd} className="mt-4 space-y-4">
              <input
                type="password"
                required
                minLength={8}
                value={resetPwd}
                onChange={(e) => setResetPwd(e.target.value)}
                placeholder="Kata sandi sementara baru (min. 8 karakter)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[42px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Reset Sandi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ExcelImportModal
        open={importModalType !== null}
        type={importModalType || 'students'}
        schoolId={schoolId}
        classrooms={classrooms}
        onClose={() => setImportModalType(null)}
        onImported={loadSchoolData}
      />
    </div>
  );
};
