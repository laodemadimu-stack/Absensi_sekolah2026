export type UserRole = 'developer' | 'kepala_sekolah' | 'guru' | 'petugas_scan';

export type SchoolTimezone = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';

export type WaProvider = 'fonnte' | 'whatsapp_cloud';

export interface School {
  id: string;
  name: string;
  npsn: string | null;
  address: string | null;
  timezone: SchoolTimezone;
  latitude: number | null;
  longitude: number | null;
  gps_radius_meters: number;
  check_in_time: string;
  late_tolerance_minutes: number;
  check_out_time: string;
  class_late_tolerance_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  school_id: string | null;
  full_name: string;
  login_identifier: string;
  role: UserRole;
  must_change_password: boolean;
  is_active: boolean;
  avatar_url: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface AcademicYear {
  id: string;
  school_id: string;
  name: string;
  semester: 'Ganjil' | 'Genap';
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at: string;
}

export interface Holiday {
  id: string;
  school_id: string;
  holiday_date: string;
  description: string;
  created_at: string;
}

export interface Teacher {
  id: string;
  school_id: string;
  profile_id: string | null;
  nip: string | null;
  full_name: string;
  phone: string | null;
  photo_url: string | null;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Classroom {
  id: string;
  school_id: string;
  name: string;
  grade_level: string | null;
  homeroom_teacher_id: string | null;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  school_id: string;
  classroom_id: string | null;
  nis: string;
  nisn: string | null;
  full_name: string;
  photo_url: string | null;
  parent_name: string | null;
  parent_whatsapp: string | null;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: string;
  school_id: string;
  code: string | null;
  name: string;
  created_at: string;
}

export interface Schedule {
  id: string;
  school_id: string;
  academic_year_id: string | null;
  classroom_id: string;
  subject_id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  created_at: string;
}

export interface WhatsappSettings {
  id: string;
  school_id: string | null;
  provider: WaProvider;
  is_enabled: boolean;
  send_on_check_in: boolean;
  send_on_late: boolean;
  send_on_check_out: boolean;
  message_template: string;
  updated_by: string | null;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  school_id: string | null;
  actor_id: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface TeacherGateAttendance {
  id: string;
  school_id: string;
  teacher_id: string;
  attendance_date: string;
  check_in_at: string | null;
  check_in_status: 'tepat_waktu' | 'terlambat' | null;
  check_out_at: string | null;
  notes: string | null;
}

export interface StudentGateAttendance {
  id: string;
  school_id: string;
  student_id: string;
  attendance_date: string;
  check_in_at: string | null;
  check_in_status: 'tepat_waktu' | 'terlambat' | null;
  check_out_at: string | null;
  early_leave_approved: boolean;
  early_leave_reason: string | null;
  notes: string | null;
}

export interface GateScanRpcResult {
  ok: boolean;
  code?: string;
  entity_type?: 'teacher' | 'student';
  action?: 'check_in' | 'check_out';
  status?: 'tepat_waktu' | 'terlambat' | 'pulang' | 'pulang_awal';
  attendance_id?: string;
  full_name?: string;
  subtitle?: string;
  photo_url?: string | null;
  local_time?: string;
  local_date?: string;
  message: string;
}

export type ClassAttendanceStatus = 'hadir' | 'alpa' | 'sakit' | 'izin';

export interface ClassSession {
  id: string;
  school_id: string;
  schedule_id: string;
  classroom_id: string;
  teacher_id: string;
  session_date: string;
  checked_in_at: string;
  teacher_lat: number | null;
  teacher_lng: number | null;
  distance_meters: number | null;
  is_submitted: boolean;
  submitted_at: string | null;
  notes: string | null;
}

export interface ClassStudentAttendance {
  id: string;
  school_id: string;
  class_session_id: string;
  student_id: string;
  status: ClassAttendanceStatus;
  gate_warning: boolean;
  notes: string | null;
  updated_by: string | null;
}

export interface ClassroomScanRpcResult {
  ok: boolean;
  code?: string;
  session_id?: string;
  classroom_id?: string;
  classroom_name?: string;
  subject_name?: string;
  start_time?: string;
  end_time?: string;
  distance_meters?: number;
  max_radius?: number;
  is_submitted?: boolean;
  message: string;
}

export interface WhatsappQueueItem {
  id: string;
  school_id: string;
  student_id: string;
  attendance_id: string | null;
  event_type: 'datang' | 'terlambat' | 'pulang';
  event_date: string;
  recipient_phone: string;
  message_body: string;
  provider: WaProvider;
  status: 'pending' | 'sent' | 'failed';
  attempt_count: number;
  max_attempts: number;
  last_error: string | null;
  provider_message_id: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface AttendanceAuditLog {
  id: string;
  school_id: string;
  entity_type: 'student_gate' | 'teacher_gate' | 'class_attendance';
  record_id: string;
  changed_by: string;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown>;
  reason: string;
  created_at: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  developer: 'Developer Utama',
  kepala_sekolah: 'Kepala Sekolah',
  guru: 'Guru',
  petugas_scan: 'Petugas Scan Gerbang',
};

export const TIMEZONE_LABELS: Record<SchoolTimezone, string> = {
  'Asia/Jakarta': 'WIB (UTC+7)',
  'Asia/Makassar': 'WITA (UTC+8)',
  'Asia/Jayapura': 'WIT (UTC+9)',
};

export const DAY_LABELS: Record<number, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  7: 'Minggu',
};

export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  if (digits.startsWith('0062')) return digits.slice(2);
  return digits;
}
