import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold cursor-pointer transition-all ${
          compact
            ? 'px-2.5 py-1.5 text-[11px] bg-[#15803D]/12 text-[#15803D] dark:text-[#4ADE80] border border-[#15803D]/25 hover:bg-[#15803D]/20'
            : 'ringo-btn-emerald w-full py-2.5 px-4 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold cursor-pointer transition-all ${
            compact
              ? 'px-2.5 py-1.5 text-[11px] bg-[#15803D]/12 text-[#15803D] dark:text-[#4ADE80] border border-[#15803D]/25 hover:bg-[#15803D]/20'
              : 'ringo-btn-emerald w-full py-2.5 px-4 text-xs'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>تثبيت على iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#171A21] border border-[#E5E7EB] dark:border-[#2A2F3A] p-5 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                  تثبيت تطبيق RINGO على iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-[#525866] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-[#525866] dark:text-[#D1D5DB] leading-6 list-decimal list-inside">
                <li>
                  اضغط على زر المشاركة <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#991B1B]" /> في أسفل متصفح Safari.
                </li>
                <li>
                  اختر <strong className="text-[#111318] dark:text-white">إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </li>
                <li>
                  اضغط <strong className="text-[#15803D] dark:text-[#4ADE80]">إضافة</strong> ليعمل كتطبيق مستقل بأيقونة رنجو.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="ringo-btn-crimson w-full py-2.5 rounded-xl font-bold cursor-pointer"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
