import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Grid2x2,
  LayoutDashboard,
  LogOut,
  MapPin,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  Shield,
  Store,
  Target,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { useBackHandler } from '../lib/back-navigation.ts';
import { useKeyboardOpen } from '../lib/use-keyboard-open.ts';
import { scrollPageToTop, useScrollToTop } from '../lib/scroll-top.ts';
import { ARABIC_LABELS, DEFAULT_POLICY_SETTINGS } from '../shared/business-rules.ts';
import type { SystemPolicySettings } from '../shared/types.ts';
import { RingoLogo, ThemeSwitcher } from '../components/CommonUI.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { APP_PACKAGE_ID, APP_VERSION } from '../shared/app-meta.ts';
import { AdminDashboardPage } from './AdminDashboardPage.tsx';
import { AdminPromotersPage } from './AdminPromotersPage.tsx';
import { AdminCoverageMapPage } from './AdminCoverageMapPage.tsx';
import {
  AdminAttendancePage,
  AdminSchedulesPage,
  AdminTargetsPage,
} from './AdminAttendanceSchedulesPage.tsx';
import {
  AdminDelegationsPage,
  AdminOutletsPage,
  AdminScansPage,
} from './AdminOutletsScansPage.tsx';
import {
  AdminAuditLogsPage,
  AdminDistributorsPage,
  AdminNotificationsPage,
  AdminReportsPage,
  AdminSettingsPage,
  AdminTeamsSupervisorsPage,
  AdminUsersRolesPage,
} from './AdminOrgReportsSettingsPage.tsx';

const NAV_GROUPS = [
  {
    groupLabel: 'مركز القيادة',
    items: [
      { id: 'dashboard', label: 'لوحة المعلومات', shortLabel: 'الرئيسية', icon: LayoutDashboard },
      { id: 'coverage_map', label: 'خريطة التغطية الميدانية', shortLabel: 'الخريطة', icon: MapPin },
      { id: 'reports', label: 'التقارير', shortLabel: 'التقارير', icon: BarChart3 },
    ],
  },
  {
    groupLabel: 'المروجون والدوام',
    items: [
      { id: 'promoters', label: 'المروجون', shortLabel: 'المروجون', icon: Users },
      { id: 'attendance', label: 'الحضور والانصراف', shortLabel: 'الدوام', icon: Clock },
      { id: 'schedules', label: 'جداول الدوام', shortLabel: 'الجداول', icon: CalendarClock },
      { id: 'targets', label: 'الأهداف والإنجاز', shortLabel: 'الأهداف', icon: Target },
    ],
  },
  {
    groupLabel: 'المسح الميداني والمنافذ',
    items: [
      { id: 'outlets', label: 'المنافذ', shortLabel: 'المنافذ', icon: Store },
      { id: 'scans', label: 'عمليات المسح', shortLabel: 'المسح', icon: ClipboardList },
      { id: 'delegations', label: 'تكليفات إعادة المسح', shortLabel: 'التكليفات', icon: UserCheck },
      { id: 'distributors', label: 'الموزعون', shortLabel: 'الموزعون', icon: Truck },
      { id: 'teams', label: 'المشرفون', shortLabel: 'المشرفون', icon: Building2 },
    ],
  },
  {
    groupLabel: 'الحوكمة والإعدادات',
    items: [
      { id: 'users', label: 'المستخدمون والصلاحيات', shortLabel: 'الصلاحيات', icon: Shield },
      { id: 'notifications', label: 'الإشعارات', shortLabel: 'الإشعارات', icon: Bell },
      { id: 'audit', label: 'سجل النشاط', shortLabel: 'التدقيق', icon: Activity },
      { id: 'settings', label: 'الإعدادات', shortLabel: 'الإعدادات', icon: Settings },
    ],
  },
];

const FLAT_NAV = NAV_GROUPS.flatMap((g) => g.items);

const MOBILE_PRIMARY_IDS = new Set(['dashboard', 'promoters', 'scans', 'reports']);

