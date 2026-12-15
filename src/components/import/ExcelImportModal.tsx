import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { normalizeWhatsappNumber, type Classroom } from '../../types/database';

interface ExcelImportModalProps {
  open: boolean;
  type: 'students' | 'teachers';
  schoolId: string;
  classrooms: Classroom[];
  onClose: () => void;
  onImported: () => Promise<void>;
}

interface ParsedStudentRow {
  nis: string;
  nisn: string | null;
  full_name: string;
  classroom_name: string;
  classroom_id: string | null;
  parent_name: string | null;
  parent_whatsapp: string | null;
  photo_url: string | null;
}

interface ParsedTeacherRow {
  nip: string | null;
  full_name: string;
  phone: string | null;
  photo_url: string | null;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  open,
  type,
  schoolId,
  classrooms,
  onClose,
  onImported,
}) => {
  const [studentRows, setStudentRows] = useState<ParsedStudentRow[]>([]);
  const [teacherRows, setTeacherRows] = useState<ParsedTeacherRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    if (type === 'students') {
      const sample = [
        {
          NIS: '2026001',
          NISN: '0091234567',
          'Nama Lengkap': 'Budi Santoso',
          Kelas: classrooms[0]?.name || 'X IPA 1',
          'Nama Orang Tua': 'Ahmad Santoso',
          'WhatsApp Orang Tua': '081234567890',
          'URL Foto': '',
        },
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      XLSX.utils.book_append_sheet(wb, ws, 'Template Siswa');
      XLSX.writeFile(wb, 'template-impor-siswa.xlsx');
    } else {
      const sample = [
        {
          NIP: '198501012010011001',
          'Nama Lengkap': 'Siti Aminah, S.Pd.',
          'No HP': '081298765432',
          'URL Foto': '',
        },
      ];
      const ws = XLSX.utils.json_to_sheet(sample);
      XLSX.utils.book_append_sheet(wb, ws, 'Template Guru');
      XLSX.writeFile(wb, 'template-impor-guru.xlsx');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      if (rawRows.length === 0) {
        setError('File Excel kosong. Pastikan data dimulai pada baris kedua di bawah header.');
        return;
      }

      const getVal = (row: Record<string, unknown>, keys: string[]) => {
        for (const k of keys) {
          const foundKey = Object.keys(row).find(
            (rk) => rk.trim().toLowerCase() === k.toLowerCase()
          );
          if (foundKey) return String(row[foundKey] ?? '').trim();
        }
        return '';
      };

      if (type === 'students') {
        const parsed: ParsedStudentRow[] = rawRows
          .map((row) => {
            const fullName = getVal(row, ['Nama Lengkap', 'nama_lengkap', 'Nama', 'full_name']);
            const nis = getVal(row, ['NIS', 'nis']);
            const nisn = getVal(row, ['NISN', 'nisn']) || null;
            const clsName = getVal(row, ['Kelas', 'kelas', 'classroom']);
            const matchedClass = classrooms.find(
              (c) => c.name.trim().toLowerCase() === clsName.toLowerCase()
            );
            const parentName = getVal(row, ['Nama Orang Tua', 'parent_name', 'Orang Tua']) || null;
            const rawWa = getVal(row, ['WhatsApp Orang Tua', 'parent_whatsapp', 'WA', 'WhatsApp']);
            const photoUrl = getVal(row, ['URL Foto', 'photo_url']) || null;

            return {
              nis,
              nisn,
              full_name: fullName,
              classroom_name: clsName,
              classroom_id: matchedClass?.id || null,
              parent_name: parentName,
              parent_whatsapp: rawWa ? normalizeWhatsappNumber(rawWa) : null,
              photo_url: photoUrl,
            };
          })
          .filter((r) => r.nis && r.full_name);

        if (parsed.length === 0) {
          setError('Tidak ditemukan baris valid dengan kolom "NIS" dan "Nama Lengkap".');
          return;
        }
        setStudentRows(parsed);
        setTeacherRows([]);
      } else {
        const parsed: ParsedTeacherRow[] = rawRows
          .map((row) => ({
            nip: getVal(row, ['NIP', 'nip']) || null,
            full_name: getVal(row, ['Nama Lengkap', 'nama_lengkap', 'Nama', 'full_name']),
            phone: getVal(row, ['No HP', 'phone', 'HP', 'Telepon']) || null,
            photo_url: getVal(row, ['URL Foto', 'photo_url']) || null,
          }))
          .filter((r) => r.full_name);

        if (parsed.length === 0) {
          setError('Tidak ditemukan baris valid dengan kolom "Nama Lengkap".');
          return;
        }
        setTeacherRows(parsed);
        setStudentRows([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    }
  };

  const handleImport = async () => {
    if (!supabase || !schoolId) return;
    setImporting(true);
    setError(null);

    try {
      if (type === 'students' && studentRows.length > 0) {
        const payload = studentRows.map((r) => ({
          school_id: schoolId,
          nis: r.nis,
          nisn: r.nisn,
          full_name: r.full_name,
          classroom_id: r.classroom_id,
          parent_name: r.parent_name,
          parent_whatsapp: r.parent_whatsapp,
          photo_url: r.photo_url,
        }));

        const { error: upsertErr } = await supabase
          .from('students')
          .upsert(payload, { onConflict: 'school_id,nis' });
        if (upsertErr) throw upsertErr;

        setSuccessMsg(`${payload.length} data siswa berhasil diimpor/diperbarui.`);
        setStudentRows([]);
      } else if (type === 'teachers' && teacherRows.length > 0) {
        const payload = teacherRows.map((r) => ({
          school_id: schoolId,
          nip: r.nip,
          full_name: r.full_name,
          phone: r.phone,
          photo_url: r.photo_url,
        }));

        const { error: insErr } = await supabase.from('teachers').insert(payload);
        if (insErr) throw insErr;

        setSuccessMsg(`${payload.length} data guru berhasil diimpor.`);
        setTeacherRows([]);
      }

      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data impor.');
    } finally {
      setImporting(false);
    }
  };

  const count = type === 'students' ? studentRows.length : teacherRows.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-3xl flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Impor Data {type === 'students' ? 'Siswa' : 'Guru'} dari Excel
              </h2>
              <p className="text-xs text-slate-500">
                Mendukung format .xlsx, .xls, dan .csv dengan normalisasi nomor WA otomatis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs text-slate-700">
              <p className="font-bold text-slate-900">1. Unduh Template &amp; Isi Data</p>
              <p className="mt-0.5 text-slate-600">
                Gunakan kolom sesuai template agar pencocokan kelas dan WhatsApp akurat.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 min-h-[40px]"
            >
              <Download className="h-4 w-4" />
              <span>Unduh Template Excel</span>
            </button>
          </div>

          <div>
            <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-6 cursor-pointer hover:border-sky-500 hover:bg-sky-50/30 transition-colors">
              <Upload className="h-7 w-7 text-sky-600 mb-2" />
              <span className="text-xs font-bold text-slate-800">
                {fileName ? `File dipilih: ${fileName}` : '2. Pilih File Excel (.xlsx / .csv)'}
              </span>
              <span className="text-[11px] text-slate-500 mt-1">
                Klik untuk memilih berkas dari perangkat Anda
              </span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {count > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700">
                Pratinjau {count} Baris Data Siap Impor
              </div>
              <div className="max-h-56 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500">
                    {type === 'students' ? (
                      <tr>
                        <th className="px-4 py-2">NIS</th>
                        <th className="px-4 py-2">Nama</th>
                        <th className="px-4 py-2">Kelas</th>
                        <th className="px-4 py-2">WA Orang Tua</th>
                      </tr>
                    ) : (
                      <tr>
                        <th className="px-4 py-2">NIP</th>
                        <th className="px-4 py-2">Nama Guru</th>
                        <th className="px-4 py-2">No. HP</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {type === 'students'
                      ? studentRows.slice(0, 50).map((r, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2 font-mono">{r.nis}</td>
                            <td className="px-4 py-2 font-semibold">{r.full_name}</td>
                            <td className="px-4 py-2">
                              {r.classroom_id ? (
                                <span className="text-emerald-700 font-semibold">
                                  {r.classroom_name}
                                </span>
                              ) : (
                                <span className="text-amber-700">
                                  {r.classroom_name || 'Kosong'} (belum cocok)
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2 font-mono">{r.parent_whatsapp || '—'}</td>
                          </tr>
                        ))
                      : teacherRows.slice(0, 50).map((r, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2 font-mono">{r.nip || '—'}</td>
                            <td className="px-4 py-2 font-semibold">{r.full_name}</td>
                            <td className="px-4 py-2 font-mono">{r.phone || '—'}</td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={importing || count === 0}
            onClick={handleImport}
            className="rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[40px]"
          >
            {importing ? 'Mengimpor...' : `Impor ${count} Data`}
          </button>
        </div>
      </div>
    </div>
  );
};
