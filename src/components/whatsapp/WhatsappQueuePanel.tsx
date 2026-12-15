import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, MessageSquare, RefreshCw, Send, XCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { invokeSendWhatsappQueue } from '../../lib/edgeFunctions';
import { supabase } from '../../lib/supabase';
import type { WhatsappQueueItem } from '../../types/database';

interface QueueRowWithStudent extends WhatsappQueueItem {
  student_name?: string;
}

export const WhatsappQueuePanel: React.FC = () => {
  const { profile } = useAuth();
  const isDev = profile?.role === 'developer';
  const schoolId = profile?.school_id;

  const [items, setItems] = useState<QueueRowWithStudent[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'sent' | 'failed'>('all');
  const [loading, setLoading] = useState(true);
  const [dispatching, setDispatching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (!supabase || !profile) return;
    setLoading(true);
    let query = supabase
      .from('whatsapp_queue')
      .select('*, students(full_name)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (!isDev && schoolId) {
      query = query.eq('school_id', schoolId);
    }

    const { data, error } = await query;
    if (error) {
      setFeedback('Gagal memuat antrean WhatsApp: ' + error.message);
    } else {
      const mapped: QueueRowWithStudent[] = (data || []).map((r: Record<string, unknown>) => ({
        ...(r as unknown as WhatsappQueueItem),
        student_name: (r.students as { full_name?: string } | null)?.full_name || 'Siswa',
      }));
      setItems(mapped);
    }
    setLoading(false);
  }, [isDev, profile, schoolId]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleDispatchNow = async () => {
    setDispatching(true);
    setFeedback(null);
    const res = await invokeSendWhatsappQueue({
      school_id: !isDev && schoolId ? schoolId : undefined,
      force_retry: true,
    });
    setDispatching(false);

    if (!res.ok) {
      setFeedback('Gagal memproses antrean: ' + (res.error || 'Periksa deploy Edge Function.'));
      return;
    }

    setFeedback(
      `Antrean diproses: ${res.processed ?? 0} pesan (${res.sent ?? 0} terkirim, ${
        res.failed ?? 0
      } gagal).`
    );
    await loadQueue();
  };

  const filtered = items.filter((i) => statusFilter === 'all' || i.status === statusFilter);
  const counts = {
    sent: items.filter((i) => i.status === 'sent').length,
    pending: items.filter((i) => i.status === 'pending').length,
    failed: items.filter((i) => i.status === 'failed').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Antrean &amp; Riwayat Notifikasi WhatsApp Orang Tua
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Pengiriman otomatis untuk siswa datang, terlambat, atau pulang (maksimal 3 kali kirim
            ulang otomatis, anti pesan ganda).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadQueue}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 min-h-[40px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={handleDispatchNow}
            disabled={dispatching}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-300 min-h-[40px]"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{dispatching ? 'Mengirim...' : 'Proses & Kirim Ulang Antrean'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-900">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-bold text-emerald-800">Terkirim</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950">
            {counts.sent}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold text-amber-800">Menunggu</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-950">
            {counts.pending}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <p className="text-xs font-bold text-rose-800">Gagal</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-rose-950">
            {counts.failed}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
        {[
          { id: 'all', label: `Semua (${items.length})` },
          { id: 'sent', label: `Terkirim (${counts.sent})` },
          { id: 'pending', label: `Menunggu (${counts.pending})` },
          { id: 'failed', label: `Gagal (${counts.failed})` },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id as 'all' | 'pending' | 'sent' | 'failed')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              statusFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <MessageSquare className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            Belum ada antrean notifikasi WhatsApp untuk filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">Siswa &amp; No. WA</th>
                  <th className="px-4 py-3">Peristiwa</th>
                  <th className="px-4 py-3">Isi Pesan</th>
                  <th className="px-4 py-3">Percobaan</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{item.student_name}</p>
                      <p className="font-mono text-slate-500">{item.recipient_phone}</p>
                    </td>
                    <td className="px-4 py-3.5 capitalize font-semibold text-slate-700">
                      {item.event_type} · <span className="font-mono">{item.event_date}</span>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs text-slate-600">{item.message_body}</td>
                    <td className="px-4 py-3.5 font-mono-tabular text-slate-700">
                      {item.attempt_count}/{item.max_attempts}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {item.status === 'sent' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Terkirim
                          </span>
                        )}
                        {item.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Clock className="h-3.5 w-3.5" /> Menunggu
                          </span>
                        )}
                        {item.status === 'failed' && (
                          <span className="inline-flex items-center gap-1 text-rose-700">
                            <XCircle className="h-3.5 w-3.5" /> Gagal
                          </span>
                        )}
                      </div>
                      {item.last_error && (
                        <p className="text-[11px] text-rose-600 mt-0.5 max-w-[200px] truncate">
                          {item.last_error}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
