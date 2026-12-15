-- ==============================================================================
-- ABSENSI SEKOLAH QR - SKEMA DATABASE LENGKAP (MULTI-TENANT SUPABASE)
-- ==============================================================================
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor.
-- Skrip bersifat idempoten untuk seed akun Developer bawaan.
-- ==============================================================================

-- 1. EKSTENSI YANG DIBUTUHKAN
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 2. TIPE DATA ENUM
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('developer', 'kepala_sekolah', 'guru', 'petugas_scan');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.class_attendance_status AS ENUM ('hadir', 'alpa', 'sakit', 'izin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.wa_provider AS ENUM ('fonnte', 'whatsapp_cloud');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.wa_queue_status AS ENUM ('pending', 'sent', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. FUNGSI UTILITAS UMUM
CREATE OR REPLACE FUNCTION public.normalize_indonesian_phone(raw_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cleaned text;
BEGIN
  IF raw_phone IS NULL OR btrim(raw_phone) = '' THEN
    RETURN NULL;
  END IF;
  cleaned := regexp_replace(raw_phone, '[^0-9]', '', 'g');
  IF cleaned LIKE '08%' THEN
    cleaned := '62' || substr(cleaned, 2);
  ELSIF cleaned LIKE '8%' THEN
    cleaned := '62' || cleaned;
  ELSIF cleaned LIKE '0062%' THEN
    cleaned := substr(cleaned, 3);
  END IF;
  RETURN cleaned;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.haversine_distance_meters(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
RETURNS double precision
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  r constant double precision := 6371000.0;
  dlat double precision;
  dlon double precision;
  a double precision;
  c double precision;
BEGIN
  IF lat1 IS NULL OR lon1 IS NULL OR lat2 IS NULL OR lon2 IS NULL THEN
    RETURN NULL;
  END IF;
  dlat := radians(lat2 - lat1);
  dlon := radians(lon2 - lon1);
  a := sin(dlat / 2.0)^2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2.0)^2;
  c := 2.0 * atan2(sqrt(a), sqrt(1.0 - a));
  RETURN r * c;
END;
$$;

-- 4. TABEL UTAMA
CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  npsn text,
  address text,
  timezone text NOT NULL DEFAULT 'Asia/Jakarta'
    CHECK (timezone IN ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')),
  latitude double precision,
  longitude double precision,
  gps_radius_meters integer NOT NULL DEFAULT 150 CHECK (gps_radius_meters >= 10),
  check_in_time time NOT NULL DEFAULT '07:00:00',
  late_tolerance_minutes integer NOT NULL DEFAULT 15 CHECK (late_tolerance_minutes >= 0),
  check_out_time time NOT NULL DEFAULT '14:00:00',
  class_late_tolerance_minutes integer NOT NULL DEFAULT 10 CHECK (class_late_tolerance_minutes >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  login_identifier text NOT NULL,
  role public.user_role NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  avatar_url text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_school_required_for_non_dev
    CHECK (role = 'developer' OR school_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  semester text NOT NULL CHECK (semester IN ('Ganjil', 'Genap')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name, semester)
);

CREATE TABLE IF NOT EXISTS public.holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  holiday_date date NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, holiday_date)
);

CREATE TABLE IF NOT EXISTS public.teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  nip text,
  full_name text NOT NULL,
  phone text,
  photo_url text,
  qr_token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(16), 'hex'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.classrooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  grade_level text,
  homeroom_teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  qr_token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(16), 'hex'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  classroom_id uuid REFERENCES public.classrooms(id) ON DELETE SET NULL,
  nis text NOT NULL,
  nisn text,
  full_name text NOT NULL,
  photo_url text,
  parent_name text,
  parent_whatsapp text,
  qr_token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(16), 'hex'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, nis)
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  code text,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS public.schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS public.teacher_gate_attendances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  check_in_at timestamptz,
  check_in_status text CHECK (check_in_status IN ('tepat_waktu', 'terlambat')),
  check_out_at timestamptz,
  scanned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, teacher_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.student_gate_attendances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  check_in_at timestamptz,
  check_in_status text CHECK (check_in_status IN ('tepat_waktu', 'terlambat')),
  check_out_at timestamptz,
  early_leave_approved boolean NOT NULL DEFAULT false,
  early_leave_reason text,
  scanned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, student_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.class_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  schedule_id uuid NOT NULL REFERENCES public.schedules(id) ON DELETE CASCADE,
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  session_date date NOT NULL,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  teacher_lat double precision,
  teacher_lng double precision,
  distance_meters double precision,
  is_submitted boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, schedule_id, session_date)
);

