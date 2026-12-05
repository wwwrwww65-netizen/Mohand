import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ARABIC_LABELS, buildGoogleMapsLink } from '../shared/business-rules.ts';
import type { ProductSize } from '../shared/types.ts';
import { Modal, ProtectedVisitPhoto, StatusText } from '../components/CommonUI.tsx';

interface OutletRow {
  id: number;
  outletCode: string;
  ownerPromoterId: number;
  ownerPromoterName: string;
  lastScannedByName: string;
  currentName: string;
  currentOwnerName: string;
  currentOwnerPhone: string;
  currentAreaText: string;
  currentAvailabilityStatus: string;
  currentProductSizes: string[];
  currentAvailabilitySource: string | null;
  currentCompetitorName: string;
  currentNote: string;
  distributorName: string;
  supervisorName: string;
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  lastScannedAt: string | null;
}

export function AdminOutletsPage() {
  const [outletsList, setOutletsList] = useState<OutletRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('');
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState('current');

  // Admin edit outlet form
  const [editName, setEditName] = useState('');
  const [editOwner, setEditOwner] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editReason, setEditReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (search) q.set('search', search);
      if (availability) q.set('availability', availability);
      const res = await apiRequest<{ outlets: OutletRow[] }>(`/api/outlets?${q.toString()}`);
      setOutletsList(res.outlets);
    } finally {
      setLoading(false);
    }
  }, [search, availability]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (id: number) => {
    setDetailOpen(true);
    setDetail(null);
    setDetailTab('current');
    const res = await apiRequest<Record<string, unknown>>(`/api/outlets/${id}`);
    setDetail(res);
    const o = res.outlet as OutletRow;
    setEditName(o.currentName);
    setEditOwner(o.currentOwnerName);
    setEditPhone(o.currentOwnerPhone);
    setEditArea(o.currentAreaText);
    setEditReason('');
  };

  const handleAdminEdit = async () => {
    if (!detail) return;
    const o = detail.outlet as OutletRow;
    try {
      await apiRequest(`/api/outlets/${o.id}`, {
        method: 'PATCH',
        body: {
          currentName: editName,
          currentOwnerName: editOwner,
          currentOwnerPhone: editPhone,
          currentAreaText: editArea,
          reason: editReason,
        },
      });
      setMsg('تم تعديل البيانات الحالية للمنفذ وتوثيق ذلك في سجل التدقيق دون تغيير السجلات التاريخية');
      await openDetail(o.id);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const outletObj = detail?.outlet as OutletRow | undefined;
  const historyList = (detail?.history as Array<Record<string, unknown>>) || [];
  const delList = (detail?.delegations as Array<Record<string, unknown>>) || [];

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-xs text-[#B45309] dark:text-[#F59E0B] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-3.5 sm:p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="بحث باسم المنفذ أو المالك أو الهاتف أو الكود..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-3.5 py-2.5 min-h-[42px] text-xs rounded-xl ringo-input"
          />
        </div>
        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
          className="px-3.5 py-2.5 min-h-[42px] text-xs rounded-xl ringo-input sm:w-44"
        >
          <option value="">كل حالات التوفر</option>
          <option value="AVAILABLE">متوفر</option>
          <option value="UNAVAILABLE">غير متوفر</option>
        </select>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="py-12 flex justify-center rounded-2xl ringo-card">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : outletsList.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#525866] rounded-2xl ringo-card">
            لا توجد منافذ مسجلة بعد
          </div>
        ) : (
          outletsList.map((o) => {
            const mapsHref = buildGoogleMapsLink(o.googleMapsUrl, o.latitude, o.longitude);
            return (
              <div key={o.id} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                      {o.currentName}
                    </div>
                    <div className="text-[11px] font-mono-nums text-[#9CA3AF] mt-0.5">
                      {o.outletCode} · {o.currentAreaText}
                    </div>
                  </div>
                  <StatusText
                    tone={o.currentAvailabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                    label={o.currentAvailabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px]">
                  <div>
                    <span className="text-[#9CA3AF] block">المالك</span>
                    <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">{o.currentOwnerName}</span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">المروج المالك الأصلي</span>
                    <span className="font-bold text-[#991B1B] dark:text-[#F59E0B]">{o.ownerPromoterName}</span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">الموزع</span>
                    <span className="text-[#525866] dark:text-[#D1D5DB]">{o.distributorName}</span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">المشرف</span>
                    <span className="text-[#525866] dark:text-[#D1D5DB]">{o.supervisorName}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDetail(o.id)}
                    className="flex-1 min-h-[42px] rounded-xl border border-[#D97706]/35 dark:border-[#F59E0B]/30 bg-[#D97706]/[0.07] dark:bg-[#F59E0B]/[0.08] text-[#991B1B] dark:text-[#F59E0B] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" /> التفاصيل والتاريخ
                  </button>
                  {mapsHref && (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#15803D]/12 text-[#15803D] dark:text-[#4ADE80] border border-[#15803D]/25 font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <MapPin className="w-4 h-4" /> الخريطة
                    </a>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <tr>
                <th className="py-3.5 px-4 font-bold">المنفذ</th>
                <th className="py-3.5 px-4 font-bold">المالك والهاتف</th>
                <th className="py-3.5 px-4 font-bold">المروج المالك الأصلي</th>
                <th className="py-3.5 px-4 font-bold">آخر مسح</th>
                <th className="py-3.5 px-4 font-bold">حالة التوفر</th>
                <th className="py-3.5 px-4 font-bold">المنطقة والموزع</th>
                <th className="py-3.5 px-4 font-bold">التاريخ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {outletsList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#525866]">
                    لا توجد منافذ مسجلة بعد
                  </td>
                </tr>
              ) : (
                outletsList.map((o) => {
                  const mapsHref = buildGoogleMapsLink(o.googleMapsUrl, o.latitude, o.longitude);
                  return (
                    <tr key={o.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{o.currentName}</div>
                        <div className="text-[11px] font-mono-nums text-[#9CA3AF]">{o.outletCode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div>{o.currentOwnerName}</div>
                        <div className="text-[11px] font-mono-nums text-[#525866]" dir="ltr">
                          {o.currentOwnerPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-[#991B1B] dark:text-[#F59E0B]">
                        {o.ownerPromoterName}
                      </td>
                      <td className="py-3 px-4">
                        <div>{o.lastScannedByName}</div>
                        <div className="text-[11px] font-mono-nums text-[#525866]">
                          {o.lastScannedAt ? new Date(o.lastScannedAt).toLocaleDateString('ar-YE') : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          tone={o.currentAvailabilityStatus === 'AVAILABLE' ? 'success' : 'danger'}
                          label={o.currentAvailabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div>{o.currentAreaText}</div>
                        <div className="text-[11px] text-[#525866]">
                          {o.distributorName} · {o.supervisorName}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openDetail(o.id)}
                            className="inline-flex items-center gap-1 text-[#991B1B] dark:text-[#F59E0B] font-bold hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> التفاصيل
                          </button>
                          {mapsHref && (
                            <a
                              href={mapsHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="تحديد الموقع على خرائط جوجل"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#15803D]/10 text-[#15803D] dark:text-[#4ADE80] font-bold hover:bg-[#15803D]/20 transition-colors"
                            >
                              <MapPin className="w-3.5 h-3.5" /> الموقع
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* 6-Tab Outlet Immutable History Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={outletObj ? `${outletObj.currentName} (${outletObj.outletCode})` : 'تفاصيل المنفذ'}
        maxWidth="max-w-4xl"
      >
        {!outletObj ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[#D97706]/8 dark:bg-[#F59E0B]/10 border border-[#D97706]/30 dark:border-[#F59E0B]/25 flex flex-wrap items-center justify-between gap-2">
              <div>
                المالك الأصلي الثابت للمنفذ:{' '}
                <strong className="text-[#A51717] dark:text-[#F59E0B]">
                  {outletObj.ownerPromoterName}
                </strong>{' '}
                (لا تتغير الملكية بإعادة المسح أو التكليف)
              </div>
              <span className="font-mono-nums text-[#525866] font-semibold">
                إجمالي الزيارات التاريخية: {historyList.length}
              </span>
            </div>

            <div className="flex overflow-x-auto no-scrollbar gap-1.5 border-b border-[#E5E7EB] dark:border-[#2A2F3A] pb-2.5">
              {[
                ['current', 'المعلومات الحالية'],
                ['initial', 'المسح الأولي'],
                ['rescans', 'سجل إعادة المسح'],
                ['photos', 'الصور التاريخية'],
                ['delegations', 'التكليفات'],
                ['edit', 'تعديل إداري موثق'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDetailTab(id)}
                  className={`px-3.5 py-2 rounded-xl font-bold whitespace-nowrap cursor-pointer transition-all ${
                    detailTab === id
                      ? 'ringo-btn-crimson'
                      : 'text-[#525866] dark:text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {detailTab === 'current' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
                  <div>اسم المنفذ: <strong>{outletObj.currentName}</strong></div>
                  <div>اسم المالك: <strong>{outletObj.currentOwnerName}</strong></div>
                  <div>رقم المالك: <strong dir="ltr">{outletObj.currentOwnerPhone}</strong></div>
                  <div>المنطقة: <strong>{outletObj.currentAreaText}</strong></div>
                  <div>الموزع: <strong>{outletObj.distributorName}</strong></div>
                  <div>المشرف: <strong>{outletObj.supervisorName}</strong></div>
                  <div>المنافس الأكثر كمية: <strong>{outletObj.currentCompetitorName}</strong></div>
                  <div>
                    الأصناف:{' '}
                    <strong>
                      {outletObj.currentAvailabilityStatus === 'UNAVAILABLE'
                        ? 'غير متوفر'
                        : outletObj.currentProductSizes
                            .map((s) => ARABIC_LABELS.sizes[s as ProductSize] || s)
                            .join('، ')}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">آخر ملاحظة: <strong>{outletObj.currentNote}</strong></div>
                </div>

                {(() => {
                  const mapsHref = buildGoogleMapsLink(
                    outletObj.googleMapsUrl,
                    outletObj.latitude,
                    outletObj.longitude,
                  );
                  if (!mapsHref) return null;
                  return (
                    <div className="p-3.5 rounded-xl bg-[#15803D]/8 dark:bg-[#15803D]/15 border border-[#15803D]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-bold text-[#15803D] dark:text-[#4ADE80] flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 shrink-0" />
                          موقع المنفذ على خرائط جوجل
                        </div>
                        {outletObj.googleMapsUrl && (
                          <div className="text-[11px] text-[#525866] dark:text-[#D1D5DB] truncate mt-0.5" dir="ltr">
                            {outletObj.googleMapsUrl}
                          </div>
                        )}
                      </div>
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ringo-btn-emerald inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-bold shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        تحديد الموقع على الخريطة
                      </a>
                    </div>
                  );
                })()}
              </div>
            )}

            {(detailTab === 'initial' || detailTab === 'rescans') && (
              <div className="space-y-3">
                {historyList
                  .filter((h) => h.scanType === (detailTab === 'initial' ? 'INITIAL' : 'RESCAN'))
                  .map((v) => {
                    const snap = (v.snapshotJson || {}) as Record<string, unknown>;
                    const visitMapsHref = buildGoogleMapsLink(
                      (v.googleMapsUrl as string | null | undefined) || (snap.googleMapsUrl as string | null | undefined),
                      v.latitude as number | null | undefined,
                      v.longitude as number | null | undefined,
                    );
                    return (
                      <div
                        key={String(v.id)}
                        className="p-4 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-nums font-bold text-[#991B1B] dark:text-[#F59E0B]">
                            {String(v.visitCode)} · {String(v.workDate)}
                          </span>
                          <span className="text-[#525866]">
                            المنفّذ: <strong>{String(v.performedByName)}</strong>
                            {v.delegationId ? ' (بتكليف إداري)' : ''}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#525866] dark:text-[#D1D5DB]">
                          <div>اسم المنفذ وقت الزيارة: <strong>{String(snap.outletName || '—')}</strong></div>
                          <div>التوفر: <strong>{v.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}</strong></div>
                          <div>المنافس: <strong>{String(v.competitorName)}</strong></div>
                          <div>المنطقة: <strong>{String(v.areaText)}</strong></div>
                          <div>الموزع: <strong>{String(v.distributorName || v.distributorNameText || '—')}</strong></div>
                          <div>المشرف: <strong>{String(v.supervisorName || v.supervisorNameText || '—')}</strong></div>
                          <div className="sm:col-span-2">الملاحظة: <strong>{String(v.note)}</strong></div>
                        </div>
                        {visitMapsHref && (
                          <div className="pt-1">
                            <a
                              href={visitMapsHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              فتح موقع هذه الزيارة على خرائط جوجل
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {detailTab === 'photos' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {historyList.map((v) => (
                  <div
                    key={String(v.id)}
                    className="p-3 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2"
                  >
                    <ProtectedVisitPhoto photoId={v.photoId as number | null} />
                    <div className="flex justify-between text-[11px] text-[#525866]">
                      <span>{ARABIC_LABELS.scanType[String(v.scanType)]} · {String(v.visitCode)}</span>
                      <span className="font-mono-nums">{String(v.workDate)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'delegations' && (
              <div className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
                {delList.length === 0 ? (
                  <p className="py-6 text-center text-[#525866]">لا توجد تكليفات على هذا المنفذ</p>
                ) : (
                  delList.map((d) => (
                    <div key={String(d.id)} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono-nums font-bold">{String(d.delegationCode)}</span> · المكلف:{' '}
                        <strong>{String(d.assignedPromoterName)}</strong> · السبب: {String(d.reason)}
                      </div>
                      <span className="font-semibold">{ARABIC_LABELS.delegationStatus[String(d.status)] || String(d.status)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'edit' && (
              <div className="space-y-3">
                <p className="text-[#525866]">
                  التعديل الإداري يحدّث البيانات الحالية المرجعية للمنفذ فقط، ولا يغير أبداً نسخ
                  Snapshot المحفوظة في الزيارات السابقة.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="اسم المنفذ"
                    className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
                  />
                  <input
                    type="text"
                    value={editOwner}
                    onChange={(e) => setEditOwner(e.target.value)}
                    placeholder="اسم المالك"
                    className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="رقم الهاتف"
                    className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input text-left"
                  />
                  <input
                    type="text"
                    value={editArea}
                    onChange={(e) => setEditArea(e.target.value)}
                    placeholder="المنطقة"
                    className="px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
                  />
                </div>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="سبب التعديل الإداري (إلزامي لسجل التدقيق) *"
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAdminEdit}
                    className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                  >
                    حفظ التعديل وتوثيقه
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminScansPage() {
  const [tab, setTab] = useState<'ALL' | 'INITIAL' | 'RESCAN'>('ALL');
  const [visits, setVisits] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = tab === 'ALL' ? '' : `?scanType=${tab}`;
      const res = await apiRequest<{ visits: Array<Record<string, unknown>> }>(`/api/scans${q}`);
      setVisits(res.visits);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusAction = async (id: number, action: 'VOID' | 'APPROVE') => {
    try {
      await apiRequest(`/api/scans/${id}/void`, {
        method: 'POST',
        body: { action, reason: voidReason },
      });
      setMsg(action === 'VOID' ? 'تم إبطال العملية إدارياً مع بقاء السجل محفوظاً' : 'تم اعتماد العملية');
      setSelected(null);
      setVoidReason('');
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-xs text-[#B45309] dark:text-[#F59E0B] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="flex items-center gap-1 p-1 rounded-xl ringo-seg w-full sm:w-fit overflow-x-auto no-scrollbar">
        {(
          [
            ['ALL', 'كل العمليات'],
            ['INITIAL', 'المسح الأولي'],
            ['RESCAN', 'إعادة المسح'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 sm:flex-none px-4 py-2 min-h-[38px] rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
              tab === id
                ? 'bg-white dark:bg-[#1E222B] text-[#C81E1E] dark:text-[#F59E0B] shadow-xs'
                : 'text-[#525866] dark:text-[#9CA3AF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="py-12 flex justify-center rounded-2xl ringo-card">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : visits.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#525866] rounded-2xl ringo-card">
            لا توجد عمليات مسح مسجلة
          </div>
        ) : (
          visits.map((v) => {
            const snap = (v.snapshotJson || {}) as Record<string, unknown>;
            return (
              <div key={String(v.id)} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                      {String(snap.outletName || '—')}
                    </div>
                    <div className="text-[11px] font-mono-nums text-[#9CA3AF] mt-0.5">
                      {String(v.visitCode)} · {String(v.workDate)}
                    </div>
                  </div>
                  <StatusText
                    tone={
                      v.approvalStatus === 'APPROVED'
                        ? 'success'
                        : v.approvalStatus === 'PENDING_REVIEW'
                          ? 'warning'
                          : 'danger'
                    }
                    label={ARABIC_LABELS.approvalStatus[String(v.approvalStatus)] || String(v.approvalStatus)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px]">
                  <div>
                    <span className="text-[#9CA3AF] block">نوع المسح</span>
                    <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">
                      {ARABIC_LABELS.scanType[String(v.scanType)]}
                      {Boolean(v.isDelegated) && ' (تكليف)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">المنطقة</span>
                    <span className="text-[#525866] dark:text-[#D1D5DB]">{String(v.areaText)}</span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">المروج المنفذ</span>
                    <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">{String(v.performedByName)}</span>
                  </div>
                  <div>
                    <span className="text-[#9CA3AF] block">المالك الأصلي</span>
                    <span className="text-[#525866] dark:text-[#D1D5DB]">{String(v.originalOwnerName)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(v)}
                  className="w-full min-h-[42px] rounded-xl border border-[#D97706]/35 dark:border-[#F59E0B]/30 bg-[#D97706]/[0.07] dark:bg-[#F59E0B]/[0.08] text-[#A51717] dark:text-[#F59E0B] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4" /> عرض التفاصيل والصورة
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <tr>
                <th className="py-3.5 px-3 font-bold">رقم العملية</th>
                <th className="py-3.5 px-3 font-bold">المنفذ</th>
                <th className="py-3.5 px-3 font-bold">النوع</th>
                <th className="py-3.5 px-3 font-bold">المروج المنفذ</th>
                <th className="py-3.5 px-3 font-bold">المالك الأصلي</th>
                <th className="py-3.5 px-3 font-bold">التاريخ</th>
                <th className="py-3.5 px-3 font-bold">الحالة</th>
                <th className="py-3.5 px-3 font-bold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {visits.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#525866]">
                    لا توجد عمليات مسح مسجلة
                  </td>
                </tr>
              ) : (
                visits.map((v) => {
                  const snap = (v.snapshotJson || {}) as Record<string, unknown>;
                  return (
                    <tr key={String(v.id)} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                      <td className="py-3 px-3 font-mono-nums font-bold">{String(v.visitCode)}</td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                          {String(snap.outletName || '—')}
                        </div>
                        <div className="text-[11px] text-[#525866]">{String(v.areaText)}</div>
                      </td>
                      <td className="py-3 px-3">
                        {ARABIC_LABELS.scanType[String(v.scanType)]}
                        {Boolean(v.isDelegated) && (
                          <div className="text-[10px] text-amber-600">بتكليف إداري</div>
                        )}
                      </td>
                      <td className="py-3 px-3">{String(v.performedByName)}</td>
                      <td className="py-3 px-3">{String(v.originalOwnerName)}</td>
                      <td className="py-3 px-3 font-mono-nums">{String(v.workDate)}</td>
                      <td className="py-3 px-3">
                        <StatusText
                          tone={
                            v.approvalStatus === 'APPROVED'
                              ? 'success'
                              : v.approvalStatus === 'PENDING_REVIEW'
                                ? 'warning'
                                : 'danger'
                          }
                          label={ARABIC_LABELS.approvalStatus[String(v.approvalStatus)] || String(v.approvalStatus)}
                        />
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => setSelected(v)}
                          className="text-[#C81E1E] dark:text-[#F59E0B] font-bold hover:underline cursor-pointer"
                        >
                          تفاصيل وصورة
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `تفاصيل العملية ${String(selected.visitCode)}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <ProtectedVisitPhoto
              photoId={selected.photoId as number | null}
              className="w-full h-56 sm:h-60 object-cover rounded-xl"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
              <div>المنفذ: <strong>{String((selected.snapshotJson as Record<string, unknown>)?.outletName || '—')}</strong></div>
              <div>المالك: <strong>{String((selected.snapshotJson as Record<string, unknown>)?.ownerName || '—')}</strong></div>
              <div>المنفّذ: <strong>{String(selected.performedByName)}</strong></div>
              <div>المالك الأصلي: <strong>{String(selected.originalOwnerName)}</strong></div>
              <div>التوفر: <strong>{selected.availabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}</strong></div>
              <div>المنافس: <strong>{String(selected.competitorName)}</strong></div>
              <div>الموزع: <strong>{String(selected.distributorName || selected.distributorNameText || '—')}</strong></div>
              <div>المشرف: <strong>{String(selected.supervisorName || selected.supervisorNameText || '—')}</strong></div>
              <div className="sm:col-span-2">الملاحظة: <strong>{String(selected.note)}</strong></div>
            </div>

            {(() => {
              const snap = (selected.snapshotJson || {}) as Record<string, unknown>;
              const href = buildGoogleMapsLink(
                (selected.googleMapsUrl as string | null | undefined) || (snap.googleMapsUrl as string | null | undefined),
                selected.latitude as number | null | undefined,
                selected.longitude as number | null | undefined,
              );
              if (!href) return null;
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#15803D]/10 text-[#15803D] dark:text-[#4ADE80] border border-[#15803D]/25 font-bold inline-flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4" />
                  تحديد موقع المنفذ على خرائط جوجل
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              );
            })()}

            <div className="space-y-2.5 pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="سبب الإجراء الإداري (إبطال / اعتماد) — إلزامي..."
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
              />
              <div className="flex flex-col sm:flex-row justify-end gap-2">
                {selected.approvalStatus !== 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => handleStatusAction(Number(selected.id), 'APPROVE')}
                    className="px-4 py-2.5 min-h-[44px] rounded-xl ringo-btn-emerald font-bold cursor-pointer"
                  >
                    اعتماد العملية
                  </button>
                )}
                {selected.approvalStatus !== 'VOIDED' && (
                  <button
                    type="button"
                    onClick={() => handleStatusAction(Number(selected.id), 'VOID')}
                    className="px-4 py-2.5 min-h-[44px] rounded-xl bg-red-600 text-white font-bold cursor-pointer"
                  >
                    إبطال إداري (دون حذف السجل)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminDelegationsPage() {
  const [delegations, setDelegations] = useState<Array<Record<string, unknown>>>([]);
  const [outletsList, setOutletsList] = useState<OutletRow[]>([]);
  const [promotersList, setPromotersList] = useState<Array<{ id: number; fullName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextWeekIso = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    outletId: '',
    assignedPromoterId: '',
    reason: '',
    validFrom: todayIso,
    validUntil: nextWeekIso,
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [delRes, outRes, promRes] = await Promise.all([
        apiRequest<{ delegations: Array<Record<string, unknown>> }>('/api/delegations'),
        apiRequest<{ outlets: OutletRow[] }>('/api/outlets'),
        apiRequest<{ promoters: Array<{ id: number; fullName: string }> }>('/api/promoters'),
      ]);
      setDelegations(delRes.delegations);
      setOutletsList(outRes.outlets);
      setPromotersList(promRes.promoters);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedOutlet = outletsList.find((o) => String(o.id) === form.outletId);

  const handleCreate = async () => {
    try {
      await apiRequest('/api/delegations', {
        method: 'POST',
        body: {
          outletId: Number(form.outletId),
          assignedPromoterId: Number(form.assignedPromoterId),
          reason: form.reason,
          validFrom: `${form.validFrom}T00:00:00Z`,
          validUntil: `${form.validUntil}T23:59:59Z`,
          notes: form.notes,
        },
      });
      setMsg('تم إنشاء التكليف الإداري مع الحفاظ الكامل على المالك الأصلي للمنفذ');
      setShowCreate(false);
      setForm({
        outletId: '',
        assignedPromoterId: '',
        reason: '',
        validFrom: todayIso,
        validUntil: nextWeekIso,
        notes: '',
      });
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      await apiRequest(`/api/delegations/${cancelTarget}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason },
      });
      setMsg('تم إلغاء التكليف وتوثيق السبب');
      setCancelTarget(null);
      setCancelReason('');
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-xs text-[#B45309] dark:text-[#F59E0B] flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="underline cursor-pointer">
            إغلاق
          </button>
        </div>
      )}

      <div className="p-4 rounded-2xl ringo-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#525866] dark:text-[#9CA3AF]">
          تسمح هذه الصلاحية للإدارة فقط بتكليف مروج بإعادة مسح منفذ مملوك لمروج آخر لفترة محددة دون نقل الملكية.
        </p>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold ringo-btn-crimson cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> إنشاء تكليف إعادة مسح
        </button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="py-12 flex justify-center rounded-2xl ringo-card">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : delegations.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#525866] rounded-2xl ringo-card">
            لا توجد تكليفات إعادة مسح حالياً
          </div>
        ) : (
          delegations.map((d) => (
            <div key={String(d.id)} className="p-4 rounded-2xl ringo-card space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[#111318] dark:text-[#F3F4F6] truncate">
                    {String(d.outletName)}
                  </div>
                  <div className="text-[11px] font-mono-nums text-[#9CA3AF] mt-0.5">
                    {String(d.delegationCode)}
                  </div>
                </div>
                <StatusText
                  tone={
                    d.status === 'ACTIVE'
                      ? 'success'
                      : d.status === 'CANCELLED'
                        ? 'danger'
                        : 'neutral'
                  }
                  label={ARABIC_LABELS.delegationStatus[String(d.status)] || String(d.status)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-[#E5E7EB] dark:border-[#2A2F3A] text-[11px]">
                <div>
                  <span className="text-[#9CA3AF] block">المالك الأصلي</span>
                  <span className="font-semibold text-[#374151] dark:text-[#E5E7EB]">{String(d.ownerPromoterName)}</span>
                </div>
                <div>
                  <span className="text-[#9CA3AF] block">المروج المكلف</span>
                  <span className="font-bold text-[#C81E1E] dark:text-[#F59E0B]">{String(d.assignedPromoterName)}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[#9CA3AF] block">فترة الصلاحية</span>
                  <span className="font-mono-nums text-[#525866] dark:text-[#D1D5DB]">
                    {new Date(String(d.validFrom)).toLocaleDateString('ar-YE')} —{' '}
                    {new Date(String(d.validUntil)).toLocaleDateString('ar-YE')}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-[#9CA3AF] block">السبب</span>
                  <span className="text-[#525866] dark:text-[#D1D5DB]">{String(d.reason)}</span>
                </div>
              </div>

              {(d.status === 'ACTIVE' || d.status === 'SCHEDULED') && (
                <button
                  type="button"
                  onClick={() => setCancelTarget(Number(d.id))}
                  className="w-full min-h-[40px] rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 text-red-600 dark:text-red-400 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" /> إلغاء التكليف
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl ringo-card">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#D1D5DB] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <tr>
                <th className="py-3.5 px-3 font-bold">رقم التكليف</th>
                <th className="py-3.5 px-3 font-bold">المنفذ</th>
                <th className="py-3.5 px-3 font-bold">المروج المالك الأصلي</th>
                <th className="py-3.5 px-3 font-bold">المروج المكلف</th>
                <th className="py-3.5 px-3 font-bold">الصلاحية</th>
                <th className="py-3.5 px-3 font-bold">السبب</th>
                <th className="py-3.5 px-3 font-bold">الحالة</th>
                <th className="py-3.5 px-3 font-bold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {delegations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#525866]">
                    لا توجد تكليفات إعادة مسح حالياً
                  </td>
                </tr>
              ) : (
                delegations.map((d) => (
                  <tr key={String(d.id)} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60 transition-colors">
                    <td className="py-3 px-3 font-mono-nums font-bold">
                      {String(d.delegationCode)}
                    </td>
                    <td className="py-3 px-3 font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {String(d.outletName)}
                    </td>
                    <td className="py-3 px-3">{String(d.ownerPromoterName)}</td>
                    <td className="py-3 px-3 font-bold text-[#C81E1E] dark:text-[#F59E0B]">
                      {String(d.assignedPromoterName)}
                    </td>
                    <td className="py-3 px-3 font-mono-nums text-[11px]">
                      {new Date(String(d.validFrom)).toLocaleDateString('ar-YE')} —{' '}
                      {new Date(String(d.validUntil)).toLocaleDateString('ar-YE')}
                    </td>
                    <td className="py-3 px-3">{String(d.reason)}</td>
                    <td className="py-3 px-3">
                      <StatusText
                        tone={
                          d.status === 'ACTIVE'
                            ? 'success'
                            : d.status === 'CANCELLED'
                              ? 'danger'
                              : 'neutral'
                        }
                        label={ARABIC_LABELS.delegationStatus[String(d.status)] || String(d.status)}
                      />
                    </td>
                    <td className="py-3 px-3">
                      {(d.status === 'ACTIVE' || d.status === 'SCHEDULED') && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(Number(d.id))}
                          className="inline-flex items-center gap-1 text-red-600 font-bold hover:underline cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> إلغاء
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Delegation Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="إنشاء تكليف إعادة مسح">
        <div className="space-y-3 text-xs">
          <div>
            <label className="block mb-1.5 font-semibold text-[#525866] dark:text-[#D1D5DB]">اختر المنفذ *</label>
            <select
              value={form.outletId}
              onChange={(e) => setForm({ ...form, outletId: e.target.value })}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="">اختر منفذاً...</option>
              {outletsList.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.currentName} ({o.outletCode}) — المالك: {o.ownerPromoterName}
                </option>
              ))}
            </select>
          </div>
          {selectedOutlet && (
            <div className="p-3 rounded-xl bg-[#D97706]/8 dark:bg-[#F59E0B]/10 border border-[#D97706]/30 dark:border-[#F59E0B]/25 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#C81E1E] dark:text-[#F59E0B] shrink-0" />
              <span>
                المالك الأصلي (سيبقى ثابتاً): <strong>{selectedOutlet.ownerPromoterName}</strong>
              </span>
            </div>
          )}
          <div>
            <label className="block mb-1.5 font-semibold text-[#525866] dark:text-[#D1D5DB]">المروج المكلف بإعادة المسح *</label>
            <select
              value={form.assignedPromoterId}
              onChange={(e) => setForm({ ...form, assignedPromoterId: e.target.value })}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            >
              <option value="">اختر مروجاً...</option>
              {promotersList
                .filter((p) => !selectedOutlet || p.id !== selectedOutlet.ownerPromoterId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block mb-1.5 font-semibold text-[#525866] dark:text-[#D1D5DB]">تاريخ البداية *</label>
              <input
                type="date"
                value={form.validFrom}
                onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
              />
            </div>
            <div>
              <label className="block mb-1.5 font-semibold text-[#525866] dark:text-[#D1D5DB]">تاريخ النهاية *</label>
              <input
                type="date"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
              />
            </div>
          </div>
          <div>
            <label className="block mb-1.5 font-semibold text-[#525866] dark:text-[#D1D5DB]">سبب التكليف *</label>
            <input
              type="text"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="مثال: إجازة المروج الأصلي / تغطية منطقة"
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#2A2F3A]">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2.5 min-h-[42px] rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] font-semibold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleCreate}
              className="px-5 py-2.5 min-h-[42px] rounded-xl ringo-btn-crimson font-bold cursor-pointer"
            >
              إنشاء التكليف
            </button>
          </div>
        </div>
      </Modal>

      {/* Cancel Delegation Modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="إلغاء التكليف الإداري"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[#525866] dark:text-[#D1D5DB]">
            يرجى إدخال سبب إلغاء التكليف (سيُحفظ في سجل التدقيق ويُرسل إشعار للمروج المكلف):
          </p>
          <input
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="سبب الإلغاء..."
            className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl ringo-input"
          />
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="px-4 py-2.5 min-h-[42px] rounded-xl border border-[#E5E7EB] dark:border-white/[0.11] font-semibold cursor-pointer"
            >
              تراجع
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="px-5 py-2.5 min-h-[42px] rounded-xl bg-red-600 text-white font-bold cursor-pointer"
            >
              تأكيد الإلغاء
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
