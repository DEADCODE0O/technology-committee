"use client";

// ═══════════════════════════════════════════════════════════════
//  محرك تصدير PDF و ZIP عالي الدقة لمستندات الجلسات والورش
//  - يعالج صفحة بصفحة لتقليل استهلاك الذاكرة (مناسب للموبايل والكمبيوتر)
//  - يقيس الأبعاد الحقيقية قبل الترقيم لمنع قص أي صف أو توقيع
//  - يدعم التصدير لشعبة واحدة / كل الشُّعب في ملف ZIP / كل الشُّعب منفصلة / PDF مجمّع
// ═══════════════════════════════════════════════════════════════

import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import {
  buildPages,
  ExportPageRenderer,
  type PageMeasures,
} from "@/components/admin/documents/export-page-renderer";
import type {
  DocBlock,
  FooterBlockData,
  ImageGalleryBlockData,
  ParticipantsTableBlockData,
  SignatureBlockData,
} from "./types";
import type { ImageDims } from "./html-utils";
import { type DivisionGroup, getDivisionFilename, safeDocFilename } from "./divisions";
import { saveOrDownloadBlob } from "@/lib/native-download";

export interface ExportOptions {
  filename?: string;
  quality?: number;
  onPageProgress?: (current: number, total: number) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PX_PER_MM = 96 / 25.4;

function isExternalUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

async function measureDocument(
  root: ReturnType<typeof createRoot>,
  container: HTMLElement,
  blocks: DocBlock[]
): Promise<PageMeasures> {
  const MM = PX_PER_MM;
  const tableBlock = blocks.find((b) => b.type === "participantsTable" && b.visible) as
    | DocBlock<ParticipantsTableBlockData>
    | undefined;
  const signatureBlock = blocks.find((b) => b.type === "signature" && b.visible) as
    | DocBlock<SignatureBlockData>
    | undefined;
  const footerBlock = blocks.find((b) => b.type === "footer") as
    | DocBlock<FooterBlockData>
    | undefined;

  await new Promise<void>((resolve) => {
    root.render(
      createElement(ExportPageRenderer, {
        page: {
          type: "measure",
          blocks: blocks.filter(
            (b) =>
              b.type !== "footer" &&
              b.type !== "imageGallery" &&
              b.type !== "signature" &&
              b.type !== "participantsTable" &&
              b.visible
          ),
          tableData: tableBlock?.data,
          rowStart: 0,
          rowEnd: Math.min(tableBlock?.data?.rows?.length || 0, 3),
          showTableIntro: true,
          pageNumber: 1,
          totalPages: 1,
          footer: footerBlock,
          signatureBlock,
        },
      })
    );
    setTimeout(resolve, 300);
  });
  await sleep(120);

  const pageEl = container.querySelector<HTMLElement>(".export-page");
  const contentBox = container.querySelector<HTMLElement>('[data-content-box="true"]');

  const measures: PageMeasures = {
    rowH: 7.2 * MM,
    theadH: 10 * MM,
    overheadH: 172 * MM,
    introH: 0,
    sigH: 30 * MM,
    contentH: 160 * MM,
    footerH: 13 * MM,
    usableH: (297 - 22 * 2) * MM - 16 * MM,
    maxRows: 30,
    blockHeights: {},
  };

  if (pageEl && contentBox) {
    const contentTop = contentBox.getBoundingClientRect().top;

    const blockHeights: Record<string, number> = {};
    container.querySelectorAll<HTMLElement>("[data-block-measure]").forEach((el) => {
      const id = el.getAttribute("data-block-measure");
      if (id) {
        blockHeights[id] = el.getBoundingClientRect().height;
      }
    });
    measures.blockHeights = blockHeights;

    const thead = contentBox.querySelector("thead");
    const tbody = contentBox.querySelector("tbody");
    if (thead && tbody) {
      measures.theadH = thead.getBoundingClientRect().height;
      measures.overheadH = tbody.getBoundingClientRect().top - contentTop;
      const rowCount = tbody.querySelectorAll("tr").length;
      if (rowCount > 0) {
        measures.rowH = tbody.getBoundingClientRect().height / rowCount;
      }
    }

    const introEl = contentBox.querySelector<HTMLElement>("[data-intro-measure]");
    if (introEl) {
      measures.introH = introEl.getBoundingClientRect().height + 8;
    }

    const sig = contentBox.querySelector('[data-sig-measure="true"]');
    if (sig) {
      measures.sigH = sig.getBoundingClientRect().height + 8;
      const contentBottom = sig.getBoundingClientRect().top;
      if (contentBottom > contentTop) {
        measures.contentH = contentBottom - contentTop;
      }
    }

    const footerEl = contentBox.querySelector('[data-footer-measure="true"]');
    if (footerEl) {
      measures.footerH = footerEl.getBoundingClientRect().height + 6 * MM;
    }

    const boxH = (297 - 22 * 2) * MM;
    measures.usableH = boxH - measures.footerH - 3 * MM;
  }

  return measures;
}

async function preloadImages(container: HTMLElement): Promise<void> {
  const imgs = container.querySelectorAll("img");
  await Promise.all(
    Array.from(imgs).map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) return resolve();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          setTimeout(resolve, 4000);
        })
    )
  );
}