CREATE TABLE IF NOT EXISTS public.class_student_attendances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_session_id uuid NOT NULL REFERENCES public.class_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status public.class_attendance_status NOT NULL DEFAULT 'hadir',
  gate_warning boolean NOT NULL DEFAULT false,
  notes text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_session_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('student_gate', 'teacher_gate', 'class_attendance')),
  record_id uuid NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_value jsonb,
  new_value jsonb NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid UNIQUE REFERENCES public.schools(id) ON DELETE CASCADE,
  provider public.wa_provider NOT NULL DEFAULT 'fonnte',
  is_enabled boolean NOT NULL DEFAULT true,
  send_on_check_in boolean NOT NULL DEFAULT true,
  send_on_late boolean NOT NULL DEFAULT true,
  send_on_check_out boolean NOT NULL DEFAULT true,
  message_template text NOT NULL DEFAULT 'Yth. Orang tua/wali {nama_siswa}, ananda telah {status} di {nama_sekolah} pada {tanggal} pukul {jam}.',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attendance_id uuid REFERENCES public.student_gate_attendances(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('datang', 'terlambat', 'pulang')),
  event_date date NOT NULL,
  recipient_phone text NOT NULL,
  message_body text NOT NULL,
  provider public.wa_provider NOT NULL DEFAULT 'fonnte',
  status public.wa_queue_status NOT NULL DEFAULT 'pending',
  attempt_count smallint NOT NULL DEFAULT 0,
  max_attempts smallint NOT NULL DEFAULT 3,
  last_error text,
  provider_message_id text,
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, student_id, event_type, event_date)
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. INDEX PERFORMA
CREATE INDEX IF NOT EXISTS idx_profiles_school_role ON public.profiles(school_id, role);
CREATE INDEX IF NOT EXISTS idx_teachers_school ON public.teachers(school_id);
CREATE INDEX IF NOT EXISTS idx_teachers_qr ON public.teachers(qr_token);
CREATE INDEX IF NOT EXISTS idx_classrooms_school ON public.classrooms(school_id);
CREATE INDEX IF NOT EXISTS idx_classrooms_qr ON public.classrooms(qr_token);
CREATE INDEX IF NOT EXISTS idx_students_school_class ON public.students(school_id, classroom_id);
CREATE INDEX IF NOT EXISTS idx_students_qr ON public.students(qr_token);
CREATE INDEX IF NOT EXISTS idx_schedules_school_day ON public.schedules(school_id, day_of_week, start_time);
CREATE INDEX IF NOT EXISTS idx_teacher_gate_school_date ON public.teacher_gate_attendances(school_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_student_gate_school_date ON public.student_gate_attendances(school_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_class_sessions_school_date ON public.class_sessions(school_id, session_date);
CREATE INDEX IF NOT EXISTS idx_class_student_att_session ON public.class_student_attendances(class_session_id);
CREATE INDEX IF NOT EXISTS idx_wa_queue_pending ON public.whatsapp_queue(status, next_retry_at) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_activity_logs_school_time ON public.activity_logs(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_school_time ON public.attendance_audit_logs(school_id, created_at DESC);

-- 6. TRIGGER OTOMATIS (UPDATED_AT & NORMALISASI NOMOR WHATSAPP)
CREATE OR REPLACE FUNCTION public.trigger_normalize_student_phone()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.parent_whatsapp := public.normalize_indonesian_phone(NEW.parent_whatsapp);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_students_normalize_phone ON public.students;
CREATE TRIGGER trg_students_normalize_phone
  BEFORE INSERT OR UPDATE OF parent_whatsapp ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.trigger_normalize_student_phone();

DROP TRIGGER IF EXISTS trg_schools_updated ON public.schools;
CREATE TRIGGER trg_schools_updated BEFORE UPDATE ON public.schools FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_teachers_updated ON public.teachers;
CREATE TRIGGER trg_teachers_updated BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_classrooms_updated ON public.classrooms;
CREATE TRIGGER trg_classrooms_updated BEFORE UPDATE ON public.classrooms FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_students_updated ON public.students;
CREATE TRIGGER trg_students_updated BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_teacher_gate_updated ON public.teacher_gate_attendances;
CREATE TRIGGER trg_teacher_gate_updated BEFORE UPDATE ON public.teacher_gate_attendances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_student_gate_updated ON public.student_gate_attendances;
CREATE TRIGGER trg_student_gate_updated BEFORE UPDATE ON public.student_gate_attendances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_class_student_updated ON public.class_student_attendances;
CREATE TRIGGER trg_class_student_updated BEFORE UPDATE ON public.class_student_attendances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. FUNGSI KEAMANAN & HELPER RLS (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.get_my_school_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT school_id FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.is_developer()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'developer' AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_active(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_active FROM public.schools WHERE id = p_school_id), false);
$$;

-- RPC aman untuk menandai bahwa user sudah mengganti password pertama kali
CREATE OR REPLACE FUNCTION public.complete_first_password_change()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_school_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Tidak terautentikasi.';
  END IF;

  SELECT school_id INTO v_school_id FROM public.profiles WHERE id = v_uid;

  UPDATE public.profiles
  SET must_change_password = false,
      updated_at = now()
  WHERE id = v_uid;

  INSERT INTO public.activity_logs (school_id, actor_id, action, details)
  VALUES (v_school_id, v_uid, 'PASSWORD_FIRST_CHANGE_COMPLETED', jsonb_build_object('user_id', v_uid));
END;
$$;

-- 8. RPC PROSES SCAN QR GERBANG (GURU & SISWA) - PENENTUAN WAKTU DI SERVER
CREATE OR REPLACE FUNCTION public.process_gate_qr_scan(
  p_qr_token text,
  p_scan_mode text DEFAULT 'auto',
  p_early_leave_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_school_id uuid;
  v_school public.schools%ROWTYPE;
  v_local_ts timestamp;
  v_local_date date;
  v_local_time time;
  v_cutoff_late time;
  v_teacher public.teachers%ROWTYPE;
  v_student public.students%ROWTYPE;
  v_classroom_name text;
  v_existing_t public.teacher_gate_attendances%ROWTYPE;
  v_existing_s public.student_gate_attendances%ROWTYPE;
  v_status text;
  v_att_id uuid;
  v_wa_setting public.whatsapp_settings%ROWTYPE;
  v_wa_event text;
  v_wa_msg text;
  v_holiday_desc text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Sesi login tidak valid.');
  END IF;

  SELECT role, school_id INTO v_role, v_school_id
  FROM public.profiles
  WHERE id = v_uid AND is_active = true;

  IF v_role NOT IN ('petugas_scan', 'kepala_sekolah') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Peran Anda tidak memiliki izin melakukan scan gerbang.');
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id;
  IF NOT FOUND OR NOT v_school.is_active THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHOOL_INACTIVE', 'message', 'Sekolah tidak aktif.');
  END IF;

  v_local_ts := now() AT TIME ZONE v_school.timezone;
  v_local_date := v_local_ts::date;
  v_local_time := v_local_ts::time;
  v_cutoff_late := v_school.check_in_time + make_interval(mins => v_school.late_tolerance_minutes);

  -- Cek hari libur
  SELECT description INTO v_holiday_desc
  FROM public.holidays
  WHERE school_id = v_school_id AND holiday_date = v_local_date;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'HOLIDAY', 'message', 'Hari ini tercatat sebagai hari libur: ' || v_holiday_desc);
  END IF;

  -- A. Cek apakah token milik GURU di sekolah ini
  SELECT * INTO v_teacher
  FROM public.teachers
  WHERE school_id = v_school_id AND qr_token = p_qr_token AND is_active = true;

  IF FOUND THEN
    SELECT * INTO v_existing_t
    FROM public.teacher_gate_attendances
    WHERE school_id = v_school_id AND teacher_id = v_teacher.id AND attendance_date = v_local_date;

    IF p_scan_mode = 'in' OR (p_scan_mode = 'auto' AND (NOT FOUND OR v_existing_t.check_in_at IS NULL)) THEN
      IF FOUND AND v_existing_t.check_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'DUPLICATE_CHECK_IN',
          'entity_type', 'teacher',
          'full_name', v_teacher.full_name,
          'photo_url', v_teacher.photo_url,
          'message', 'Scan datang ganda ditolak. Guru sudah tercatat masuk hari ini pukul ' || to_char(v_existing_t.check_in_at AT TIME ZONE v_school.timezone, 'HH24:MI')
        );
      END IF;

      v_status := CASE WHEN v_local_time > v_cutoff_late THEN 'terlambat' ELSE 'tepat_waktu' END;

      INSERT INTO public.teacher_gate_attendances (
        school_id, teacher_id, attendance_date, check_in_at, check_in_status, scanned_by
      ) VALUES (
        v_school_id, v_teacher.id, v_local_date, now(), v_status, v_uid
      )
      RETURNING id INTO v_att_id;

      RETURN jsonb_build_object(
        'ok', true,
        'entity_type', 'teacher',
        'action', 'check_in',
        'status', v_status,
        'full_name', v_teacher.full_name,
        'subtitle', COALESCE('NIP ' || v_teacher.nip, 'Guru'),
        'photo_url', v_teacher.photo_url,
        'local_time', to_char(v_local_ts, 'HH24:MI:SS'),
        'local_date', to_char(v_local_date, 'YYYY-MM-DD'),
        'message', CASE WHEN v_status = 'terlambat' THEN 'Absen datang guru berhasil (Terlambat).' ELSE 'Absen datang guru berhasil (Tepat Waktu).' END
      );
    ELSE
      -- Scan Pulang Guru
      IF NOT FOUND OR v_existing_t.check_in_at IS NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'NO_CHECK_IN',
          'entity_type', 'teacher',
          'full_name', v_teacher.full_name,
          'message', 'Guru belum melakukan scan datang hari ini.'
        );
      END IF;

      IF v_existing_t.check_out_at IS NOT NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'DUPLICATE_CHECK_OUT',
          'entity_type', 'teacher',
          'full_name', v_teacher.full_name,
          'message', 'Scan pulang ganda ditolak. Guru sudah tercatat pulang pukul ' || to_char(v_existing_t.check_out_at AT TIME ZONE v_school.timezone, 'HH24:MI')
        );
      END IF;

      IF v_local_time < v_school.check_out_time AND (p_early_leave_reason IS NULL OR btrim(p_early_leave_reason) = '') THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'EARLY_LEAVE_NOT_ALLOWED',
          'entity_type', 'teacher',
          'full_name', v_teacher.full_name,
          'message', 'Belum memasuki jam pulang (' || to_char(v_school.check_out_time, 'HH24:MI') || '). Masukkan alasan izin pulang awal jika diizinkan.'
        );
      END IF;

      UPDATE public.teacher_gate_attendances
      SET check_out_at = now(),
          notes = COALESCE(NULLIF(btrim(p_early_leave_reason), ''), notes),
          scanned_by = v_uid
      WHERE id = v_existing_t.id;

      RETURN jsonb_build_object(
        'ok', true,
        'entity_type', 'teacher',
        'action', 'check_out',
        'status', 'pulang',
        'full_name', v_teacher.full_name,
        'subtitle', COALESCE('NIP ' || v_teacher.nip, 'Guru'),
        'photo_url', v_teacher.photo_url,
        'local_time', to_char(v_local_ts, 'HH24:MI:SS'),
        'local_date', to_char(v_local_date, 'YYYY-MM-DD'),
        'message', 'Absen pulang guru berhasil dicatat.'
      );
    END IF;
  END IF;

  -- B. Cek apakah token milik SISWA di sekolah ini
  SELECT * INTO v_student
  FROM public.students
  WHERE school_id = v_school_id AND qr_token = p_qr_token AND is_active = true;

  IF FOUND THEN
    SELECT name INTO v_classroom_name FROM public.classrooms WHERE id = v_student.classroom_id;

    SELECT * INTO v_existing_s
    FROM public.student_gate_attendances
    WHERE school_id = v_school_id AND student_id = v_student.id AND attendance_date = v_local_date;

    IF p_scan_mode = 'in' OR (p_scan_mode = 'auto' AND (NOT FOUND OR v_existing_s.check_in_at IS NULL)) THEN
      IF FOUND AND v_existing_s.check_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'DUPLICATE_CHECK_IN',
          'entity_type', 'student',
          'full_name', v_student.full_name,
          'subtitle', COALESCE(v_classroom_name, 'Siswa'),
          'photo_url', v_student.photo_url,
          'message', 'Scan datang ganda ditolak. Siswa sudah tercatat masuk pukul ' || to_char(v_existing_s.check_in_at AT TIME ZONE v_school.timezone, 'HH24:MI')
        );
      END IF;

      v_status := CASE WHEN v_local_time > v_cutoff_late THEN 'terlambat' ELSE 'tepat_waktu' END;

      INSERT INTO public.student_gate_attendances (
        school_id, student_id, attendance_date, check_in_at, check_in_status, scanned_by
      ) VALUES (
        v_school_id, v_student.id, v_local_date, now(), v_status, v_uid
      )
      RETURNING id INTO v_att_id;

      -- Antrekan notifikasi WhatsApp jika nomor orang tua tersedia (scan tetap tersimpan walau WA gagal)
      BEGIN
        SELECT * INTO v_wa_setting
        FROM public.whatsapp_settings
        WHERE school_id = v_school_id OR school_id IS NULL
        ORDER BY school_id NULLS LAST
        LIMIT 1;

        v_wa_event := CASE WHEN v_status = 'terlambat' THEN 'terlambat' ELSE 'datang' END;
        IF v_student.parent_whatsapp IS NOT NULL AND btrim(v_student.parent_whatsapp) <> '' THEN
          IF COALESCE(v_wa_setting.is_enabled, true) AND (
            (v_wa_event = 'datang' AND COALESCE(v_wa_setting.send_on_check_in, true)) OR
            (v_wa_event = 'terlambat' AND COALESCE(v_wa_setting.send_on_late, true))
          ) THEN
            v_wa_msg := COALESCE(
              v_wa_setting.message_template,
              'Yth. Orang tua/wali {nama_siswa}, ananda telah {status} di {nama_sekolah} pada {tanggal} pukul {jam}.'
            );
            v_wa_msg := replace(v_wa_msg, '{nama_siswa}', v_student.full_name);
            v_wa_msg := replace(v_wa_msg, '{status}', v_wa_event);
            v_wa_msg := replace(v_wa_msg, '{nama_sekolah}', v_school.name);
            v_wa_msg := replace(v_wa_msg, '{tanggal}', to_char(v_local_date, 'DD-MM-YYYY'));
            v_wa_msg := replace(v_wa_msg, '{jam}', to_char(v_local_ts, 'HH24:MI'));

            INSERT INTO public.whatsapp_queue (
              school_id, student_id, attendance_id, event_type, event_date,
              recipient_phone, message_body, provider
            ) VALUES (
              v_school_id, v_student.id, v_att_id, v_wa_event, v_local_date,
              v_student.parent_whatsapp, v_wa_msg, COALESCE(v_wa_setting.provider, 'fonnte')
            )
            ON CONFLICT (school_id, student_id, event_type, event_date) DO NOTHING;
          END IF;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        -- Abaikan kegagalan antrean agar scan tetap tersimpan
        NULL;
      END;

      RETURN jsonb_build_object(
        'ok', true,
        'entity_type', 'student',
        'action', 'check_in',
        'status', v_status,
        'attendance_id', v_att_id,
        'full_name', v_student.full_name,
        'subtitle', COALESCE(v_classroom_name || ' · NIS ' || v_student.nis, 'NIS ' || v_student.nis),
        'photo_url', v_student.photo_url,
        'local_time', to_char(v_local_ts, 'HH24:MI:SS'),
        'local_date', to_char(v_local_date, 'YYYY-MM-DD'),
        'message', CASE WHEN v_status = 'terlambat' THEN 'Siswa tercatat TERLAMBAT.' ELSE 'Siswa tercatat DATANG tepat waktu.' END
      );
    ELSE
      -- Scan Pulang Siswa
      IF NOT FOUND OR v_existing_s.check_in_at IS NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'NO_CHECK_IN',
          'entity_type', 'student',
          'full_name', v_student.full_name,
          'subtitle', COALESCE(v_classroom_name, 'Siswa'),
          'photo_url', v_student.photo_url,
          'message', 'Siswa belum melakukan scan datang hari ini.'
        );
      END IF;

      IF v_existing_s.check_out_at IS NOT NULL THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'DUPLICATE_CHECK_OUT',
          'entity_type', 'student',
          'full_name', v_student.full_name,
          'subtitle', COALESCE(v_classroom_name, 'Siswa'),
          'photo_url', v_student.photo_url,
          'message', 'Scan pulang ganda ditolak. Siswa sudah pulang pukul ' || to_char(v_existing_s.check_out_at AT TIME ZONE v_school.timezone, 'HH24:MI')
        );
      END IF;

      IF v_local_time < v_school.check_out_time AND (p_early_leave_reason IS NULL OR btrim(p_early_leave_reason) = '') THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'EARLY_LEAVE_REQUIRED',
          'entity_type', 'student',
          'full_name', v_student.full_name,
          'subtitle', COALESCE(v_classroom_name, 'Siswa'),
          'photo_url', v_student.photo_url,
          'message', 'Belum masuk jam pulang (' || to_char(v_school.check_out_time, 'HH24:MI') || '). Diperlukan izin pulang awal.'
        );
      END IF;

      UPDATE public.student_gate_attendances
      SET check_out_at = now(),
          early_leave_approved = (v_local_time < v_school.check_out_time),
          early_leave_reason = NULLIF(btrim(p_early_leave_reason), ''),
          scanned_by = v_uid
      WHERE id = v_existing_s.id
      RETURNING id INTO v_att_id;

      BEGIN
        SELECT * INTO v_wa_setting
        FROM public.whatsapp_settings
        WHERE school_id = v_school_id OR school_id IS NULL
        ORDER BY school_id NULLS LAST
        LIMIT 1;

        IF v_student.parent_whatsapp IS NOT NULL AND btrim(v_student.parent_whatsapp) <> '' THEN
          IF COALESCE(v_wa_setting.is_enabled, true) AND COALESCE(v_wa_setting.send_on_check_out, true) THEN
            v_wa_msg := COALESCE(
              v_wa_setting.message_template,
              'Yth. Orang tua/wali {nama_siswa}, ananda telah {status} di {nama_sekolah} pada {tanggal} pukul {jam}.'
            );
            v_wa_msg := replace(v_wa_msg, '{nama_siswa}', v_student.full_name);
            v_wa_msg := replace(v_wa_msg, '{status}', 'pulang');
            v_wa_msg := replace(v_wa_msg, '{nama_sekolah}', v_school.name);
            v_wa_msg := replace(v_wa_msg, '{tanggal}', to_char(v_local_date, 'DD-MM-YYYY'));
            v_wa_msg := replace(v_wa_msg, '{jam}', to_char(v_local_ts, 'HH24:MI'));

            INSERT INTO public.whatsapp_queue (
              school_id, student_id, attendance_id, event_type, event_date,
              recipient_phone, message_body, provider
            ) VALUES (
              v_school_id, v_student.id, v_att_id, 'pulang', v_local_date,
              v_student.parent_whatsapp, v_wa_msg, COALESCE(v_wa_setting.provider, 'fonnte')
            )
            ON CONFLICT (school_id, student_id, event_type, event_date) DO NOTHING;
          END IF;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      RETURN jsonb_build_object(
        'ok', true,
        'entity_type', 'student',
        'action', 'check_out',
        'status', CASE WHEN v_local_time < v_school.check_out_time THEN 'pulang_awal' ELSE 'pulang' END,
        'attendance_id', v_att_id,
        'full_name', v_student.full_name,
        'subtitle', COALESCE(v_classroom_name || ' · NIS ' || v_student.nis, 'NIS ' || v_student.nis),
        'photo_url', v_student.photo_url,
        'local_time', to_char(v_local_ts, 'HH24:MI:SS'),
        'local_date', to_char(v_local_date, 'YYYY-MM-DD'),
        'message', 'Absen pulang siswa berhasil dicatat.'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', false, 'code', 'QR_NOT_FOUND', 'message', 'Kode QR tidak dikenali atau bukan milik sekolah ini.');
END;
$$;

-- 9. RPC SCAN QR KELAS OLEH GURU MAPEL (VALIDASI JADWAL + GPS RADIUS)
CREATE OR REPLACE FUNCTION public.process_classroom_qr_scan(
  p_qr_token text,
  p_lat double precision,
  p_lng double precision
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_school_id uuid;
  v_school public.schools%ROWTYPE;
  v_teacher public.teachers%ROWTYPE;
  v_classroom public.classrooms%ROWTYPE;
  v_local_ts timestamp;
  v_local_date date;
  v_local_time time;
  v_dow smallint;
  v_schedule record;
  v_distance double precision;
  v_session public.class_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Sesi login tidak valid.');
  END IF;

  SELECT role, school_id INTO v_role, v_school_id FROM public.profiles WHERE id = v_uid AND is_active = true;
  IF v_role <> 'guru' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'Hanya akun Guru yang dapat melakukan scan QR kelas.');
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id;
  IF NOT FOUND OR NOT v_school.is_active THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHOOL_INACTIVE', 'message', 'Sekolah tidak aktif.');
  END IF;

  SELECT * INTO v_teacher FROM public.teachers WHERE profile_id = v_uid AND school_id = v_school_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TEACHER_NOT_LINKED', 'message', 'Profil guru belum ditautkan ke data guru sekolah.');
  END IF;

  SELECT * INTO v_classroom FROM public.classrooms WHERE school_id = v_school_id AND qr_token = p_qr_token AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CLASS_QR_NOT_FOUND', 'message', 'Kode QR ruangan kelas tidak valid.');
  END IF;

  -- Validasi GPS radius sekolah jika koordinat sekolah sudah dikonfigurasi
  IF v_school.latitude IS NOT NULL AND v_school.longitude IS NOT NULL THEN
    IF p_lat IS NULL OR p_lng IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'GPS_REQUIRED', 'message', 'Lokasi GPS wajib diaktifkan untuk absensi di dalam kelas.');
    END IF;
    v_distance := public.haversine_distance_meters(v_school.latitude, v_school.longitude, p_lat, p_lng);
    IF v_distance > v_school.gps_radius_meters THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'OUT_OF_RADIUS',
        'distance_meters', round(v_distance::numeric, 1),
        'max_radius', v_school.gps_radius_meters,
        'message', 'Posisi Anda berada di luar radius sekolah (' || round(v_distance::numeric, 0) || 'm dari batas ' || v_school.gps_radius_meters || 'm).'
      );
    END IF;
  END IF;

  v_local_ts := now() AT TIME ZONE v_school.timezone;
  v_local_date := v_local_ts::date;
  v_local_time := v_local_ts::time;
  v_dow := EXTRACT(ISODOW FROM v_local_date)::smallint;

  SELECT s.*, sub.name AS subject_name
  INTO v_schedule
  FROM public.schedules s
  JOIN public.subjects sub ON sub.id = s.subject_id
  WHERE s.school_id = v_school_id
    AND s.classroom_id = v_classroom.id
    AND s.teacher_id = v_teacher.id
    AND s.day_of_week = v_dow
    AND s.is_active = true
    AND v_local_time BETWEEN (s.start_time - interval '15 minutes') AND s.end_time
  ORDER BY s.start_time
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_SCHEDULE',
      'classroom_name', v_classroom.name,
      'message', 'Anda tidak memiliki jadwal aktif di kelas ' || v_classroom.name || ' pada jam ' || to_char(v_local_time, 'HH24:MI') || '.'
    );
  END IF;

  -- Buat atau ambil sesi kelas hari ini
  INSERT INTO public.class_sessions (
    school_id, schedule_id, classroom_id, teacher_id, session_date,
    teacher_lat, teacher_lng, distance_meters
  ) VALUES (
    v_school_id, v_schedule.id, v_classroom.id, v_teacher.id, v_local_date,
    p_lat, p_lng, v_distance
  )
  ON CONFLICT (school_id, schedule_id, session_date)
  DO UPDATE SET
    teacher_lat = COALESCE(EXCLUDED.teacher_lat, public.class_sessions.teacher_lat),
    teacher_lng = COALESCE(EXCLUDED.teacher_lng, public.class_sessions.teacher_lng)
  RETURNING * INTO v_session;

  -- Inisialisasi baris absensi siswa dengan default 'hadir' + penanda peringatan jika belum scan gerbang
  INSERT INTO public.class_student_attendances (
    school_id, class_session_id, student_id, status, gate_warning, updated_by
  )
  SELECT
    v_school_id,
    v_session.id,
    st.id,
    'hadir'::public.class_attendance_status,
    NOT EXISTS (
      SELECT 1 FROM public.student_gate_attendances sga
      WHERE sga.school_id = v_school_id
        AND sga.student_id = st.id
        AND sga.attendance_date = v_local_date
        AND sga.check_in_at IS NOT NULL
    ),
    v_uid
  FROM public.students st
  WHERE st.school_id = v_school_id
    AND st.classroom_id = v_classroom.id
    AND st.is_active = true
  ON CONFLICT (class_session_id, student_id) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'session_id', v_session.id,
    'classroom_id', v_classroom.id,
    'classroom_name', v_classroom.name,
    'subject_name', v_schedule.subject_name,
    'start_time', to_char(v_schedule.start_time, 'HH24:MI'),
    'end_time', to_char(v_schedule.end_time, 'HH24:MI'),
    'distance_meters', round(COALESCE(v_distance, 0)::numeric, 1),
    'is_submitted', v_session.is_submitted,
    'message', 'Berhasil masuk kelas ' || v_classroom.name || ' (' || v_schedule.subject_name || ').'
  );
