import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface CreateUserBody {
  action: 'create_user';
  email: string;
  password: string;
  full_name: string;
  role: 'kepala_sekolah' | 'guru' | 'petugas_scan';
  school_id: string;
  phone?: string;
  teacher_id?: string;
}

interface ResetPasswordBody {
  action: 'reset_password';
  target_user_id: string;
  new_password: string;
}

interface ToggleUserStatusBody {
  action: 'toggle_user_status';
  target_user_id: string;
  is_active: boolean;
}

type RequestBody = CreateUserBody | ResetPasswordBody | ToggleUserStatusBody;

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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
      return jsonResponse({ ok: false, error: 'Konfigurasi secret Edge Function belum lengkap.' }, 500);
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ ok: false, error: 'Token otorisasi diperlukan.' }, 401);
    }

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ ok: false, error: 'Sesi pemanggil tidak valid.' }, 401);
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile, error: profileErr } = await serviceClient
      .from('profiles')
      .select('id, role, school_id, is_active, full_name')
      .eq('id', userData.user.id)
      .single();

    if (profileErr || !callerProfile || !callerProfile.is_active) {
      return jsonResponse({ ok: false, error: 'Profil pemanggil tidak aktif atau tidak ditemukan.' }, 403);
    }

    const body = (await req.json()) as RequestBody;

    if (body.action === 'create_user') {
      const email = body.email?.trim().toLowerCase();
      const password = body.password;
      const fullName = body.full_name?.trim();
      const targetRole = body.role;
      const targetSchoolId = body.school_id;

      if (!email || !email.includes('@') || !password || password.length < 8 || !fullName || !targetSchoolId) {
        return jsonResponse({
          ok: false,
          error: 'Email valid, kata sandi minimal 8 karakter, nama lengkap, dan sekolah wajib diisi.',
        }, 400);
      }

      if (!['kepala_sekolah', 'guru', 'petugas_scan'].includes(targetRole)) {
        return jsonResponse({ ok: false, error: 'Peran target tidak valid.' }, 400);
      }

      // ATURAN OTORISASI KETAT:
      // Akun Kepala Sekolah HANYA boleh dibuat oleh Developer.
      if (targetRole === 'kepala_sekolah' && callerProfile.role !== 'developer') {
        return jsonResponse({
          ok: false,
          error: 'Hanya Developer yang berhak mendaftarkan akun Kepala Sekolah.',
        }, 403);
      }

      // Kepala Sekolah hanya boleh membuat akun Guru & Petugas Scan untuk sekolahnya sendiri.
      if (callerProfile.role === 'kepala_sekolah') {
        if (callerProfile.school_id !== targetSchoolId) {
          return jsonResponse({
            ok: false,
            error: 'Anda tidak berhak membuat akun untuk sekolah lain.',
          }, 403);
        }
      } else if (callerProfile.role !== 'developer') {
        return jsonResponse({ ok: false, error: 'Peran Anda tidak memiliki izin membuat akun.' }, 403);
      }

      const { data: createdAuth, error: createAuthErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role: targetRole,
          school_id: targetSchoolId,
        },
      });

      if (createAuthErr || !createdAuth.user) {
        return jsonResponse({
          ok: false,
          error: createAuthErr?.message || 'Gagal membuat akun autentikasi.',
        }, 400);
      }

      const newUserId = createdAuth.user.id;

      const { error: insertProfileErr } = await serviceClient.from('profiles').insert({
        id: newUserId,
        school_id: targetSchoolId,
        full_name: fullName,
        login_identifier: email,
        role: targetRole,
        must_change_password: true,
        is_active: true,
        phone: body.phone?.trim() || null,
      });

      if (insertProfileErr) {
        await serviceClient.auth.admin.deleteUser(newUserId);
        return jsonResponse({
          ok: false,
          error: 'Gagal menyimpan profil pengguna: ' + insertProfileErr.message,
        }, 400);
      }

      // Jika membuat akun guru & menyertakan teacher_id, tautkan ke tabel teachers
      if (targetRole === 'guru' && body.teacher_id) {
        await serviceClient
          .from('teachers')
          .update({ profile_id: newUserId })
          .eq('id', body.teacher_id)
          .eq('school_id', targetSchoolId);
      }

      await serviceClient.from('activity_logs').insert({
        school_id: targetSchoolId,
        actor_id: callerProfile.id,
        action: 'CREATE_USER_ACCOUNT',
        details: { target_user_id: newUserId, role: targetRole, email },
      });

      return jsonResponse({ ok: true, user_id: newUserId, email });
    }

    if (body.action === 'reset_password') {
      if (!body.target_user_id || !body.new_password || body.new_password.length < 8) {
        return jsonResponse({
          ok: false,
          error: 'ID pengguna dan kata sandi baru minimal 8 karakter wajib diisi.',
        }, 400);
      }

      const { data: targetProfile, error: targetErr } = await serviceClient
        .from('profiles')
        .select('id, role, school_id, login_identifier')
        .eq('id', body.target_user_id)
        .single();

      if (targetErr || !targetProfile) {
        return jsonResponse({ ok: false, error: 'Akun target tidak ditemukan.' }, 404);
      }

      if (targetProfile.role === 'developer' && callerProfile.id !== targetProfile.id) {
        return jsonResponse({ ok: false, error: 'Akun Developer lain tidak dapat direset.' }, 403);
      }

      if (callerProfile.role === 'kepala_sekolah') {
        if (
          targetProfile.school_id !== callerProfile.school_id ||
          !['guru', 'petugas_scan'].includes(targetProfile.role)
        ) {
          return jsonResponse({
            ok: false,
            error: 'Kepala Sekolah hanya dapat mereset akun Guru dan Petugas Scan di sekolahnya.',
          }, 403);
        }
      } else if (callerProfile.role !== 'developer') {
        return jsonResponse({ ok: false, error: 'Tidak memiliki izin mereset kata sandi.' }, 403);
      }

      const { error: resetErr } = await serviceClient.auth.admin.updateUserById(targetProfile.id, {
        password: body.new_password,
      });

      if (resetErr) {
        return jsonResponse({ ok: false, error: resetErr.message }, 400);
      }

      await serviceClient
        .from('profiles')
        .update({ must_change_password: true })
        .eq('id', targetProfile.id);

      await serviceClient.from('activity_logs').insert({
        school_id: targetProfile.school_id,
        actor_id: callerProfile.id,
        action: 'RESET_USER_PASSWORD',
        details: { target_user_id: targetProfile.id, target_role: targetProfile.role },
      });

      return jsonResponse({ ok: true });
    }

    if (body.action === 'toggle_user_status') {
      const { data: targetProfile } = await serviceClient
        .from('profiles')
        .select('id, role, school_id')
        .eq('id', body.target_user_id)
        .single();

      if (!targetProfile) {
        return jsonResponse({ ok: false, error: 'Akun target tidak ditemukan.' }, 404);
      }

      if (targetProfile.role === 'developer') {
        return jsonResponse({ ok: false, error: 'Status akun Developer tidak dapat diubah.' }, 403);
      }

      if (callerProfile.role === 'kepala_sekolah') {
        if (
          targetProfile.school_id !== callerProfile.school_id ||
          !['guru', 'petugas_scan'].includes(targetProfile.role)
        ) {
          return jsonResponse({ ok: false, error: 'Akses ditolak untuk akun ini.' }, 403);
        }
      } else if (callerProfile.role !== 'developer') {
        return jsonResponse({ ok: false, error: 'Tidak memiliki izin.' }, 403);
      }

      const { error: updErr } = await serviceClient
        .from('profiles')
        .update({ is_active: Boolean(body.is_active) })
        .eq('id', targetProfile.id);

      if (updErr) {
        return jsonResponse({ ok: false, error: updErr.message }, 400);
      }

      await serviceClient.from('activity_logs').insert({
        school_id: targetProfile.school_id,
        actor_id: callerProfile.id,
        action: body.is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
        details: { target_user_id: targetProfile.id },
      });

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Aksi tidak dikenali.' }, 400);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Terjadi kesalahan server.' },
      500
    );
  }
});
