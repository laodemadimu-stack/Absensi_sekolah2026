import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { ForcePasswordChangePage } from './components/auth/ForcePasswordChangePage';
import { AppShell, type NavTabId } from './components/layout/AppShell';
import { RoleHomeTahap1 } from './components/dashboard/RoleHomeTahap1';
import { DeveloperPanel, type DevTabId } from './components/developer/DeveloperPanel';
import { KepalaSekolahPanel, type HeadTabId } from './components/kepala/KepalaSekolahPanel';
import { QrCardManager } from './components/qr/QrCardManager';
import { GateScannerPanel } from './components/scanner/GateScannerPanel';
import { GuruGateCardPanel } from './components/guru/GuruGateCardPanel';
import { GuruClassroomPanel } from './components/guru/GuruClassroomPanel';
import { MonitorKelasRealtime } from './components/monitor/MonitorKelasRealtime';
import { ReportsPanel } from './components/reports/ReportsPanel';
import { WhatsappQueuePanel } from './components/whatsapp/WhatsappQueuePanel';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';

const AppRouter: React.FC = () => {
  const { session, profile, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');

  useEffect(() => {
    if (!profile) return;
    if (profile.role === 'developer') {
      setActiveTab('dev-overview');
    } else if (profile.role === 'kepala_sekolah') {
      setActiveTab('head-overview');
    } else if (profile.role === 'petugas_scan') {
      setActiveTab('scan-gate');
    } else if (profile.role === 'guru') {
      setActiveTab('guru-class-scan');
    } else {
      setActiveTab('overview');
    }
  }, [profile?.id, profile?.role]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] flex flex-col items-center justify-center p-4">
        <div className="h-10 w-10 rounded-full border-4 border-slate-200 border-t-sky-600 animate-spin" />
        <p className="mt-4 text-sm font-medium text-slate-600">Memuat sesi aplikasi...</p>
      </div>
    );
  }

  if (!session || !profile) {
    return <LoginPage />;
  }

  if (profile.must_change_password) {
    return <ForcePasswordChangePage />;
  }

  const renderContent = () => {
    if (activeTab === 'security' || activeTab === 'schema') {
      return <RoleHomeTahap1 activeTab={activeTab} />;
    }

    if (profile.role === 'developer' && activeTab.startsWith('dev-')) {
      return (
        <DeveloperPanel
          activeTab={activeTab as DevTabId}
          onNavigate={(tab) => setActiveTab(tab)}
        />
      );
    }

    if (profile.role === 'kepala_sekolah') {
      if (activeTab === 'head-monitor') {
        return <MonitorKelasRealtime />;
      }
      if (activeTab === 'head-qrcards') {
        return <QrCardManager />;
      }
      if (activeTab === 'head-scanner') {
        return <GateScannerPanel />;
      }
      if (activeTab === 'head-reports') {
        return <ReportsPanel />;
      }
      if (activeTab === 'head-whatsapp') {
        return <WhatsappQueuePanel />;
      }
      if (activeTab.startsWith('head-')) {
        return (
          <KepalaSekolahPanel
            activeTab={activeTab as HeadTabId}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        );
      }
    }

    if (profile.role === 'petugas_scan' && activeTab === 'scan-gate') {
      return <GateScannerPanel />;
    }

    if (profile.role === 'guru') {
      if (activeTab === 'guru-class-scan') {
        return <GuruClassroomPanel mode="scan" />;
      }
      if (activeTab === 'guru-schedule') {
        return <GuruClassroomPanel mode="schedule" />;
      }
      if (activeTab === 'guru-qrcard') {
        return <GuruGateCardPanel />;
      }
    }

    return <RoleHomeTahap1 activeTab="overview" />;
  };

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {renderContent()}
    </AppShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
      <OfflineIndicator />
    </AuthProvider>
  );
}