END;
$$;

-- 10. AKTIFKAN ROW LEVEL SECURITY (RLS) DI SEMUA TABEL
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_gate_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_gate_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_student_attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- KEBIJAKAN RLS: SCHOOLS
DROP POLICY IF EXISTS "schools_select" ON public.schools;
CREATE POLICY "schools_select" ON public.schools
  FOR SELECT TO authenticated
  USING (public.is_developer() OR id = public.get_my_school_id());

DROP POLICY IF EXISTS "schools_dev_all" ON public.schools;
CREATE POLICY "schools_dev_all" ON public.schools
  FOR ALL TO authenticated
  USING (public.is_developer())
  WITH CHECK (public.is_developer());

DROP POLICY IF EXISTS "schools_head_update_own" ON public.schools;
CREATE POLICY "schools_head_update_own" ON public.schools
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'kepala_sekolah' AND id = public.get_my_school_id())
  WITH CHECK (public.get_my_role() = 'kepala_sekolah' AND id = public.get_my_school_id());

-- KEBIJAKAN RLS: PROFILES
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.is_developer()
    OR id = auth.uid()
    OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id())
  );

DROP POLICY IF EXISTS "profiles_dev_all" ON public.profiles;
CREATE POLICY "profiles_dev_all" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_developer())
  WITH CHECK (public.is_developer());

DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = public.get_my_role()
    AND school_id IS NOT DISTINCT FROM public.get_my_school_id()
  );

-- KEBIJAKAN RLS: ACADEMIC_YEARS, HOLIDAYS, SUBJECTS, CLASSROOMS, TEACHERS, STUDENTS, SCHEDULES
DROP POLICY IF EXISTS "tenant_read_academic_years" ON public.academic_years;
CREATE POLICY "tenant_read_academic_years" ON public.academic_years
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_academic_years" ON public.academic_years;
CREATE POLICY "tenant_write_academic_years" ON public.academic_years
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_holidays" ON public.holidays;
CREATE POLICY "tenant_read_holidays" ON public.holidays
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_holidays" ON public.holidays;
CREATE POLICY "tenant_write_holidays" ON public.holidays
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_teachers" ON public.teachers;
CREATE POLICY "tenant_read_teachers" ON public.teachers
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_teachers" ON public.teachers;
CREATE POLICY "tenant_write_teachers" ON public.teachers
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_classrooms" ON public.classrooms;
CREATE POLICY "tenant_read_classrooms" ON public.classrooms
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_classrooms" ON public.classrooms;
CREATE POLICY "tenant_write_classrooms" ON public.classrooms
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_students" ON public.students;
CREATE POLICY "tenant_read_students" ON public.students
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_students" ON public.students;
CREATE POLICY "tenant_write_students" ON public.students
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_subjects" ON public.subjects;
CREATE POLICY "tenant_read_subjects" ON public.subjects
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_subjects" ON public.subjects;
CREATE POLICY "tenant_write_subjects" ON public.subjects
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_schedules" ON public.schedules;
CREATE POLICY "tenant_read_schedules" ON public.schedules
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_schedules" ON public.schedules;
CREATE POLICY "tenant_write_schedules" ON public.schedules
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