export function AdminLayout() {
  const { user, logout } = useAuth();
  const keyboardOpen = useKeyboardOpen();
  const [activeTab, setActiveTab] = useState('dashboard');
  useScrollToTop([activeTab]);
  const [collapsed, setCollapsed] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  useBackHandler(() => {
    if (moreSheetOpen) {
      setMoreSheetOpen(false);
      return true;
    }
    if (activeTab !== 'dashboard') {
      setActiveTab('dashboard');
      return true;
    }
    return false;
  }, moreSheetOpen || activeTab !== 'dashboard');
  const [unreadCount, setUnreadCount] = useState(0);
  const [refData, setRefData] = useState<{
    teams: Array<{ id: number; name: string; areaName: string; status: string }>;
    supervisors: Array<{ id: number; name: string; phone: string; teamId: number | null; status: string }>;
    distributors: Array<{ id: number; name: string; phone: string | null; areaName: string; supervisorId: number | null; status: string }>;
    schedules: Array<{ id: number; name: string }>;
    settings: SystemPolicySettings;
  }>({
    teams: [],
    supervisors: [],
    distributors: [],
    schedules: [],
    settings: DEFAULT_POLICY_SETTINGS,
  });

  const loadRefData = useCallback(async () => {
    try {
      const [ref, notif] = await Promise.all([
        apiRequest<typeof refData>('/api/reference'),
        apiRequest<{ notifications: Array<{ readAt: string | null }> }>('/api/notifications'),
      ]);
      setRefData(ref);
      setUnreadCount(notif.notifications.filter((n) => !n.readAt).length);
    } catch {
      // handled in pages
    }
  }, []);

  useEffect(() => {
    loadRefData();
  }, [loadRefData]);

  const activeNav = FLAT_NAV.find((n) => n.id === activeTab) || FLAT_NAV[0];
  const isMoreActive = !MOBILE_PRIMARY_IDS.has(activeTab);

  const navigateTo = (id: string) => {
    setActiveTab(id);
    setMoreSheetOpen(false);
    scrollPageToTop({ blurActive: true });
  };

  return (
    <div className="min-h-screen ringo-canvas flex text-[#111318] dark:text-[#F3F4F6]">
      {/* Desktop RTL Right Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-l border-[#E5E7EB] dark:border-[#2A2F3A] bg-white dark:bg-[#14171F] transition-all duration-200 no-print sticky top-0 h-screen ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
          {!collapsed ? (
            <RingoLogo size="sm" />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-1 ring-[#F59E0B]/45 text-white flex items-center justify-center font-display font-extrabold text-xs mx-auto shadow-xs">
              R
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="طي القائمة"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#991B1B] dark:hover:text-[#F59E0B] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] transition-colors cursor-pointer"
          >
            {collapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10px] font-bold text-[#9CA3AF] dark:text-[#6B7280]">
                  {group.groupLabel}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs transition-all duration-150 cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-l from-[#991B1B] to-[#7F1D1D] text-white font-bold shadow-sm shadow-[#991B1B]/30 ring-1 ring-[#F59E0B]/35'
                        : 'text-[#525866] dark:text-[#9CA3AF] font-medium hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] hover:text-[#111318] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#FDE68A]' : 'text-[#9CA3AF] dark:text-[#6B7280]'
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {item.id === 'notifications' && unreadCount > 0 && !collapsed && (
                      <span
                        className={`mr-auto text-[11px] font-mono-nums font-bold ${
                          active ? 'text-[#FDE68A]' : 'text-[#991B1B] dark:text-[#F59E0B]'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#C81E1E] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#C81E1E]/15 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>تسجيل الخروج</span>}
          </button>
          {!collapsed && (
            <div className="px-3 pt-1 flex items-center justify-between text-[10px] font-mono-nums text-[#9CA3AF]">
              <span dir="ltr">{APP_PACKAGE_ID}</span>
              <span className="font-bold text-[#D97706]">v{APP_VERSION}</span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Frosted Glass Top Header (56px mobile, 64px desktop) */}
        <header className="h-14 lg:h-16 px-3.5 sm:px-6 lg:px-7 ringo-glass border-b flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <RingoLogo size="sm" />
            </div>
            <div className="h-5 w-px bg-[#E5E7EB] dark:bg-[#2A2F3A] lg:hidden shrink-0" />
            <div className="min-w-0">
              <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-[#9CA3AF] dark:text-[#6B7280]">
                <span>منظومة RINGO</span>
                <span>/</span>
                <span className="text-[#C81E1E] dark:text-[#F87171] font-semibold">{activeNav.label}</span>
              </div>
              <h1 className="text-sm sm:text-base lg:text-lg font-display font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <div className="hidden sm:block">
              <ThemeSwitcher compact />
            </div>
            <button
              type="button"
              onClick={() => navigateTo('notifications')}
              className="relative w-10 h-10 rounded-xl flex items-center justify-center text-[#525866] dark:text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] transition-colors cursor-pointer"
              aria-label="الإشعارات"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C81E1E] text-white text-[10px] font-mono-nums font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            <div className="hidden sm:flex items-center gap-2.5 pr-3 border-r border-[#E5E7EB] dark:border-[#2A2F3A]">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-1 ring-[#F59E0B]/45 text-white flex items-center justify-center text-xs font-display font-bold shadow-xs">
                {(user?.fullName || 'م').slice(0, 1)}
              </div>
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#111318] dark:text-[#F3F4F6] whitespace-nowrap">
                  {user?.fullName}
                </div>
                <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] font-medium whitespace-nowrap">
                  {user ? ARABIC_LABELS.roles[user.role] : ''}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content with Safe Bottom Clearance for Mobile Bottom Bar */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-7 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'dashboard' && (
              <AdminDashboardPage refData={refData} onNavigate={navigateTo} />
            )}
            {activeTab === 'coverage_map' && <AdminCoverageMapPage />}
            {activeTab === 'promoters' && <AdminPromotersPage refData={refData} />}
            {activeTab === 'attendance' && <AdminAttendancePage />}
            {activeTab === 'schedules' && <AdminSchedulesPage onRefreshRef={loadRefData} />}
            {activeTab === 'targets' && <AdminTargetsPage />}
            {activeTab === 'outlets' && <AdminOutletsPage />}
            {activeTab === 'scans' && <AdminScansPage />}
            {activeTab === 'delegations' && <AdminDelegationsPage />}
            {activeTab === 'distributors' && (
              <AdminDistributorsPage refData={refData} onRefresh={loadRefData} />
            )}
            {activeTab === 'teams' && (
              <AdminTeamsSupervisorsPage refData={refData} onRefresh={loadRefData} />
            )}
            {activeTab === 'reports' && <AdminReportsPage refData={refData} />}
            {activeTab === 'users' && <AdminUsersRolesPage />}
            {activeTab === 'notifications' && <AdminNotificationsPage />}
            {activeTab === 'audit' && <AdminAuditLogsPage />}
            {activeTab === 'settings' && (
              <AdminSettingsPage refData={refData} onRefresh={loadRefData} />
            )}
          </motion.div>
        </main>
      </div>

      {/* Modern Glassmorphic Admin Mobile Bottom Navigation Bar (< lg) — hidden automatically when virtual keyboard opens */}
      {!keyboardOpen && (
      <nav
        aria-label="التنقل السريع للإدارة"
        className="fixed bottom-0 left-0 right-0 z-40 lg:hidden ringo-glass ringo-bottom-nav border-t pb-safe no-print"
      >
        <div className="max-w-lg mx-auto grid grid-cols-5 h-16 items-center px-1">
          {[
            { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
            { id: 'promoters', label: 'المروجون', icon: Users },
            { id: 'scans', label: 'المسح', icon: ClipboardList, center: true },
            { id: 'reports', label: 'التقارير', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !moreSheetOpen;
            if (item.center) {
              return (
                <div key={item.id} className="flex flex-col items-center justify-center -mt-4">
                  <button
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    aria-label={item.label}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-2 ring-[#F59E0B]/45 hover:brightness-110 shadow-lg shadow-[#991B1B]/35 transition-all duration-150 cursor-pointer ${
                      active ? 'scale-105 ring-[#F59E0B]' : ''
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </button>
                  <span
                    className={`text-[10px] mt-1 font-bold whitespace-nowrap ${
                      active
                        ? 'text-[#991B1B] dark:text-[#F59E0B]'
                        : 'text-[#525866] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl cursor-pointer transition-colors ${
                  active
                    ? 'text-[#991B1B] dark:text-[#F59E0B] font-bold'
                    : 'text-[#525866] dark:text-[#9CA3AF]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-7 h-0.5 rounded-full bg-[#991B1B] dark:bg-[#F59E0B]" />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          {/* 5th Tab: All Admin Sections Bottom Sheet */}
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl cursor-pointer transition-colors ${
              moreSheetOpen || isMoreActive
                ? 'text-[#991B1B] dark:text-[#F59E0B] font-bold'
                : 'text-[#525866] dark:text-[#9CA3AF]'
            }`}
          >
            {(moreSheetOpen || isMoreActive) && (
              <span className="absolute top-0 w-7 h-0.5 rounded-full bg-[#991B1B] dark:bg-[#F59E0B]" />
            )}
            <Grid2x2 className="w-5 h-5" />
            <span className="text-[10px] font-semibold whitespace-nowrap">المزيد</span>
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-[#D97706]" />
            )}
          </button>
        </div>
      </nav>
      )}

      {/* Mobile Bottom Sheet: Full Admin Navigation Grid + Account & Theme */}
      <AnimatePresence>
        {moreSheetOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-[#111318]/60 backdrop-blur-sm flex items-end no-print"
            onClick={() => setMoreSheetOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-h-[85vh] rounded-t-3xl bg-white dark:bg-[#171A21] border-t border-[#E5E7EB] dark:border-[#2A2F3A] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="h-1 w-full ringo-brand-stripe" />
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-[#D1D5DB] dark:bg-[#374151]" />
              </div>

              <div className="px-5 py-3 flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D] ring-1 ring-[#F59E0B]/45 text-white flex items-center justify-center text-sm font-display font-bold shrink-0">
                    {(user?.fullName || 'م').slice(0, 1)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
                      {user?.fullName}
                    </div>
                    <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] font-semibold">
                      {user ? ARABIC_LABELS.roles[user.role] : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreSheetOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-[#525866] dark:text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                  <span className="text-xs font-bold text-[#374151] dark:text-[#E5E7EB]">مظهر التطبيق</span>
                  <ThemeSwitcher />
                </div>

                {NAV_GROUPS.map((group) => (
                  <div key={group.groupLabel} className="space-y-2">
                    <div className="px-1 text-[11px] font-bold text-[#9CA3AF] dark:text-[#6B7280]">
                      {group.groupLabel}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => navigateTo(item.id)}
                            className={`relative p-3 min-h-[76px] rounded-2xl flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer border ${
                              active
                                ? 'bg-gradient-to-br from-[#991B1B] to-[#7F1D1D] text-white border-[#F59E0B]/50 shadow-sm shadow-[#991B1B]/30'
                                : 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#E5E7EB] dark:border-[#2A2F3A] text-[#374151] dark:text-[#E5E7EB] hover:border-[#991B1B]/45'
                            }`}
                          >
                            <Icon
                              className={`w-5 h-5 ${
                                active ? 'text-[#FDE68A]' : 'text-[#991B1B] dark:text-[#F59E0B]'
                              }`}
                            />
                            <span className="text-[11px] font-bold leading-tight">
                              {item.shortLabel}
                            </span>
                            {item.id === 'notifications' && unreadCount > 0 && (
                              <span className="absolute top-1.5 left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D97706] text-white text-[10px] font-mono-nums font-extrabold flex items-center justify-center">
                                {unreadCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={logout}
                  className="w-full min-h-[48px] py-3 rounded-2xl border border-[#FECACA] dark:border-[#C81E1E]/35 bg-[#FEF2F2] dark:bg-[#C81E1E]/15 text-[#C81E1E] dark:text-[#F87171] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج من لوحة الإدارة</span>
                </button>
              </div>
              <div className="pb-safe" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const _iconCheck = ClipboardCheck;
