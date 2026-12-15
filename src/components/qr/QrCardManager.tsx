import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  exportClassroomPostersToPdf,
  exportPersonCardsToPdf,
  type PrintablePersonCard,
} from '../../lib/qrPdfExport';
import type { Classroom, Student, Teacher } from '../../types/database';
import { QrCodeDisplay } from './QrCodeDisplay';

function generateRandomHexToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const QrCardManager: React.FC = () => {
  const { profile, school } = useAuth();
  const schoolId = profile?.school_id || '';
  const [category, setCategory] = useState<'students' | 'teachers' | 'classrooms'>('students');
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !schoolId) return;
    setLoading(true);
    const [sRes, tRes, cRes] = await Promise.all([
      supabase.from('students').select('*').eq('school_id', schoolId).eq('is_active', true).order('full_name'),
      supabase.from('teachers').select('*').eq('school_id', schoolId).eq('is_active', true).order('full_name'),
      supabase.from('classrooms').select('*').eq('school_id', schoolId).eq('is_active', true).order('name'),
    ]);
    setStudents((sRes.data || []) as Student[]);
    setTeachers((tRes.data || []) as Teacher[]);
    setClassrooms((cRes.data || []) as Classroom[]);
    setLoading(false);
  }, [schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredStudents = students.filter((st) => {
    const matchSearch =
      !search.trim() ||
      st.full_name.toLowerCase().includes(search.toLowerCase()) ||
      st.nis.includes(search);
    const matchClass = classFilter === 'all' || st.classroom_id === classFilter;
    return matchSearch && matchClass;
  });

  const filteredTeachers = teachers.filter(
    (t) =>
      !search.trim() ||
      t.full_name.toLowerCase().includes(search.toLowerCase()) ||
      (t.nip || '').includes(search)
  );

  const filteredClassrooms = classrooms.filter(
    (c) => !search.trim() || c.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleRegenerateToken = async (
    table: 'students' | 'teachers' | 'classrooms',
    id: string,
    label: string
  ) => {
    if (!supabase) return;
    const nextToken = generateRandomHexToken();
    const { error } = await supabase.from(table).update({ qr_token: nextToken }).eq('id', id);
    if (error) {
      setFeedback('Gagal memperbarui token QR: ' + error.message);
      return;
    }
    setFeedback(`Token QR untuk ${label} telah diperbarui. Kartu lama otomatis tidak berlaku.`);
    await loadData();
  };

  const handleDownloadSingleQr = async (token: string, name: string) => {
    const url = await QRCode.toDataURL(token, { width: 512, margin: 2 });
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${name.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  };

  const handleMassPdfExport = async () => {
    if (!school) return;
    setExporting(true);
    setFeedback(null);
    try {
      if (category === 'students') {
        const cards: PrintablePersonCard[] = filteredStudents.map((st) => ({
          id: st.id,
          fullName: st.full_name,
          primaryCode: `NIS: ${st.nis}`,
          subtitle: classrooms.find((c) => c.id === st.classroom_id)?.name || 'Siswa',
          qrToken: st.qr_token,
        }));
        if (cards.length === 0) {
          setFeedback('Tidak ada siswa yang dipilih untuk dicetak.');
          return;
        }
        await exportPersonCardsToPdf({
          schoolName: school.name,
          title: 'KARTU ABSENSI QR SISWA',
          fileName: `kartu-qr-siswa-${school.name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
          cards,
        });
      } else if (category === 'teachers') {
        const cards: PrintablePersonCard[] = filteredTeachers.map((t) => ({
          id: t.id,
          fullName: t.full_name,
          primaryCode: t.nip ? `NIP: ${t.nip}` : 'Tenaga Pendidik',
          subtitle: 'Guru',
          qrToken: t.qr_token,
        }));
        if (cards.length === 0) {
          setFeedback('Tidak ada guru untuk dicetak.');
          return;
        }
        await exportPersonCardsToPdf({
          schoolName: school.name,
          title: 'KARTU ABSENSI QR GURU',
          fileName: `kartu-qr-guru-${school.name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
          cards,
        });
      } else {
        if (filteredClassrooms.length === 0) {
          setFeedback('Tidak ada ruangan kelas untuk dicetak.');
          return;
        }
        await exportClassroomPostersToPdf({
          schoolName: school.name,
          posters: filteredClassrooms.map((c) => ({
            id: c.id,
            classroomName: c.name,
            gradeLevel: c.grade_level,
            homeroomName: teachers.find((t) => t.id === c.homeroom_teacher_id)?.full_name || null,
            qrToken: c.qr_token,
          })),
          fileName: `poster-qr-kelas-${school.name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
        });
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kartu QR &amp; Cetak Massal PDF
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kode QR berisi token acak terenkripsi tanpa data pribadi. Cetak massal ke PDF siap potong.
          </p>
        </div>

        <button
          type="button"
          onClick={handleMassPdfExport}
          disabled={exporting || loading}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[44px]"
        >
          <Printer className="h-4 w-4" />
          <span>
            {exporting
              ? 'Menyusun PDF...'
              : category === 'classrooms'
                ? 'Cetak Poster QR Kelas (PDF)'
                : 'Cetak Massal Kartu QR (PDF)'}
          </span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-900">
          {feedback}
        </div>
      )}

      {/* Segmented Control & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            { id: 'students', label: `Siswa (${students.length})` },
            { id: 'teachers', label: `Guru (${teachers.length})` },
            { id: 'classrooms', label: `Ruang Kelas (${classrooms.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id as 'students' | 'teachers' | 'classrooms')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                category === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau nomor induk..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs min-h-[40px]"
            />
          </div>
          {category === 'students' && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold min-h-[40px]"
            >
              <option value="all">Semua Kelas</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Grid Kartu QR */}
      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Memuat kartu QR...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {category === 'students' &&
            filteredStudents.map((st) => {
              const clsName =
                classrooms.find((c) => c.id === st.classroom_id)?.name || 'Tanpa Kelas';
              return (
                <div
                  key={st.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{st.full_name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {clsName} · NIS {st.nis}
                      </p>
                    </div>
                    {st.photo_url ? (
                      <img
                        src={st.photo_url}
                        alt={st.full_name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700 font-bold text-sm">
                        {st.full_name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-center py-2 bg-slate-50 rounded-lg border border-slate-100">
                    <QrCodeDisplay value={st.qr_token} size={136} alt={`QR ${st.full_name}`} />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleQr(st.qr_token, st.full_name)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegenerateToken('students', st.id, st.full_name)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      title="Buat ulang token QR baru"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Reset QR</span>
                    </button>
                  </div>
                </div>
              );
            })}

          {category === 'teachers' &&
            filteredTeachers.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{t.full_name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t.nip ? `NIP ${t.nip}` : 'Guru'}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 font-bold text-sm">
                    {t.full_name.charAt(0).toUpperCase()}
                  </div>
                </div>

                <div className="flex justify-center py-2 bg-slate-50 rounded-lg border border-slate-100">
                  <QrCodeDisplay value={t.qr_token} size={136} alt={`QR ${t.full_name}`} />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleQr(t.qr_token, t.full_name)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegenerateToken('teachers', t.id, t.full_name)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reset QR</span>
                  </button>
                </div>
              </div>
            ))}

          {category === 'classrooms' &&
            filteredClassrooms.map((c) => {
              const wali = teachers.find((t) => t.id === c.homeroom_teacher_id)?.full_name;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {c.grade_level ? `Tingkat ${c.grade_level}` : 'Ruang Kelas'}
                      {wali ? ` · Wali: ${wali}` : ''}
                    </p>
                  </div>

                  <div className="flex justify-center py-2 bg-slate-50 rounded-lg border border-slate-100">
                    <QrCodeDisplay value={c.qr_token} size={136} alt={`QR Kelas ${c.name}`} />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleQr(c.qr_token, `kelas-${c.name}`)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegenerateToken('classrooms', c.id, c.name)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Reset QR</span>
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