-- KEBIJAKAN RLS: ABSENSI GERBANG & KELAS
DROP POLICY IF EXISTS "tenant_read_teacher_gate" ON public.teacher_gate_attendances;
CREATE POLICY "tenant_read_teacher_gate" ON public.teacher_gate_attendances
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_teacher_gate" ON public.teacher_gate_attendances;
CREATE POLICY "tenant_write_teacher_gate" ON public.teacher_gate_attendances
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'petugas_scan') AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'petugas_scan') AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_student_gate" ON public.student_gate_attendances;
CREATE POLICY "tenant_read_student_gate" ON public.student_gate_attendances
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_student_gate" ON public.student_gate_attendances;
CREATE POLICY "tenant_write_student_gate" ON public.student_gate_attendances
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'petugas_scan') AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'petugas_scan') AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_class_sessions" ON public.class_sessions;
CREATE POLICY "tenant_read_class_sessions" ON public.class_sessions
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_class_sessions" ON public.class_sessions;
CREATE POLICY "tenant_write_class_sessions" ON public.class_sessions
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'guru') AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'guru') AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "tenant_read_class_student_att" ON public.class_student_attendances;
CREATE POLICY "tenant_read_class_student_att" ON public.class_student_attendances
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id());
DROP POLICY IF EXISTS "tenant_write_class_student_att" ON public.class_student_attendances;
CREATE POLICY "tenant_write_class_student_att" ON public.class_student_attendances
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'guru') AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'guru') AND school_id = public.get_my_school_id()));

