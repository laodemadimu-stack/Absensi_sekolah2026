import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface QueueItem {
  id: string;
  school_id: string;
  student_id: string;
  event_type: 'datang' | 'terlambat' | 'pulang';
  recipient_phone: string;
  message_body: string;
  provider: 'fonnte' | 'whatsapp_cloud';
  attempt_count: number;
  max_attempts: number;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sendViaFonnte(phone: string, message: string): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const token = Deno.env.get('FONNTE_TOKEN');
  if (!token) {
    return { ok: false, error: 'Secret FONNTE_TOKEN belum dikonfigurasi di Edge Function.' };
  }

  const form = new URLSearchParams();
  form.append('target', phone);
  form.append('message', message);
  form.append('countryCode', '62');

  const res = await fetch('https://api.fonnte.com/send', {
    method: 'POST',
    headers: {
      Authorization: token,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    status?: boolean;
    id?: string[];
    reason?: string;
    detail?: string;
  };

  if (!res.ok || data.status === false) {
    return { ok: false, error: data.reason || data.detail || `Fonnte HTTP ${res.status}` };
  }

  return { ok: true, messageId: Array.isArray(data.id) ? data.id[0] : undefined };
}

async function sendViaWhatsappCloud(
  phone: string,
  messageBody: string,
  studentName: string,
  statusText: string,
  schoolName: string
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const accessToken = Deno.env.get('WA_CLOUD_ACCESS_TOKEN');
  const phoneNumberId = Deno.env.get('WA_CLOUD_PHONE_NUMBER_ID');
  const templateName = Deno.env.get('WA_CLOUD_TEMPLATE_NAME') || 'notifikasi_absensi_siswa';
  const templateLang = Deno.env.get('WA_CLOUD_TEMPLATE_LANG') || 'id';

  if (!accessToken || !phoneNumberId) {
    return {
      ok: false,
      error: 'Secret WA_CLOUD_ACCESS_TOKEN atau WA_CLOUD_PHONE_NUMBER_ID belum dikonfigurasi.',
    };
  }

  const endpoint = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: templateName,
      language: { code: templateLang },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: studentName },
            { type: 'text', text: statusText },
            { type: 'text', text: schoolName },
            { type: 'text', text: messageBody },
          ],
        },
      ],
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      ok: false,
      error: data.error?.message || `WhatsApp Cloud API HTTP ${res.status}`,
    };
  }

  return { ok: true, messageId: data.messages?.[0]?.id };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Metode tidak diizinkan.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ ok: false, error: 'Konfigurasi Supabase Edge Function belum lengkap.' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ ok: false, error: 'Token otorisasi diperlukan.' }, 401);
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Izinkan pemanggilan dari cron (service role bearer) atau pengguna terautentikasi
    const token = authHeader.replace('Bearer ', '').trim();
    let callerSchoolId: string | null = null;
    let isDeveloperOrCron = token === serviceRoleKey;

    if (!isDeveloperOrCron) {
      const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: authData, error: authErr } = await callerClient.auth.getUser();
      if (authErr || !authData.user) {
        return jsonResponse({ ok: false, error: 'Sesi tidak valid.' }, 401);
      }

      const { data: callerProfile } = await serviceClient
        .from('profiles')
        .select('role, school_id, is_active')
        .eq('id', authData.user.id)
        .single();

      if (!callerProfile || !callerProfile.is_active) {
        return jsonResponse({ ok: false, error: 'Akun tidak aktif.' }, 403);
      }

      if (callerProfile.role === 'developer') {
        isDeveloperOrCron = true;
      } else if (['kepala_sekolah', 'petugas_scan'].includes(callerProfile.role)) {
        callerSchoolId = callerProfile.school_id;
      } else {
        return jsonResponse({ ok: false, error: 'Peran tidak diizinkan memproses antrean WA.' }, 403);
      }
    }

    const body = (await req.json().catch(() => ({}))) as {
      school_id?: string;
      attendance_id?: string;
      force_retry?: boolean;
    };

    const nowIso = new Date().toISOString();

    let query = serviceClient
      .from('whatsapp_queue')
      .select('id, school_id, student_id, event_type, recipient_phone, message_body, provider, attempt_count, max_attempts')
      .in('status', ['pending', 'failed'])
      .lt('attempt_count', 3)
      .order('created_at', { ascending: true })
      .limit(25);

    if (!body.force_retry) {
      query = query.lte('next_retry_at', nowIso);
    }

    if (!isDeveloperOrCron && callerSchoolId) {
      query = query.eq('school_id', callerSchoolId);
    } else if (body.school_id) {
      query = query.eq('school_id', body.school_id);
    }

    if (body.attendance_id) {
      query = query.eq('attendance_id', body.attendance_id);
    }

    const { data: queueItems, error: qErr } = await query;
    if (qErr) {
      return jsonResponse({ ok: false, error: qErr.message }, 500);
    }

    const items = (queueItems || []) as QueueItem[];
    let sentCount = 0;
    let failedCount = 0;

    for (const item of items) {
      let result: { ok: boolean; messageId?: string; error?: string };

      if (item.provider === 'whatsapp_cloud') {
        const [{ data: studentRow }, { data: schoolRow }] = await Promise.all([
          serviceClient.from('students').select('full_name').eq('id', item.student_id).maybeSingle(),
          serviceClient.from('schools').select('name').eq('id', item.school_id).maybeSingle(),
        ]);

        result = await sendViaWhatsappCloud(
          item.recipient_phone,
          item.message_body,
          studentRow?.full_name || 'Siswa',
          item.event_type,
          schoolRow?.name || 'Sekolah'
        );
      } else {
        result = await sendViaFonnte(item.recipient_phone, item.message_body);
      }

      const nextAttempts = item.attempt_count + 1;

      if (result.ok) {
        sentCount++;
        await serviceClient
          .from('whatsapp_queue')
          .update({
            status: 'sent',
            attempt_count: nextAttempts,
            provider_message_id: result.messageId || null,
            last_error: null,
            sent_at: new Date().toISOString(),
          })
          .eq('id', item.id);
      } else {
        failedCount++;
        const backoffMinutes = nextAttempts * 2;
        const nextRetry = new Date(Date.now() + backoffMinutes * 60_000).toISOString();
        await serviceClient
          .from('whatsapp_queue')
          .update({
            status: 'failed',
            attempt_count: nextAttempts,
            last_error: result.error || 'Gagal mengirim pesan WhatsApp.',
            next_retry_at: nextRetry,
          })
          .eq('id', item.id);
      }
    }

    return jsonResponse({
      ok: true,
      processed: items.length,
      sent: sentCount,
      failed: failedCount,
    });
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Kesalahan pemrosesan WhatsApp.' },
      500
    );
  }
});
