import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
import { StatusText } from '../components/CommonUI.tsx';

interface DashboardData {
  dateFrom: string;
  dateTo: string;
  today: string;
  kpis: {
    totalPromoters: number;
    activePromoters: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    checkedOutCount: number;
    incompleteCheckoutCount: number;
    initialScansCount: number;
    rescanCount: number;
    totalVisitsCount: number;
    pendingReviewCount: number;
  };
  charts: {
    attendanceBreakdown: Array<{ name: string; value: number; fill: string }>;
    scanTypeBreakdown: Array<{ name: string; value: number; fill: string }>;
    availabilityBreakdown: Array<{ name: string; value: number }>;
    teamPerformance: Array<{ teamName: string; initial: number; rescan: number; total: number }>;
    dailyTrend: Array<{ date: string; initial: number; rescan: number }>;
    promoterAchievements: Array<{
      promoterId: number;
      fullName: string;
      percentage: number;
      totalAchievement: number;
      target: number;
    }>;
  };
  quickTables: {
    topPromoters: Array<{
      promoterId: number;
      fullName: string;
      teamName: string;
      totalAchievement: number;
      target: number;
      percentage: number;
    }>;
    belowHalfPromoters: Array<{
      promoterId: number;
      fullName: string;
      teamName: string;
      totalAchievement: number;
      target: number;
      percentage: number;
    }>;
    latePromoters: Array<{
      id: number;
      fullName: string;
      checkInAt: string | null;
      workDate: string;
    }>;
    recentScans: Array<{
      id: number;
      visitCode: string;
      scanType: string;
      outletName: string;
      areaText: string;
      performedByName: string;
      isDelegated: boolean;
      approvalStatus: string;
      createdAt: string;
    }>;
    recentAudits: Array<{
      id: number;
      actorName: string;
      action: string;
      entityType: string;
      reason: string | null;
      createdAt: string;
    }>;
  };
}

interface RefData {
  teams: Array<{ id: number; name: string }>;
  supervisors: Array<{ id: number; name: string }>;
}

function shiftDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

const STUDIO_PIE_COLORS = ['#15803D', '#D97706', '#991B1B', '#6B7280'];