-- KEBIJAKAN RLS: AUDIT LOGS, WHATSAPP, ACTIVITY LOGS
DROP POLICY IF EXISTS "tenant_read_audit_logs" ON public.attendance_audit_logs;
CREATE POLICY "tenant_read_audit_logs" ON public.attendance_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));
DROP POLICY IF EXISTS "tenant_insert_audit_logs" ON public.attendance_audit_logs;
CREATE POLICY "tenant_insert_audit_logs" ON public.attendance_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_developer() OR (public.get_my_role() IN ('kepala_sekolah', 'guru') AND school_id = public.get_my_school_id() AND changed_by = auth.uid()));

DROP POLICY IF EXISTS "wa_settings_read" ON public.whatsapp_settings;
CREATE POLICY "wa_settings_read" ON public.whatsapp_settings
  FOR SELECT TO authenticated
  USING (public.is_developer() OR school_id = public.get_my_school_id() OR school_id IS NULL);
DROP POLICY IF EXISTS "wa_settings_dev_write" ON public.whatsapp_settings;
CREATE POLICY "wa_settings_dev_write" ON public.whatsapp_settings
  FOR ALL TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()))
  WITH CHECK (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));

DROP POLICY IF EXISTS "wa_queue_read" ON public.whatsapp_queue;
CREATE POLICY "wa_queue_read" ON public.whatsapp_queue
  FOR SELECT TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));