async function measureGalleryImages(blocks: DocBlock[]): Promise<Record<string, ImageDims>> {
  const dims: Record<string, ImageDims> = {};
  const gallery = blocks.find((b) => b.type === "imageGallery" && b.visible) as
    | DocBlock<ImageGalleryBlockData>
    | undefined;
  const images = gallery?.data?.images || [];
  if (images.length === 0) return dims;

  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.naturalWidth && img.naturalHeight) {
            dims[img.id] = { w: img.naturalWidth, h: img.naturalHeight };
            return resolve();
          }
          const probe = new Image();
          if (isExternalUrl(img.src)) {
            probe.crossOrigin = "anonymous";
          }
          probe.onload = () => {
            if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
              dims[img.id] = { w: probe.naturalWidth, h: probe.naturalHeight };
            }
            resolve();
          };
          probe.onerror = () => resolve();
          probe.src = img.src;
          setTimeout(resolve, 5000);
        })
    )
  );
  return dims;
}

async function forceLoadFonts(): Promise<void> {
  if (!document.fonts || !document.fonts.load) return;

  const fontSpecs = [
    "400 16pt Cairo",
    "600 16pt Cairo",
    "700 16pt Cairo",
    "800 16pt Cairo",
    "700 28pt Cairo",
    "400 28pt Amiri",
    "700 28pt Amiri",
    "400 16pt Amiri",
    "700 16pt Amiri",
  ];

  await Promise.all(
    fontSpecs.map(async (spec) => {
      try {
        await document.fonts.load(spec);
      } catch {
        // ignore
      }
    })
  );

  await document.fonts.ready;
  await sleep(200);
}

export async function buildPdfFromBlocks(
  blocks: DocBlock[],
  opts: ExportOptions = {}
): Promise<jsPDF> {
  const { quality = 0.95 } = opts;

  if (!blocks || blocks.length === 0) {
    throw new Error("لا توجد بيانات للتصدير");
  }

  await forceLoadFonts();

  const exportContainer = document.createElement("div");
  exportContainer.style.cssText =
    "position:absolute;top:0;left:-10000px;width:210mm;z-index:-1;pointer-events:none;overflow:visible;background:#FFFFFF;zoom:1 !important;transform:none !important;";
  document.body.appendChild(exportContainer);

  const root = createRoot(exportContainer);

  try {
    const measures = await measureDocument(root, exportContainer, blocks);
    const imageDims = await measureGalleryImages(blocks);
    const pages = buildPages(blocks, measures, imageDims);

    if (pages.length === 0) {
      throw new Error("لم يتم العثور على صفحات للتصدير");
    }

    const A4_WIDTH = 210;
    const A4_HEIGHT = 297;

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    // Reduce scale slightly on mobile devices to prevent iOS/Android canvas OOM crashes
    const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 768;
    const captureScale = isMobileViewport
      ? pages.length <= 10
        ? 2.5
        : 2
      : pages.length <= 12
        ? 3.5
        : pages.length <= 30
          ? 2.8
          : 2.2;

    for (let i = 0; i < pages.length; i++) {
      opts.onPageProgress?.(i + 1, pages.length);
      const page = pages[i];

      await new Promise<void>((resolve) => {
        root.render(createElement(ExportPageRenderer, { page }));
        setTimeout(resolve, 260);
      });

      await preloadImages(exportContainer);
      await sleep(160);

      const pageEl = exportContainer.querySelector<HTMLElement>(".export-page");
      if (!pageEl) continue;

      const isLandscape = page.isLandscape || false;
      const A4_PX_WIDTH = 794;
      const A4_PX_HEIGHT = 1123;
      const LANDSCAPE_PX_WIDTH = A4_PX_HEIGHT;
      const LANDSCAPE_PX_HEIGHT = A4_PX_WIDTH;

      let canvas: HTMLCanvasElement;
      try {
        canvas = await html2canvas(pageEl, {
          scale: captureScale,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#FFFFFF",
          logging: false,
          imageTimeout: 7000,
          windowWidth: isLandscape ? LANDSCAPE_PX_WIDTH : A4_PX_WIDTH,
          windowHeight: isLandscape ? LANDSCAPE_PX_HEIGHT : A4_PX_HEIGHT,
        });
      } catch {
        canvas = await html2canvas(pageEl, {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#FFFFFF",
          logging: false,
          imageTimeout: 7000,
          windowWidth: isLandscape ? LANDSCAPE_PX_WIDTH : A4_PX_WIDTH,
          windowHeight: isLandscape ? LANDSCAPE_PX_HEIGHT : A4_PX_HEIGHT,
        });
      }

      const isImagePage = page.type === "image";
      let imgData: string;
      let imgFormat: "PNG" | "JPEG";
      try {
        if (isImagePage) {
          imgFormat = "JPEG";
          imgData = canvas.toDataURL("image/jpeg", 0.92);
        } else {
          imgFormat = "PNG";
          imgData = canvas.toDataURL("image/png");
        }
      } catch {
        imgFormat = "JPEG";
        imgData = canvas.toDataURL("image/jpeg", quality);
      }

      if (i > 0) {
        if (isLandscape) {
          pdf.addPage([A4_HEIGHT, A4_WIDTH], "landscape");
        } else {
          pdf.addPage([A4_WIDTH, A4_HEIGHT], "portrait");
        }
      } else if (isLandscape) {
        pdf.internal.pageSize.width = A4_HEIGHT;
        pdf.internal.pageSize.height = A4_WIDTH;
      }

      if (isLandscape) {
        pdf.addImage(imgData, imgFormat, 0, 0, A4_HEIGHT, A4_WIDTH, undefined, "FAST");
      } else {
        pdf.addImage(imgData, imgFormat, 0, 0, A4_WIDTH, A4_HEIGHT, undefined, "FAST");
      }

      canvas.width = 0;
      canvas.height = 0;
      await sleep(20);
    }

    return pdf;
  } finally {
    root.unmount();
    if (document.body.contains(exportContainer)) {
      document.body.removeChild(exportContainer);
    }
  }
}

