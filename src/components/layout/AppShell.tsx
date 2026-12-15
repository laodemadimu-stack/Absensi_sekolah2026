import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  ClipboardCheck,
  CreditCard,
  Database,
  Home,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  QrCode,
  ScanLine,
  Settings,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE_LABELS, TIMEZONE_LABELS, type SchoolTimezone, type UserRole } from '../../types/database';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export type NavTabId =
  | 'overview'
  | 'security'
  | 'schema'
  | 'dev-overview'
  | 'dev-schools'
  | 'dev-principals'
  | 'dev-whatsapp'
  | 'dev-logs'
  | 'head-overview'
  | 'head-monitor'
  | 'head-master'
  | 'head-schedules'
  | 'head-qrcards'
  | 'head-scanner'
  | 'head-accounts'
  | 'head-reports'
  | 'head-whatsapp'
  | 'head-settings'
  | 'guru-class-scan'
  | 'guru-schedule'
  | 'guru-qrcard'
  | 'scan-gate';

interface NavItem {
  id: NavTabId;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

const ROLE_NAVS: Record<UserRole, NavItem[]> = {
  developer: [
    { id: 'dev-overview', label: 'Dashboard Semua Sekolah', shortLabel: 'Dashboard', icon: <Home className="h-4 w-4" /> },
    { id: 'dev-schools', label: 'Kelola Sekolah', shortLabel: 'Sekolah', icon: <Building2 className="h-4 w-4" /> },
    { id: 'dev-principals', label: 'Akun Kepala Sekolah', shortLabel: 'Kepsek', icon: <UserPlus className="h-4 w-4" /> },
    { id: 'dev-whatsapp', label: 'Koneksi WhatsApp', shortLabel: 'WhatsApp', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'dev-logs', label: 'Log Aktivitas', shortLabel: 'Log', icon: <Activity className="h-4 w-4" /> },
    { id: 'security', label: 'Keamanan Akun', shortLabel: 'Sandi', icon: <KeyRound className="h-4 w-4" /> },
    { id: 'schema', label: 'Skema Database', shortLabel: 'SQL', icon: <Database className="h-4 w-4" /> },
  ],
  kepala_sekolah: [
    { id: 'head-overview', label: 'Dashboard Sekolah', shortLabel: 'Dashboard', icon: <Home className="h-4 w-4" /> },
    { id: 'head-monitor', label: 'Monitor Kelas Realtime', shortLabel: 'Monitor', icon: <Monitor className="h-4 w-4" /> },
    { id: 'head-master', label: 'Guru, Siswa & Kelas', shortLabel: 'Master', icon: <Users className="h-4 w-4" /> },
    { id: 'head-schedules', label: 'Jadwal & Hari Libur', shortLabel: 'Jadwal', icon: <Calendar className="h-4 w-4" /> },
    { id: 'head-qrcards', label: 'Kartu QR & Cetak PDF', shortLabel: 'Kartu QR', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'head-scanner', label: 'Scanner Gerbang', shortLabel: 'Scanner', icon: <ScanLine className="h-4 w-4" /> },
    { id: 'head-reports', label: 'Laporan & Ekspor', shortLabel: 'Laporan', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'head-whatsapp', label: 'Notifikasi WhatsApp', shortLabel: 'WhatsApp', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'head-accounts', label: 'Akun Guru & Petugas', shortLabel: 'Akun', icon: <UserPlus className="h-4 w-4" /> },
    { id: 'head-settings', label: 'Pengaturan Sekolah', shortLabel: 'Atur', icon: <Settings className="h-4 w-4" /> },
    { id: 'security', label: 'Keamanan Akun', shortLabel: 'Sandi', icon: <KeyRound className="h-4 w-4" /> },
  ],
  guru: [
    { id: 'guru-class-scan', label: 'Scan QR Kelas & Absen', shortLabel: 'Scan Kelas', icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: 'guru-schedule', label: 'Jadwal & Riwayat Kelas', shortLabel: 'Jadwal', icon: <Calendar className="h-4 w-4" /> },
    { id: 'guru-qrcard', label: 'Kartu QR & Gerbang', shortLabel: 'Kartu QR', icon: <QrCode className="h-4 w-4" /> },
    { id: 'security', label: 'Keamanan Akun', shortLabel: 'Sandi', icon: <KeyRound className="h-4 w-4" /> },
  ],
  petugas_scan: [
    { id: 'scan-gate', label: 'Scanner Gerbang', shortLabel: 'Scanner', icon: <ScanLine className="h-4 w-4" /> },
    { id: 'overview', label: 'Beranda Petugas', shortLabel: 'Beranda', icon: <Home className="h-4 w-4" /> },
    { id: 'security', label: 'Keamanan Akun', shortLabel: 'Sandi', icon: <KeyRound className="h-4 w-4" /> },
  ],
};

interface AppShellProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ activeTab, onSelectTab, children }) => {
  const { profile, school, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clockText, setClockText] = useState('');