DROP POLICY IF EXISTS "wa_queue_dev_write" ON public.whatsapp_queue;
CREATE POLICY "wa_queue_dev_write" ON public.whatsapp_queue
  FOR ALL TO authenticated
  USING (public.is_developer())
  WITH CHECK (public.is_developer());

DROP POLICY IF EXISTS "activity_logs_read" ON public.activity_logs;
CREATE POLICY "activity_logs_read" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_developer() OR (public.get_my_role() = 'kepala_sekolah' AND school_id = public.get_my_school_id()));
DROP POLICY IF EXISTS "activity_logs_insert" ON public.activity_logs;
CREATE POLICY "activity_logs_insert" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_developer() OR school_id = public.get_my_school_id() OR actor_id = auth.uid());

-- 11. PUBLIKASI SUPABASE REALTIME
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.class_sessions;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.student_gate_attendances;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.teacher_gate_attendances;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_queue;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 12. SEED KONFIGURASI WHATSAPP DEFAULT (TANPA TOKEN RAHASIA)
INSERT INTO public.whatsapp_settings (school_id, provider, is_enabled)
SELECT NULL, 'fonnte'::public.wa_provider, true
WHERE NOT EXISTS (SELECT 1 FROM public.whatsapp_settings WHERE school_id IS NULL);

