import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  Settings,
  Shield,
  Star,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLogo } from './BkuyLogo';
import { ThemedAvatar } from './ThemedAvatar';
import { markNotificationRead, formatFirestoreTime } from '../lib/firestoreHelpers';
import type { AppRoute, ThemeId, UserNotification } from '../types/belajarkuy';

interface DashboardLayoutProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  notifications: UserNotification[];
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'belajar', label: 'Belajar', icon: BookOpen },
  { id: 'ai-tutor', label: 'AI Tutor', icon: Bot },
  { id: 'knowledge-vault', label: 'Knowledge Vault', icon: Database },
  { id: 'kuis', label: 'Kuis & Latihan', icon: HelpCircle },
  { id: 'jadwal', label: 'Jadwal Belajar', icon: Calendar },
  { id: 'analisis', label: 'Analisis', icon: BarChart3 },
  { id: 'komunitas', label: 'Komunitas', icon: MessageSquare },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'sertifikat', label: 'Sertifikat', icon: Award },
  { id: 'review', label: 'Review', icon: Star },
  { id: 'profil', label: 'Profil', icon: User },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];

const THEME_OPTIONS: Array<{ id: ThemeId; label: string }> = [
  { id: 'dark-blue', label: 'Dark Blue' },
  { id: 'red', label: 'Crimson Red' },
  { id: 'dark', label: 'Dark Charcoal' },
  { id: 'light', label: 'Light Mode' },
];

export function DashboardLayout({
  activeRoute,
  onNavigate,
  notifications,
  children,
}: DashboardLayoutProps) {
  const { profile, logout, theme, setTheme, isAdmin, firebaseUser } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleSelectNav = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 flex items-center justify-between gap-2 border-b bk-border">
        <button
          type="button"
          onClick={() => handleSelectNav('beranda')}
          className="min-w-0 text-left flex flex-col gap-0.5 cursor-pointer"
          aria-label="BKUY! BelajarKuy Beranda"
        >
          <BkuyLogo size={collapsed ? 'xs' : 'md'} />
          {!collapsed && (
            <span className="text-[11px] bk-text-muted truncate">No One Is Left Behind</span>
          )}
        </button>
        <button
          type="button"
          aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer shrink-0"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          aria-label="Tutup menu"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bk-accent-bg'
                  : 'bk-text-secondary hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}

        {isAdmin && (
          <div className="pt-3 mt-3 border-t bk-border">
            <button
              type="button"
              onClick={() => handleSelectNav('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeRoute === 'admin'
                  ? 'bk-accent-bg'
                  : 'text-amber-400 hover:bg-amber-500/10'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Admin Dashboard</span>}
            </button>
          </div>
        )}
      </nav>

      <div className="p-3 border-t bk-border">
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Keluar</span>}
        </button>
      </div>
    </div>
  );

  const currentNavLabel =
    activeRoute === 'admin'
      ? 'Admin Dashboard'
      : NAV_ITEMS.find((n) => n.id === activeRoute)?.label || 'Beranda';

  return (
    <div className="min-h-screen bk-canvas flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bk-surface border-r bk-border transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bk-surface h-full z-10 border-r bk-border">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bk-surface border-b bk-border px-4 md:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg bk-surface-elevated bk-text-primary cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('beranda')}
              className="inline-flex items-center gap-2 pr-3 border-r bk-border shrink-0 cursor-pointer"
              aria-label="Kembali ke Beranda BKUY!"
            >
              <BkuyLogo size="sm" />
            </button>
            <div className="min-w-0">
              <div className="text-base md:text-lg font-display font-bold bk-text-primary truncate">
                {currentNavLabel}
              </div>
              <div className="text-xs bk-text-muted truncate hidden sm:block">
                {profile?.displayName} · {profile?.level} ({profile?.xp ?? 0} XP)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Theme Selector */}
            <div className="relative">
              <button
                type="button"
                aria-label="Ganti tema warna"
                onClick={() => {
                  setThemeOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="p-2 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer"
              >
                <Palette className="w-4 h-4" />
              </button>
              {themeOpen && (
                <div className="absolute right-0 mt-2 w-48 bk-surface rounded-xl p-1.5 shadow-xl z-40">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        void setTheme(t.id);
                        setThemeOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between hover:bg-white/10 bk-text-primary cursor-pointer"
                    >
                      <span>{t.label}</span>
                      {theme === t.id && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifikasi"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setThemeOpen(false);
                }}
                className="p-2 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary relative cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-500 text-white text-[10px] font-mono-tabular flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bk-surface rounded-2xl p-3 shadow-2xl z-40 space-y-2 max-h-96 overflow-y-auto">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-xs font-semibold bk-text-primary">Pusat Notifikasi</span>
                    <span className="text-[11px] bk-text-muted">{unreadCount} belum dibaca</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs bk-text-muted px-2 py-4 text-center">Belum ada notifikasi.</p>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (firebaseUser && !n.read) {
                            void markNotificationRead(firebaseUser.uid, n.id);
                          }
                        }}
                        className={`w-full text-left p-2.5 rounded-xl text-xs space-y-1 transition-colors cursor-pointer ${
                          n.read ? 'opacity-65 hover:bg-white/5' : 'bk-surface-elevated'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold bk-text-primary">{n.title}</span>
                          <span className="text-[10px] bk-text-muted shrink-0">{formatFirestoreTime(n.createdAt)}</span>
                        </div>
                        <p className="bk-text-secondary leading-relaxed">{n.body}</p>
                      </button>
                    ))
                  )}
                  <div className="pt-2 mt-1 border-t bk-border px-2 flex items-center justify-between gap-2 text-[11px] bk-text-muted">
                    <span>Follow Instagram:</span>
                    <div className="flex items-center gap-2">
                      <a
                        href="https://www.instagram.com/bukhrrhndi/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 hover:underline font-medium"
                      >
                        @bukhrrhndi
                      </a>
                      <span aria-hidden="true">·</span>
                      <a
                        href="https://www.instagram.com/belajarkuy.id/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 hover:underline font-medium"
                      >
                        @belajarkuy.id
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSelectNav('profil')}
              className="hidden sm:inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary cursor-pointer"
            >
              <ThemedAvatar
                name={profile?.displayName || 'BK'}
                avatarUrl={profile?.avatarUrl}
                themeId={profile?.activeProfileTheme}
                size="sm"
              />
              <span className="truncate max-w-[120px]">{profile?.displayName}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