  const activeTz: SchoolTimezone = school?.timezone ?? 'Asia/Jakarta';

  useEffect(() => {
    const updateClock = () => {
      try {
        const now = new Date();
        const formatter = new Intl.DateTimeFormat('id-ID', {
          timeZone: activeTz,
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        });
        setClockText(formatter.format(now));
      } catch {
        setClockText(new Date().toLocaleTimeString('id-ID'));
      }
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [activeTz]);

  const visibleNav = profile ? ROLE_NAVS[profile.role] : [];
  const mobileQuickNav = visibleNav.slice(0, 4);

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-[250px] lg:shrink-0 lg:flex-col bg-[#1e232b] text-slate-300 border-r border-slate-800">
        <div className="flex h-16 items-center gap-3 bg-[#0284c7] px-5 text-white">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 shrink-0">
            <QrCode className="h-5 w-5" />
          </div>
          <span className="text-sm font-bold tracking-tight whitespace-nowrap truncate">
            Absensi Sekolah QR
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <span className={active ? 'text-sky-400' : 'text-slate-400'}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sky-400 font-bold text-sm">
              {profile?.full_name?.charAt(0).toUpperCase() || 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{profile?.full_name}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {profile ? ROLE_LABELS[profile.role] : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-slate-900 whitespace-nowrap truncate">
                {school?.name || 'Pusat Kontrol Sistem'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap truncate">
                {visibleNav.find((n) => n.id === activeTab)?.label || 'Beranda'}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 font-mono-tabular whitespace-nowrap">
            <span>{clockText}</span>
            <span className="text-slate-300">·</span>
            <span className="font-sans font-semibold text-slate-700">
              {TIMEZONE_LABELS[activeTz]}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="header" />
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
              <Shield className="h-4 w-4 text-sky-600 shrink-0" />
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                {profile ? ROLE_LABELS[profile.role] : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-[#1e232b] text-slate-200 shadow-2xl">
            <div className="flex h-16 items-center justify-between bg-[#0284c7] px-5 text-white">
              <span className="text-sm font-bold">Absensi Sekolah QR</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10"
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-sm font-medium min-h-[44px] ${
                      active ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <span className={active ? 'text-sky-400' : 'text-slate-400'}>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-800 p-4">
              <p className="text-xs font-semibold text-white">{profile?.full_name}</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {profile ? ROLE_LABELS[profile.role] : ''}
              </p>
              <button
                type="button"
                onClick={signOut}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 py-2.5 text-xs font-semibold text-white min-h-[44px]"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        className={`fixed bottom-0 left-0 right-0 z-30 grid border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden ${
          mobileQuickNav.length === 4
            ? 'grid-cols-4'
            : mobileQuickNav.length === 3
              ? 'grid-cols-3'
              : 'grid-cols-2'
        }`}
      >
        {mobileQuickNav.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-2 text-[11px] font-semibold min-h-[56px] ${
                active ? 'text-sky-600' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span className="mt-1 truncate max-w-[90%]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