-- 13. SEED AKUN DEVELOPER BAWAAN
-- Login di UI: Admin@admin (dipetakan ke admin@admin.local) | Password: Admin123
-- Wajib ganti password pada login pertama (must_change_password = true)
DO $$
DECLARE
  v_dev_id uuid;
  v_email text := 'admin@admin.local';
  v_instance_id uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  SELECT id INTO v_dev_id FROM auth.users WHERE email = v_email LIMIT 1;

  IF v_dev_id IS NULL THEN
    v_dev_id := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      invited_at,
      confirmation_token,
      confirmation_sent_at,
      recovery_token,
      recovery_sent_at,
      email_change_token_new,
      email_change,
      email_change_sent_at,
      last_sign_in_at,
      raw_app_meta_data,
      raw_user_meta_data,
      is_super_admin,
      created_at,
      updated_at,
      phone,
      phone_confirmed_at,
      phone_change,
      phone_change_token,
      phone_change_sent_at,
      email_change_token_current,
      email_change_confirm_status,
      reauthentication_token,
      reauthentication_sent_at,
      is_sso_user,
      deleted_at
    ) VALUES (
      v_instance_id,
      v_dev_id,
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt('Admin123', extensions.gen_salt('bf')),
      now(),
      NULL,
      '',
      NULL,
      '',
      NULL,
      '',
      '',
      NULL,
      NULL,
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Developer Utama","login_identifier":"Admin@admin","role":"developer"}'::jsonb,
      false,
      now(),
      now(),
      NULL,
      NULL,
      '',
      '',
      NULL,
      '',
      0,
      '',
      NULL,
      false,
      NULL
    );

    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      v_dev_id,
      v_dev_id::text,
      jsonb_build_object(
        'sub', v_dev_id::text,
        'email', v_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    );
  END IF;

  INSERT INTO public.profiles (
    id, school_id, full_name, login_identifier, role, must_change_password, is_active
  ) VALUES (
    v_dev_id, NULL, 'Developer Utama', 'Admin@admin', 'developer', true, true
  )
  ON CONFLICT (id) DO UPDATE SET
    role = 'developer',
    login_identifier = 'Admin@admin',
    is_active = true;
END $$;
