import React, { useCallback, useEffect, useState } from 'react';
import { Download, QrCode, RefreshCw } from 'lucide-react';
import QRCode from 'qrcode';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  TIMEZONE_LABELS,
  type Teacher,
  type TeacherGateAttendance,
} from '../../types/database';
import { QrCodeDisplay } from '../qr/QrCodeDisplay';

export const GuruGateCardPanel: React.FC = () => {
  const { profile, school } = useAuth();
  const tz = school?.timezone || 'Asia/Jakarta';
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [history, setHistory] = useState<TeacherGateAttendance[]>([]);
  const [loading, setLoading] = useState(true);

  const loadGuruData = useCallback(async () => {
    if (!supabase || !profile?.id) return;
    setLoading(true);
    const { data: tch } = await supabase
      .from('teachers')
      .select('*')
      .eq('profile_id', profile.id)
      .maybeSingle();

    const typedTeacher = tch as Teacher | null;
    setTeacher(typedTeacher);

    if (typedTeacher) {
      const { data: att } = await supabase
        .from('teacher_gate_attendances')
        .select('*')
        .eq('teacher_id', typedTeacher.id)
        .order('attendance_date', { ascending: false })
        .limit(30);
      setHistory((att || []) as TeacherGateAttendance[]);
    }
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadGuruData();
  }, [loadGuruData]);

  const handleDownloadCard = async () => {
    if (!teacher) return;
    const url = await QRCode.toDataURL(teacher.qr_token, { width: 600, margin: 2 });
    const a = document.createElement('a');
    a.href = url;
    a.download = `kartu-qr-${teacher.full_name.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  };

  const formatTime = (iso: string | null) => {
    if (!iso) return '—';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kartu QR &amp; Riwayat Gerbang Saya
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tunjukkan kartu QR ini ke Petugas Scan di gerbang saat datang dan pulang.
          </p>
        </div>
        <button
          type="button"
          onClick={loadGuruData}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      {!loading && !teacher ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          Akun Anda belum ditautkan ke data guru di sekolah ini. Hubungi Kepala Sekolah untuk
          menautkan profil guru agar kartu QR muncul.
        </div>
      ) : (
        teacher && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Kartu QR Guru */}
            <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-6 flex flex-col items-center text-center">
              <div className="flex items-center gap-2 text-sky-700 font-bold text-xs">
                <QrCode className="h-4 w-4" />
                <span>{school?.name}</span>
              </div>
              <h2 className="mt-2 text-lg font-bold text-slate-900">{teacher.full_name}</h2>
              <p className="text-xs text-slate-500">
                {teacher.nip ? `NIP ${teacher.nip}` : 'Tenaga Pendidik'}
              </p>

              <div className="my-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <QrCodeDisplay value={teacher.qr_token} size={200} alt="Kartu QR Guru" />
              </div>

              <p className="text-[11px] font-mono text-slate-500 mb-4">
                Token acak: {teacher.qr_token.slice(0, 14)}…
              </p>

              <button
                type="button"
                onClick={handleDownloadCard}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 min-h-[44px]"
              >
                <Download className="h-4 w-4" />
                <span>Unduh Gambar QR</span>
              </button>
            </section>

            {/* Riwayat Absen Gerbang Guru */}
            <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  Riwayat Kehadiran Gerbang ({TIMEZONE_LABELS[tz]})
                </h2>
              </div>
              {history.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada catatan scan gerbang untuk akun Anda.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-6 py-3">Tanggal</th>
                        <th className="px-4 py-3">Jam Datang</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-6 py-3">Jam Pulang</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {history.map((h) => (
                        <tr key={h.id}>
                          <td className="px-6 py-3 font-mono-tabular text-xs font-semibold text-slate-900">
                            {h.attendance_date}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700">
                            {formatTime(h.check_in_at)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            <span
                              className={
                                h.check_in_status === 'terlambat'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }
                            >
                              {h.check_in_status === 'terlambat' ? 'Terlambat' : 'Tepat Waktu'}
                            </span>
                          </td>
                          <td className="px-6 py-3 font-mono-tabular text-xs text-slate-700">
                            {formatTime(h.check_out_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
};
