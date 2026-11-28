"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, X, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DocBlock } from "@/lib/documents/types";
import { buildPages, ExportPageRenderer } from "./export-page-renderer";

interface A4PreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  blocks: DocBlock[];
  onDownload?: () => Promise<void> | void;
  downloading?: boolean;
  downloadLabel?: string;
}

const MM_TO_PX = 96 / 25.4;

export function A4PreviewModal({
  open,
  onClose,
  title,
  blocks,
  onDownload,
  downloading = false,
  downloadLabel = "تنزيل PDF",
}: A4PreviewModalProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(820);

  const pages = useMemo(() => (open ? buildPages(blocks) : []), [open, blocks]);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;

    const update = () => {
      setContainerWidth(Math.max(280, el.clientWidth - 24));
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/80 backdrop-blur-sm"
      dir="rtl"
      role="dialog"
      aria-modal="true"
    >
      {/* Top sticky toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-zinc-950/95 px-3 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-white sm:text-base">{title}</h3>
            <p className="text-[11px] text-zinc-400">
              معاينة حية لورق A4 — إجمالي {pages.length} {pages.length === 1 ? "صفحة" : "صفحات"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onDownload && (
            <Button
              type="button"
              size="sm"
              onClick={onDownload}
              disabled={downloading}
              className="gap-1.5 bg-amber-500 text-zinc-950 hover:bg-amber-400 font-bold"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{downloadLabel}</span>
              <span className="sm:hidden">PDF</span>
            </Button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-white"
            aria-label="إغلاق المعاينة"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Pages scroll canvas */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 sm:px-6"
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6">
          {pages.map((page) => {
            const pageMmW = page.isLandscape ? 297 : 210;
            const pageMmH = page.isLandscape ? 210 : 297;
            const rawPxW = pageMmW * MM_TO_PX;
            const rawPxH = pageMmH * MM_TO_PX;
            const scale = Math.min(1, containerWidth / rawPxW);
            const scaledW = Math.round(rawPxW * scale);
            const scaledH = Math.round(rawPxH * scale);

            return (
              <div key={`prev-page-${page.pageNumber}`} className="flex flex-col items-center gap-2">
                <span className="rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-semibold text-zinc-300">
                  صفحة {page.pageNumber} من {page.totalPages}
                  {page.isLandscape ? " (عرضي)" : ""}
                </span>
                <div
                  className="overflow-hidden rounded-lg bg-white shadow-2xl ring-1 ring-white/15"
                  style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
                >
                  <div
                    style={{
                      width: `${rawPxW}px`,
                      height: `${rawPxH}px`,
                      transform: `scale(${scale})`,
                      transformOrigin: "top right",
                    }}
                  >
                    <ExportPageRenderer page={page} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