export async function exportBlocksToPdf(
  blocks: DocBlock[],
  opts: ExportOptions = {}
): Promise<void> {
  const filename = opts.filename || "مستند_رسمي.pdf";
  const pdf = await buildPdfFromBlocks(blocks, opts);
  const blob = pdf.output("blob");
  await saveOrDownloadBlob(blob, filename, "application/pdf");
}

export function buildDivisionBlocks(
  baseBlocks: DocBlock[],
  divisionGroup: DivisionGroup
): DocBlock[] {
  return baseBlocks.map((b) => {
    if (b.type === "participantsTable") {
      const data = b.data as ParticipantsTableBlockData;
      const originalIntro = data.intro || "كشف بأسماء الطلاب المشاركين في النشاط";
      const introWithoutOldDiv = originalIntro
        .replace(/\s*\(شعبة.*?\)/g, "")
        .replace(/\s*-\s*شعبة.*$/g, "")
        .trim();
      const updatedIntro = `${introWithoutOldDiv} (${divisionGroup.name})`;

      const newRows = divisionGroup.participants.map((p, idx) => ({
        ...p,
        index: idx + 1,
      }));

      return {
        ...b,
        data: {
          ...data,
          intro: updatedIntro,
          rows: newRows,
        },
      };
    }
    return JSON.parse(JSON.stringify(b)) as DocBlock;
  });
}

export async function exportSingleDivisionPdf(
  baseBlocks: DocBlock[],
  group: DivisionGroup,
  opts: ExportOptions & { prefix?: string } = {}
): Promise<void> {
  const divisionBlocks = buildDivisionBlocks(baseBlocks, group);
  const filename = opts.filename || getDivisionFilename(group.name, opts.prefix || "طلب_نشاط");
  const pdf = await buildPdfFromBlocks(divisionBlocks, { ...opts, filename });
  const blob = pdf.output("blob");
  await saveOrDownloadBlob(blob, filename, "application/pdf");
}

export async function exportAllDivisionsZip(
  baseBlocks: DocBlock[],
  groups: DivisionGroup[],
  opts: {
    prefix?: string;
    zipFilename?: string;
    onProgress?: (current: number, total: number, divName: string) => void;
  } = {}
): Promise<void> {
  const zip = new JSZip();
  const prefix = opts.prefix || "طلب_نشاط";

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    opts.onProgress?.(i + 1, groups.length, group.name);
    const divisionBlocks = buildDivisionBlocks(baseBlocks, group);
    const pdf = await buildPdfFromBlocks(divisionBlocks);
    const pdfBlob = pdf.output("blob");
    const filename = getDivisionFilename(group.name, prefix);
    zip.file(filename, pdfBlob);
  }

  const zipBlob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const zipName = opts.zipFilename || `طلبات_${safeDocFilename(prefix)}_حسب_الشعب.zip`;
  await saveOrDownloadBlob(zipBlob, zipName, "application/zip");
}

export async function exportAllDivisionsIndividually(
  baseBlocks: DocBlock[],
  groups: DivisionGroup[],
  opts: {
    prefix?: string;
    onProgress?: (current: number, total: number, divName: string) => void;
  } = {}
): Promise<void> {
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    opts.onProgress?.(i + 1, groups.length, group.name);
    await exportSingleDivisionPdf(baseBlocks, group, { prefix: opts.prefix });
    await sleep(600);
  }
}
