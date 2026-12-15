import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, mapLoginIdentifierToEmail, supabase } from '../lib/supabase';
import type { Profile, School } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  school: School | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signIn: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updatePassword: (newPassword: string, isFirstLogin?: boolean) => Promise<{ ok: boolean; error?: string }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    setAuthError(null);

    const { data: profileData, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (profileErr) {
      setAuthError('Gagal memuat profil pengguna: ' + profileErr.message);
      setProfile(null);
      setSchool(null);
      return;
    }

    if (!profileData) {
      setAuthError('Profil pengguna belum terdaftar di tabel profiles. Pastikan schema.sql telah dijalankan.');
      setProfile(null);
      setSchool(null);
      return;
    }

    const typedProfile = profileData as Profile;

    if (!typedProfile.is_active) {
      await supabase.auth.signOut();
      setSession(null);
      setUser(null);
      setProfile(null);
      setSchool(null);
      setAuthError('Akun Anda sedang dinonaktifkan. Hubungi administrator sekolah atau Developer.');
      return;
    }

    let typedSchool: School | null = null;
    if (typedProfile.school_id) {
      const { data: schoolData, error: schoolErr } = await supabase
        .from('schools')
        .select('*')
        .eq('id', typedProfile.school_id)
        .maybeSingle();

      if (schoolErr) {
        setAuthError('Gagal memuat data sekolah: ' + schoolErr.message);
      } else if (schoolData) {
        typedSchool = schoolData as School;
        if (typedProfile.role !== 'developer' && !typedSchool.is_active) {
          await supabase.auth.signOut();
          setSession(null);
          setUser(null);
          setProfile(null);
          setSchool(null);
          setAuthError('Akses sekolah Anda sedang dinonaktifkan sementara oleh Developer.');
          return;
        }
      }
    }

    setProfile(typedProfile);
    setSchool(typedSchool);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadUserProfile(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await loadUserProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setSchool(null);
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadUserProfile]);

  const signIn = async (identifier: string, password: string) => {
    if (!supabase) {
      return {
        ok: false,
        error: 'Konfigurasi Supabase (.env) belum diisi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terlebih dahulu.',
      };
    }

    setAuthError(null);
    const mappedEmail = mapLoginIdentifierToEmail(identifier);
    if (!mappedEmail || !password) {
      return { ok: false, error: 'Masukkan username/email dan kata sandi Anda.' };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: mappedEmail,
      password,
    });

    if (error) {
      if (error.message.toLowerCase().includes('invalid login credentials')) {
        return { ok: false, error: 'Username/email atau kata sandi salah.' };
      }
      return { ok: false, error: error.message };
    }

    if (data.user) {
      await loadUserProfile(data.user.id);
    }

    return { ok: true };
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setSchool(null);
    setAuthError(null);
  };

  const updatePassword = async (newPassword: string, isFirstLogin = false) => {
    if (!supabase || !user) {
      return { ok: false, error: 'Sesi pengguna tidak ditemukan.' };
    }

    const { error: authUpdateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (authUpdateErr) {
      return { ok: false, error: authUpdateErr.message };
    }

    if (isFirstLogin) {
      const { error: rpcErr } = await supabase.rpc('complete_first_password_change');
      if (rpcErr) {
        return { ok: false, error: 'Password berubah, namun gagal memperbarui status profil: ' + rpcErr.message };
      }
    }

    await loadUserProfile(user.id);
    return { ok: true };
  };

  const refreshProfile = async () => {
    if (user) {
      await loadUserProfile(user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        school,
        loading,
        authError,
        clearAuthError: () => setAuthError(null),
        signIn,
        signOut,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
