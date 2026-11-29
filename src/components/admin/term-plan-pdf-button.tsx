"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2 } from "lucide-react";
import {
  formatArabicMonthKey,
  formatArabicShortDate,
  type PlanItemLike,
} from "@/lib/terms/planner-utils";
import { ACTIVITY_TYPE_LABELS } from "@/lib/constants";
import { saveOrDownloadBlob } from "@/lib/native-download";

export function TermPlanPdfButton({
  termName,
  academicYear,
  items,
}: {
  termName: string;
  academicYear: string;
  items: PlanItemLike[];
}) {
  const [busy, setBusy] = useState(false);

  async function handleExportPdf() {
    if (items.length === 0) {
      toast.error("أضف بنودًا للخطة أولًا قبل تصدير الـ PDF");
      return;
    }
    setBusy(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas-pro"),
        import("jspdf"),
      ]);

      // تجميع البنود حسب الشهر
      const activeItems = [...items]
        .filter((i) => i.status !== "CANCELLED")
        .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));

      const monthGroups = new Map<string, { label: string; rows: PlanItemLike[] }>();
      for (const it of activeItems) {
        const { key, label } = formatArabicMonthKey(it.plannedDate);
        if (!monthGroups.has(key)) monthGroups.set(key, { label, rows: [] });
        monthGroups.get(key)!.rows.push(it);
      }

      // جلب الشعار المحمي للأدمن كـ Data URL
      let logoDataUrl = "";
      try {
        const res = await fetch("/api/admin/doc-logo");
        if (res.ok) {
          const blob = await res.blob();
          logoDataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => resolve("");
            reader.readAsDataURL(blob);
          });
        }
      } catch {}

      const container = document.createElement("div");
      container.style.position = "fixed";
      container.style.left = "-99999px";
      container.style.top = "0";
      container.style.width = "794px";
      container.style.background = "#ffffff";
      container.style.color = "#111827";
      container.style.fontFamily = "'Cairo', 'Segoe UI', Tahoma, sans-serif";
      container.style.direction = "rtl";
      container.style.padding = "36px 40px";
      container.style.boxSizing = "border-box";

      const monthsHtml = Array.from(monthGroups.values())
        .map((g) => {
          const rowsHtml = g.rows
            .map((r, idx) => {
              const typeLabel = ACTIVITY_TYPE_LABELS[r.type] ?? "ورشة عمل";
              const statusLabel =
                r.status === "COMPLETED"
                  ? "مكتملة ✓"
                  : r.status === "LAUNCHED"
                  ? "مُطلقة"
                  : "مخطط لها";
              return `
                <tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f9fafb"};">
                  <td style="border:1px solid #d1d5db;padding:7px 8px;text-align:center;font-weight:700;">أ${r.weekNumber}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;font-size:11px;">${formatArabicShortDate(r.plannedDate)}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;font-weight:800;color:#0f172a;">${escapeHtml(r.title)}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;text-align:center;font-size:11px;">${escapeHtml(typeLabel)}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;font-size:11px;">${escapeHtml(r.location || "—")}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;font-size:11px;">${escapeHtml(r.presenter || "—")}</td>
                  <td style="border:1px solid #d1d5db;padding:7px 8px;text-align:center;font-size:11px;font-weight:700;">${statusLabel}</td>
                </tr>
              `;
            })
            .join("");

          return `
            <div style="margin-top:18px;">
              <div style="background:#0f172a;color:#f8fafc;padding:7px 14px;border-radius:8px 8px 0 0;font-size:13px;font-weight:800;">
                شهر ${escapeHtml(g.label)} (${g.rows.length} أنشطة)
              </div>
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead>
                  <tr style="background:#f3f4f6;">
                    <th style="border:1px solid #d1d5db;padding:7px 6px;width:48px;">الأسبوع</th>
                    <th style="border:1px solid #d1d5db;padding:7px 8px;width:135px;">اليوم والتاريخ</th>
                    <th style="border:1px solid #d1d5db;padding:7px 8px;">اسم النشاط / الورشة</th>
                    <th style="border:1px solid #d1d5db;padding:7px 6px;width:72px;">النوع</th>
                    <th style="border:1px solid #d1d5db;padding:7px 8px;width:95px;">المكان</th>
                    <th style="border:1px solid #d1d5db;padding:7px 8px;width:95px;">المقدم</th>
                    <th style="border:1px solid #d1d5db;padding:7px 6px;width:70px;">الحالة</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        })
        .join("");

      container.innerHTML = `
        <div style="border:2px solid #0f172a;border-radius:14px;padding:24px 28px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #d97706;padding-bottom:14px;">
            <div>
              <div style="font-size:12px;font-weight:800;color:#4b5563;">معاهد العبور العالية — رعاية الشباب</div>
              <div style="font-size:20px;font-weight:900;color:#0f172a;margin-top:4px;">خطة الأنشطة والورش — ${escapeHtml(termName)}</div>
              <div style="font-size:12px;color:#6b7280;margin-top:2px;">العام الدراسي ${escapeHtml(academicYear)} · إجمالي الأنشطة المخططة: ${activeItems.length}</div>
            </div>
            ${logoDataUrl ? `<img src="${logoDataUrl}" style="width:72px;height:72px;object-fit:contain;" />` : ""}
          </div>

          ${monthsHtml}

          <div style="display:flex;justify-content:space-between;margin-top:34px;padding-top:16px;border-top:1px dashed #9ca3af;font-size:12px;font-weight:800;color:#1f2937;">
            <div style="text-align:center;width:30%;">
              <div>مسؤول النشاط</div>
              <div style="margin-top:28px;border-bottom:1px solid #6b7280;"></div>
            </div>
            <div style="text-align:center;width:30%;">
              <div>رائد اللجنة</div>
              <div style="margin-top:28px;border-bottom:1px solid #6b7280;"></div>
            </div>
            <div style="text-align:center;width:30%;">
              <div>يعتمد / مدير رعاية الشباب</div>
              <div style="margin-top:28px;border-bottom:1px solid #6b7280;"></div>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(container);
      const canvas = await html2canvas(container, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
      });
      document.body.removeChild(container);

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (canvas.height * imgW) / canvas.width;

      const imgData = canvas.toDataURL("image/jpeg", 0.92);
      let heightLeft = imgH;
      let position = 0;

      pdf.addImage(imgData, "JPEG", 0, position, imgW, imgH);
      heightLeft -= pageH;

      while (heightLeft > 5) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgW, imgH);
        heightLeft -= pageH;
      }

      const pdfBlob = pdf.output("blob");
      await saveOrDownloadBlob(
        pdfBlob,
        `خطة-${termName.replace(/\s+/g, "-")}.pdf`,
        "application/pdf"
      );
      toast.success("تم تجهيز PDF خطة الترم بنجاح ✓");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر إنشاء ملف PDF للخطة");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy || items.length === 0}
      onClick={handleExportPdf}
      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 text-xs font-extrabold text-amber-900 dark:text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
      {busy ? "جارٍ تجهيز PDF..." : "طباعة / تصدير PDF الخطة"}
    </button>
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
