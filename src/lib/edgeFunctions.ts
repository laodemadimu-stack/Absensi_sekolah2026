import { supabase } from './supabase';

export interface ManageAccountResponse {
  ok: boolean;
  error?: string;
  user_id?: string;
  email?: string;
}

export async function invokeManageAccounts(
  payload:
    | {
        action: 'create_user';
        email: string;
        password: string;
        full_name: string;
        role: 'kepala_sekolah' | 'guru' | 'petugas_scan';
        school_id: string;
        phone?: string;
        teacher_id?: string;
      }
    | {
        action: 'reset_password';
        target_user_id: string;
        new_password: string;
      }
    | {
        action: 'toggle_user_status';
        target_user_id: string;
        is_active: boolean;
      }
): Promise<ManageAccountResponse> {
  if (!supabase) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }

  const { data, error } = await supabase.functions.invoke('manage-accounts', {
    body: payload,
  });

  if (error) {
    // Cek jika Edge Function belum dideploy atau mengembalikan error JSON
    const message = error.message || 'Gagal menghubungi Edge Function manage-accounts.';
    if (message.includes('Failed to send a request') || message.includes('404')) {
      return {
        ok: false,
        error:
          'Edge Function "manage-accounts" belum terpasang di Supabase Anda. Deploy folder supabase/functions/manage-accounts terlebih dahulu.',
      };
    }
    return { ok: false, error: message };
  }

  const res = data as ManageAccountResponse | null;
  if (!res) {
    return { ok: false, error: 'Respons kosong dari Edge Function.' };
  }
  return res;
}

export interface WhatsappDispatchResponse {
  ok: boolean;
  processed?: number;
  sent?: number;
  failed?: number;
  error?: string;
}

export async function invokeSendWhatsappQueue(params?: {
  school_id?: string;
  attendance_id?: string;
  force_retry?: boolean;
}): Promise<WhatsappDispatchResponse> {
  if (!supabase) {
    return { ok: false, error: 'Supabase belum dikonfigurasi.' };
  }

  const { data, error } = await supabase.functions.invoke('send-whatsapp-queue', {
    body: params || {},
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return (data as WhatsappDispatchResponse) || { ok: false, error: 'Respons kosong.' };
}