export function AdminDashboardPage({
  refData,
  onNavigate,
}: {
  refData: RefData;
  onNavigate: (tab: string) => void;
}) {
  const [preset, setPreset] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [teamId, setTeamId] = useState('');
  const [supervisorId, setSupervisorId] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (dateFrom) q.set('dateFrom', dateFrom);
      if (dateTo) q.set('dateTo', dateTo);
      if (teamId) q.set('teamId', teamId);
      if (supervisorId) q.set('supervisorId', supervisorId);
      const res = await apiRequest<DashboardData>(`/api/dashboard?${q.toString()}`);
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, teamId, supervisorId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const applyPreset = (p: typeof preset) => {
    setPreset(p);
    if (p === 'today') {
      setDateFrom('');
      setDateTo('');
    } else if (p === 'yesterday') {
      const y = shiftDate(1);
      setDateFrom(y);
      setDateTo(y);
    } else if (p === 'week') {
      setDateFrom(shiftDate(6));
      setDateTo(shiftDate(0));
    } else if (p === 'month') {
      setDateFrom(shiftDate(29));
      setDateTo(shiftDate(0));
    }
  };

  if (loading && !data) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#525866] dark:text-[#9CA3AF]">
        <Loader2 className="w-7 h-7 animate-spin text-[#C81E1E] dark:text-[#F87171]" />
        <span className="text-sm font-medium">جاري تحميل مؤشرات مركز القيادة...</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl bg-[#FEF2F2] dark:bg-[#C81E1E]/15 border border-[#FECACA] dark:border-[#C81E1E]/30 text-[#C81E1E] dark:text-[#FCA5A5] text-sm">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const attendanceRate =
    data.kpis.activePromoters > 0
      ? Math.round((data.kpis.presentCount / data.kpis.activePromoters) * 100)
      : 0;

  const kpiCards = [
    {
      label: 'إجمالي المروجين',
      value: data.kpis.totalPromoters,
      sub: `النشطون: ${data.kpis.activePromoters}`,
      accent: 'bg-[#D97706]',
      valueClass: 'text-[#111318] dark:text-[#F3F4F6]',
    },
    {
      label: 'الحاضرون اليوم',
      value: data.kpis.presentCount,
      sub: `متأخر ضمن المهلة: ${data.kpis.lateCount}`,
      accent: 'bg-[#15803D]',
      valueClass: 'text-[#15803D] dark:text-[#22C55E]',
    },
    {
      label: 'الغائبون',
      value: data.kpis.absentCount,
      sub: `لم يكمل المغادرة: ${data.kpis.incompleteCheckoutCount}`,
      accent: 'bg-[#991B1B]',
      valueClass: 'text-[#991B1B] dark:text-[#F87171]',
    },
    {
      label: 'سجلوا المغادرة',
      value: data.kpis.checkedOutCount,
      sub: `تاريخ: ${data.dateTo}`,
      accent: 'bg-[#15803D]',
      valueClass: 'text-[#111318] dark:text-[#F3F4F6]',
    },
    {
      label: 'المسح الأولي',
      value: data.kpis.initialScansCount,
      sub: 'منافذ جديدة مضافة',
      accent: 'bg-[#991B1B]',
      valueClass: 'text-[#991B1B] dark:text-[#F87171]',
    },
    {
      label: 'إعادة المسح',
      value: data.kpis.rescanCount,
      sub: `إجمالي الزيارات: ${data.kpis.totalVisitsCount}`,
      accent: 'bg-[#D97706]',
      valueClass: 'text-[#D97706] dark:text-[#F59E0B]',
    },
    {
      label: 'بانتظار المراجعة',
      value: data.kpis.pendingReviewCount,
      sub: 'عمليات تحتاج اعتماداً',
      accent: data.kpis.pendingReviewCount > 0 ? 'bg-[#991B1B]' : 'bg-[#D1D5DB] dark:bg-[#374151]',
      valueClass:
        data.kpis.pendingReviewCount > 0
          ? 'text-[#991B1B] dark:text-[#F87171]'
          : 'text-[#525866] dark:text-[#9CA3AF]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Royal Deep Red & Gold Hero Strip */}
      <div className="ringo-hero-sovereign rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden">
        <svg
          viewBox="0 0 360 360"
          className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 opacity-15"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="180" cy="180" r="155" stroke="#FDE68A" strokeWidth="1.2" strokeDasharray="5 7" />
          <circle cx="180" cy="180" r="108" stroke="#FFFFFF" strokeWidth="1" />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] sm:text-xs font-bold text-[#FDE68A] tabular-nums">
              ملخص العمليات الميدانية · الفترة {data.dateFrom} {data.dateFrom !== data.dateTo ? `إلى ${data.dateTo}` : ''}
            </p>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-display font-extrabold text-white leading-snug">
              أداء الميدان وتغطية المنافذ في لحظة واحدة
            </h2>
            <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
              نسبة الالتزام بالحضور اليوم <strong className="text-[#86EFAC] font-mono-nums">{attendanceRate}%</strong> · إجمالي الزيارات المعتمدة{' '}
              <strong className="text-[#FDE68A] font-mono-nums">{data.kpis.totalVisitsCount}</strong> عملية مسح.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="ringo-btn-gold inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4" />
              <span>التقارير</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('promoters')}
              className="ringo-btn-hero-light inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-[#991B1B]" />
              <span>المروجون</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl ringo-seg overflow-x-auto no-scrollbar">
          {(
            [
              ['today', 'اليوم'],
              ['yesterday', 'أمس'],
              ['week', 'الأسبوع'],
              ['month', 'الشهر'],
              ['custom', 'مخصص'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                preset === id
                  ? 'bg-white dark:bg-[#1E222B] text-[#991B1B] dark:text-[#F59E0B] shadow-xs border border-[#E5E7EB] dark:border-[#2A2F3A]'
                  : 'text-[#525866] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-[#F3F4F6] border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={dateFrom || data.dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="ringo-input px-3 py-2 min-h-[42px] text-xs rounded-xl"
              />
              <input
                type="date"
                value={dateTo || data.dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="ringo-input px-3 py-2 min-h-[42px] text-xs rounded-xl"
              />
            </>
          )}

          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="ringo-input px-3 py-2 min-h-[42px] text-xs rounded-xl"
          >
            <option value="">كل الفرق</option>
            {refData.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={supervisorId}
            onChange={(e) => setSupervisorId(e.target.value)}
            className="ringo-input px-3 py-2 min-h-[42px] text-xs rounded-xl"
          >
            <option value="">كل المشرفين</option>
            {refData.supervisors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={loadDashboard}
            className="col-span-2 sm:col-span-1 ringo-btn-crimson inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>
      </div>

      {/* KPI Bento Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 sm:gap-3">
        {kpiCards.map((c, idx) => (
          <div
            key={c.label}
            className={`p-3.5 sm:p-4 rounded-2xl ringo-card hover:-translate-y-0.5 transition-transform duration-150 flex flex-col justify-between ${
              idx === kpiCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <p className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF] truncate">
              {c.label}
            </p>
            <p className={`text-2xl font-display font-extrabold mt-2 tabular-nums ${c.valueClass}`}>
              {c.value}
            </p>
            <div className="mt-2.5 space-y-1.5">
              <div className={`h-1 w-8 rounded-full ${c.accent}`} />
              <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] truncate">{c.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row — Pure Red · Gold · Emerald Visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl ringo-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              الحضور والانصراف
            </h3>
            <span className="text-[11px] font-mono-nums text-[#15803D] dark:text-[#22C55E] font-semibold">
              {attendanceRate}% التزام
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.charts.attendanceBreakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={54}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="none"
                >
                  {data.charts.attendanceBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={STUDIO_PIE_COLORS[idx % STUDIO_PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #2A2F3A',
                    background: '#171A21',
                    color: '#F3F4F6',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
            {data.charts.attendanceBreakdown.map((item, idx) => (
              <div
                key={item.name}
                className="flex items-center justify-between text-[#525866] dark:text-[#D1D5DB]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: STUDIO_PIE_COLORS[idx % STUDIO_PIE_COLORS.length] }}
                  />
                  {item.name}
                </span>
                <span className="font-mono-nums font-bold text-[#111318] dark:text-[#F3F4F6]">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-2xl ringo-card">
          <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6] mb-4">
            توزيع التوفر حسب الأصناف
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.availabilityBreakdown}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.12} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #2A2F3A',
                    background: '#171A21',
                    color: '#F3F4F6',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" name="عدد السجلات" fill="#D97706" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-2xl ringo-card">
          <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6] mb-4">
            المسح الأولي مقابل إعادة المسح حسب الفريق
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.teamPerformance}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.12} />
                <XAxis dataKey="teamName" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #2A2F3A',
                    background: '#171A21',
                    color: '#F3F4F6',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="initial" name="مسح أولي" fill="#991B1B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="rescan" name="إعادة مسح" fill="#15803D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Quick Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl ringo-card">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#22C55E]" />
              <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                أعلى المروجين إنجازاً
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('promoters')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C81E1E] dark:text-[#F87171] hover:underline cursor-pointer"
            >
              عرض الكل <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.quickTables.topPromoters.length === 0 ? (
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] py-8 text-center">
              لم يتم إضافة مروجين بعد — أضف أول مروج من قسم المروجين للبدء.
            </p>
          ) : (
            <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] text-xs">
              {data.quickTables.topPromoters.map((p) => (
                <div key={p.promoterId} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{p.fullName}</div>
                    <div className="text-[#525866] dark:text-[#9CA3AF]">{p.teamName}</div>
                  </div>
                  <div className="text-left tabular-nums">
                    <div
                      className={`font-bold ${
                        p.percentage >= 100
                          ? 'text-[#15803D] dark:text-[#22C55E]'
                          : 'text-[#D97706] dark:text-[#F59E0B]'
                      }`}
                    >
                      {p.percentage}%
                    </div>
                    <div className="text-[#525866] dark:text-[#9CA3AF]">
                      {p.totalAchievement} / {p.target}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl ringo-card">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />
              <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                آخر عمليات المسح الميداني
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scans')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C81E1E] dark:text-[#F87171] hover:underline cursor-pointer"
            >
              عرض السجل <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.quickTables.recentScans.length === 0 ? (
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] py-8 text-center">
              لا توجد عمليات مسح مسجلة في الفترة المختارة.
            </p>
          ) : (
            <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] text-xs">
              {data.quickTables.recentScans.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {s.outletName}{' '}
                      <span className="font-mono-nums font-normal text-[#9CA3AF]">
                        · {s.visitCode}
                      </span>
                    </div>
                    <div className="text-[#525866] dark:text-[#9CA3AF]">
                      {s.performedByName} · {s.areaText}
                      {s.isDelegated ? ' · بتكليف إداري' : ''}
                    </div>
                  </div>
                  <StatusText
                    tone={s.scanType === 'INITIAL' ? 'info' : 'success'}
                    label={ARABIC_LABELS.scanType[s.scanType] || s.scanType}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Below 50% & Recent Audits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl ringo-card">
          <div className="flex items-center gap-2 mb-3.5">
            <ShieldAlert className="w-4 h-4 text-[#C81E1E] dark:text-[#F87171]" />
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              المروجون أقل من الحد الأدنى (50%)
            </h3>
          </div>
          {data.quickTables.belowHalfPromoters.length === 0 ? (
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] py-4">
              لا يوجد مروجون دون الحد الأدنى في الفترة الحالية.
            </p>
          ) : (
            <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] text-xs">
              {data.quickTables.belowHalfPromoters.map((p) => (
                <div key={p.promoterId} className="py-3 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#111318] dark:text-[#F3F4F6]">{p.fullName}</span>
                    <span className="text-[#9CA3AF] mx-1.5">·</span>
                    <span className="text-[#525866] dark:text-[#9CA3AF]">{p.teamName}</span>
                  </div>
                  <span className="font-mono-nums font-bold text-[#C81E1E] dark:text-[#F87171]">
                    {p.percentage}% ({p.totalAchievement}/{p.target})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl ringo-card">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              آخر التعديلات الإدارية وسجل التدقيق
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C81E1E] dark:text-[#F87171] hover:underline cursor-pointer"
            >
              سجل التدقيق <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.quickTables.recentAudits.length === 0 ? (
            <p className="text-xs text-[#525866] dark:text-[#9CA3AF] py-4">
              لا توجد أحداث تدقيق مسجلة بعد.
            </p>
          ) : (
            <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A] text-xs">
              {data.quickTables.recentAudits.map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#111318] dark:text-[#F3F4F6]">{a.actorName}</span>
                    <span className="text-[#9CA3AF] mx-1.5">·</span>
                    <span className="text-[#525866] dark:text-[#D1D5DB]">{a.action}</span>
                    {a.reason && (
                      <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-0.5">
                        {a.reason}
                      </div>
                    )}
                  </div>
                  <span className="font-mono-nums text-[11px] text-[#9CA3AF] whitespace-nowrap">
                    {new Date(a.createdAt).toLocaleTimeString('ar-YE')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
