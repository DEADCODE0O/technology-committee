"use client";

// ============= ExportPageRenderer =============
// Renders a SINGLE A4 page for PDF export and live preview.
// Covers: طلب إقامة نشاط (with division participant tables) & تقرير ورشة عمل (with full-page photos).

import { Calendar, MapPin } from "lucide-react";
import type {
  DocBlock,
  HeaderBlockData,
  TitleBlockData,
  ParagraphBlockData,
  ActivityListBlockData,
  ParticipantsTableBlockData,
  SignatureBlockData,
  FooterBlockData,
  ImageGalleryBlockData,
  DocGalleryImage,
  SectionTitleBlockData,
} from "@/lib/documents/types";
import {
  sanitizeRichHtml,
  effectiveOrientation,
  computeImageMm,
  IMAGE_PAGE_PADDING_MM,
  type ImageDims,
} from "@/lib/documents/html-utils";
import { OrnamentFrame, ScrollDivider } from "./ornament-frame";

const PAGE_PADDING_MM = 22;
const R = (html?: string): string => sanitizeRichHtml(html || "");

function isExternalUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

export interface PageMeasures {
  rowH: number;
  theadH: number;
  overheadH: number;
  introH: number;
  sigH: number;
  contentH: number;
  footerH: number;
  usableH: number;
  maxRows: number;
  blockHeights: Record<string, number>;
}

const MM = 96 / 25.4;
const DEFAULT_MEASURES: PageMeasures = {
  rowH: 7.2 * MM,
  theadH: 11 * MM,
  overheadH: 172 * MM,
  introH: 0,
  sigH: 26 * MM,
  contentH: 160 * MM,
  footerH: 13 * MM,
  usableH: (297 - PAGE_PADDING_MM * 2) * MM - 16 * MM,
  maxRows: 30,
  blockHeights: {},
};

export interface PageSpec {
  type: "content" | "image" | "measure";
  blocks?: DocBlock[];
  tableData?: ParticipantsTableBlockData;
  tableZoom?: number;
  rowStart?: number;
  rowEnd?: number;
  showTableIntro?: boolean;
  image?: DocGalleryImage;
  dims?: ImageDims;
  isLandscape?: boolean;
  pageNumber: number;
  totalPages: number;
  footer?: DocBlock<FooterBlockData>;
  signatureBlock?: DocBlock<SignatureBlockData>;
  sigMode?: "pinned" | "dedicated";
}

export function buildPages(
  blocks: DocBlock[],
  measures?: PageMeasures,
  imageDims?: Record<string, ImageDims>
): PageSpec[] {
  const m = measures || DEFAULT_MEASURES;
  const footerBlock = blocks.find((b) => b.type === "footer") as DocBlock<FooterBlockData> | undefined;
  const galleryBlock = blocks.find((b) => b.type === "imageGallery" && b.visible) as
    | DocBlock<ImageGalleryBlockData>
    | undefined;
  const tableBlock = blocks.find((b) => b.type === "participantsTable" && b.visible) as
    | DocBlock<ParticipantsTableBlockData>
    | undefined;
  const signatureBlock = blocks.find((b) => b.type === "signature" && b.visible) as
    | DocBlock<SignatureBlockData>
    | undefined;

  const contentBlocks = blocks.filter(
    (b) =>
      b.type !== "footer" &&
      b.type !== "imageGallery" &&
      b.type !== "signature" &&
      b.type !== "participantsTable" &&
      b.visible
  );

  const galleryImages = galleryBlock?.data.images || [];
  const tableData = tableBlock?.data;
  const totalRows = tableData?.rows.length || 0;
  const usable = m.usableH;

  interface Draft {
    blocks: DocBlock[];
    height: number;
    table?: { start: number; end: number; showIntro: boolean; withSigs: boolean };
    sigMode?: "pinned" | "dedicated";
  }

  const drafts: Draft[] = [];
  let cur: Draft = { blocks: [], height: 0 };

  const pushDraft = () => {
    if (cur.blocks.length > 0 || cur.table || cur.sigMode) {
      drafts.push(cur);
      cur = { blocks: [], height: 0 };
    }
  };

  const pageHasContent = (d: Draft) => d.blocks.length > 0 || !!d.table;

  // 1) Pack content blocks atomically
  for (const b of contentBlocks) {
    const defaultBlockH =
      b.type === "header"
        ? 115
        : b.type === "title"
          ? 72
          : b.type === "paragraph"
            ? 46
            : b.type === "sectionTitle"
              ? 36
              : 96;
    const h = m.blockHeights?.[b.id] ?? defaultBlockH;
    if (cur.height + h > usable && pageHasContent(cur)) {
      pushDraft();
    }
    cur.blocks.push(b);
    cur.height += h;
  }

  // 2) Participants table chunks (max 30 rows/page, repeated thead)
  let sigsPlaced = false;
  if (tableData && totalRows > 0) {
    const introH = m.introH || 0;
    const rowsFirstFit = Math.max(
      1,
      Math.min(m.maxRows, Math.floor((usable - cur.height - m.theadH - introH) / m.rowH))
    );
    const rowsFirstWithSig = Math.max(
      1,
      Math.min(m.maxRows, Math.floor((usable - cur.height - m.theadH - introH - m.sigH) / m.rowH))
    );
    const rowsPerPage = Math.max(
      1,
      Math.min(m.maxRows, Math.floor((usable - m.theadH) / m.rowH))
    );
    const rowsLastWithSig = Math.max(
      1,
      Math.min(rowsPerPage, Math.floor((usable - m.theadH - m.sigH) / m.rowH))
    );

    if (totalRows <= rowsFirstWithSig) {
      cur.table = { start: 0, end: totalRows, showIntro: true, withSigs: true };
      sigsPlaced = true;
      cur.height += introH + m.theadH + totalRows * m.rowH;
    } else if (totalRows <= rowsFirstFit) {
      cur.table = { start: 0, end: totalRows, showIntro: true, withSigs: false };
      cur.height += introH + m.theadH + totalRows * m.rowH;
    } else {
      cur.table = { start: 0, end: rowsFirstFit, showIntro: true, withSigs: false };
      cur.height += introH + m.theadH + rowsFirstFit * m.rowH;
      let start = rowsFirstFit;
      while (start < totalRows) {
        const remaining = totalRows - start;
        if (remaining <= rowsLastWithSig) {
          pushDraft();
          cur.table = { start, end: totalRows, showIntro: false, withSigs: true };
          sigsPlaced = true;
          cur.height = m.theadH + remaining * m.rowH;
          start = totalRows;
          break;
        }
        const take = Math.min(rowsPerPage, remaining);
        pushDraft();
        cur.table = { start, end: start + take, showIntro: false, withSigs: false };
        cur.height = m.theadH + take * m.rowH;
        start += take;
      }
    }
  }

  // 3) Signatures
  if (signatureBlock && !sigsPlaced) {
    if (pageHasContent(cur) && cur.height + m.sigH <= usable) {
      cur.sigMode = "pinned";
    } else {
      pushDraft();
      cur.sigMode = "dedicated";
    }
  }
  pushDraft();

  // 4) Map drafts -> PageSpec[]
  const totalPages = drafts.length + galleryImages.length;
  const pages: PageSpec[] = [];

  drafts.forEach((d, i) => {
    const carrySigs = d.sigMode === "dedicated" || d.sigMode === "pinned" || !!d.table?.withSigs;
    pages.push({
      type: "content",
      blocks: d.blocks,
      tableData: d.table ? tableData : undefined,
      tableZoom: tableBlock?.zoom && tableBlock.zoom !== 1 ? tableBlock.zoom : undefined,
      rowStart: d.table?.start,
      rowEnd: d.table?.end,
      showTableIntro: d.table?.showIntro || false,
      pageNumber: i + 1,
      totalPages,
      footer: footerBlock,
      signatureBlock: carrySigs ? signatureBlock : undefined,
      sigMode: d.sigMode,
    });
  });

  // 5) Full-page report photos (auto portrait/landscape orientation)
  galleryImages.forEach((img) => {
    const d =
      imageDims?.[img.id] ||
      (img.naturalWidth && img.naturalHeight
        ? { w: img.naturalWidth, h: img.naturalHeight }
        : undefined);
    pages.push({
      type: "image",
      image: img,
      dims: d,
      isLandscape: effectiveOrientation(img, d) === "landscape",
      pageNumber: pages.length + 1,
      totalPages,
      footer: footerBlock,
    });
  });

  return pages;
}

export function ExportPageRenderer({ page }: { page: PageSpec }) {
  const isLandscape = page.isLandscape;
  const isMeasure = page.type === "measure";

  return (
    <div
      className="export-page"
      dir="rtl"
      style={{
        width: isLandscape ? "297mm" : "210mm",
        height: isMeasure ? "auto" : isLandscape ? "210mm" : "297mm",
        background: "#FFFFFF",
        position: "relative",
        overflow: isMeasure ? "visible" : "hidden",
        fontFamily: '"Cairo", "Cairo Fallback", Cairo, system-ui, sans-serif',
        color: "#0D1117",
      }}
    >
      {!isMeasure && (
        <div className="pdf-frame">
          <OrnamentFrame isLandscape={isLandscape} />
        </div>
      )}

      <div
        className="flex flex-col"
        data-content-box="true"
        style={{
          padding: page.type === "image" ? `${IMAGE_PAGE_PADDING_MM}mm` : `${PAGE_PADDING_MM}mm`,
          height: isMeasure ? "auto" : "100%",
          position: "relative",
          zIndex: 5,
          boxSizing: "border-box",
          overflow: isMeasure ? "visible" : "hidden",
        }}
      >
        <div
          className="flex-1"
          style={{
            overflow: isMeasure ? "visible" : "hidden",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {(page.type === "content" || page.type === "measure") && (
            <>
              {(page.blocks || []).map((block, idx) => (
                <BlockView key={`blk-${block.id}-${idx}`} block={block} />
              ))}
              {page.tableData && (
                <div style={{ zoom: page.tableZoom, width: "100%" }}>
                  <TableChunk
                    data={page.tableData}
                    start={page.rowStart || 0}
                    end={page.rowEnd ?? page.tableData.rows.length}
                    showIntro={page.showTableIntro || false}
                  />
                </div>
              )}
              {page.signatureBlock &&
                (page.sigMode === "dedicated" ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      height: "100%",
                      paddingBottom: "14mm",
                    }}
                  >
                    <SignatureView data={page.signatureBlock.data as SignatureBlockData} />
                  </div>
                ) : page.sigMode === "pinned" ? (
                  <div
                    style={{
                      flex: "1 1 auto",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "flex-end",
                      minHeight: 0,
                    }}
                  >
                    <SignatureView data={page.signatureBlock.data as SignatureBlockData} />
                  </div>
                ) : (
                  <SignatureView data={page.signatureBlock.data as SignatureBlockData} />
                ))}
            </>
          )}
          {page.type === "image" && page.image && (
            <FullPageImageView image={page.image} isLandscape={isLandscape || false} dims={page.dims} />
          )}
        </div>

        {page.footer && (
          <div data-footer-measure="true" style={{ marginTop: "4mm", paddingTop: "2mm" }}>
            <div style={{ marginBottom: "6px" }}>
              <div style={{ height: "2px", background: "#0D1117", marginBottom: "3px" }} />
              <div style={{ height: "1.2px", background: "#D4AF37" }} />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "9pt",
                color: "#334155",
              }}
            >
              <div
                className="rich-text-content"
                style={{ wordBreak: "break-word", overflowWrap: "break-word" }}
                dangerouslySetInnerHTML={{ __html: R((page.footer.data as FooterBlockData).leftText) }}
              />
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "2px 10px",
                  borderRadius: "999px",
                  fontSize: "9pt",
                  fontWeight: "bold",
                  color: "#0D1117",
                  background: "#FFFFFF",
                  border: "1.5px solid #D4AF37",
                  fontFamily: '"Cairo", "Cairo Fallback", Cairo, sans-serif',
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  marginLeft: "8px",
                }}
              >
                {page.pageNumber}
                <span style={{ color: "#D4AF37", fontSize: "8pt" }}>/</span>
                {page.totalPages}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Block Renderers =====

function BlockView({ block }: { block: DocBlock }) {
  const zoom = block.zoom && block.zoom !== 1 ? block.zoom : undefined;
  const inner = (() => {
    if (block.type === "header") return <HeaderView data={block.data as HeaderBlockData} />;
    if (block.type === "title") return <TitleView data={block.data as TitleBlockData} />;
    if (block.type === "paragraph") return <ParagraphView data={block.data as ParagraphBlockData} />;
    if (block.type === "activityList") return <ActivityListView data={block.data as ActivityListBlockData} />;
    if (block.type === "signature") return <SignatureView data={block.data as SignatureBlockData} />;
    if (block.type === "sectionTitle") return <SectionTitleView data={block.data as SectionTitleBlockData} />;
    return null;
  })();
  if (inner == null) return null;
  return (
    <div data-block-measure={block.id} style={{ flexShrink: 0, zoom }}>
      {inner}
    </div>
  );
}

function SectionTitleView({ data }: { data: SectionTitleBlockData }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        marginBottom: "14px",
        minWidth: 0,
      }}
    >
      <div
        style={{
          width: "5px",
          height: "26px",
          flexShrink: 0,
          background:
            "linear-gradient(180deg, #7A4E0B 0%, #B8860B 20%, #FFF6BF 50%, #D4AF37 80%, #7A4E0B 100%)",
          borderRadius: "3px",
          boxShadow: "0 1px 4px rgba(122, 78, 11, 0.3)",
        }}
      />
      <span
        aria-hidden
        style={{
          color: "#D4AF37",
          fontSize: "11pt",
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        ◆
      </span>
      <h2
        className="text-[16pt] font-extrabold rich-text-content"
        style={{
          color: "#0D1117",
          wordBreak: "break-word",
          overflowWrap: "break-word",
          flexShrink: 0,
        }}
        dangerouslySetInnerHTML={{ __html: R(data.title) }}
      />
      <div
        style={{
          flex: "1 1 0",
          height: "2.5px",
          minWidth: "15px",
          background:
            "linear-gradient(to left, transparent 0%, rgba(212, 175, 55, 0.2) 20%, #D4AF37 60%, #FFF6BF 85%, #D4AF37 100%)",
          borderRadius: "2px",
          marginRight: "6px",
        }}
      />
      <span
        aria-hidden
        style={{
          color: "#D4AF37",
          fontSize: "7pt",
          lineHeight: 1,
          flexShrink: 0,
          marginRight: "2px",
        }}
      >
        ◆
      </span>
    </div>
  );
}

function HeaderView({ data }: { data: HeaderBlockData }) {
  return (
    <header style={{ display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "20px",
          paddingBottom: "12px",
        }}
      >
        <div style={{ flex: "1 1 0", textAlign: "right", minWidth: 0 }}>
          <div
            className="text-[18pt] font-extrabold rich-text-content"
            style={{
              color: "#0D1117",
              wordBreak: "break-word",
              overflowWrap: "break-word",
              lineHeight: "1.25",
            }}
            dangerouslySetInnerHTML={{ __html: R(data.institute) }}
          />
          <div
            className="text-[13.5pt] font-bold mt-1 rich-text-content"
            style={{
              color: "#1A1F2B",
              wordBreak: "break-word",
              overflowWrap: "break-word",
              lineHeight: "1.25",
            }}
            dangerouslySetInnerHTML={{ __html: R(data.department) }}
          />
          <div style={{ marginTop: "6px" }}>
            <span
              className="inline-flex items-center rich-text-content"
              style={{
                gap: "6px",
                padding: "3px 12px",
                borderRadius: "999px",
                fontSize: "10.5pt",
                fontWeight: 700,
                color: "#F5C542",
                background: "linear-gradient(135deg, #0D1117 0%, #1A202C 100%)",
                border: "1.5px solid #D4AF37",
                boxShadow: "0 2px 6px rgba(13, 17, 23, 0.15)",
              }}
            >
              <span
                aria-hidden
                style={{
                  color: "#F5C542",
                  fontSize: "8.5pt",
                  lineHeight: 1,
                  flexShrink: 0,
                }}
              >
                ◆
              </span>
              <span dangerouslySetInnerHTML={{ __html: R(data.committee) }} />
            </span>
          </div>
        </div>
        {data.logoSrc && (
          <img
            src={data.logoSrc}
            alt="logo"
            crossOrigin={isExternalUrl(data.logoSrc) ? "anonymous" : undefined}
            style={{
              width: `${data.logoWidth}px`,
              height: `${data.logoWidth}px`,
              flexShrink: 0,
              objectFit: "contain",
            }}
          />
        )}
      </div>
      <div style={{ marginBottom: "8px" }}>
        <div
          style={{
            height: "2.5px",
            background:
              "linear-gradient(90deg, #7A4E0B 0%, #B8860B 20%, #FFF6BF 50%, #D4AF37 80%, #7A4E0B 100%)",
            marginBottom: "3px",
          }}
        />
        <div style={{ height: "2px", background: "#0D1117" }} />
      </div>
    </header>
  );
}

function TitleWingView({ flip = false }: { flip?: boolean }) {
  return (
    <div
      aria-hidden
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        gap: "4px",
        transform: flip ? "scaleX(-1)" : undefined,
      }}
    >
      <div
        style={{
          width: "28px",
          height: "2px",
          background: "linear-gradient(to right, transparent, #D4AF37)",
        }}
      />
      <span style={{ color: "#D4AF37", fontSize: "11pt", lineHeight: 1 }}>◆</span>
      <div
        style={{
          width: "10px",
          height: "2px",
          background: "#D4AF37",
        }}
      />
    </div>
  );
}

function TitleView({ data }: { data: TitleBlockData }) {
  return (
    <section
      className="flex flex-col items-center justify-center"
      style={{ paddingTop: "2.5mm", paddingBottom: "0.5mm" }}
    >
      {data.pretitle && (
        <div
          className="text-[11.5pt] font-bold mb-2 rich-text-content"
          style={{ color: "#475569" }}
          dangerouslySetInnerHTML={{ __html: R(data.pretitle) }}
        />
      )}
      {data.title && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            maxWidth: "100%",
          }}
        >
          <TitleWingView />
          <div
            style={{
              position: "relative",
              background: "#FFFFFF",
              borderRadius: "6px",
              boxShadow: "0 3px 12px rgba(13, 17, 23, 0.06), 0 0 0 1px rgba(212, 175, 55, 0.35)",
              margin: "0 10px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "3.5px",
                background:
                  "linear-gradient(90deg, #7A4E0B 0%, #B8860B 20%, #FFF6BF 50%, #D4AF37 80%, #7A4E0B 100%)",
              }}
            />
            <h1
              className="text-[28pt] font-bold text-center rich-text-content"
              style={{
                fontFamily: data.useSerifTitle
                  ? '"Amiri", "Amiri Fallback", Amiri, serif'
                  : '"Cairo", "Cairo Fallback", Cairo, sans-serif',
                color: "#0D1117",
                padding: "8px 32px 10px",
                lineHeight: "1.35",
                wordBreak: "break-word",
                overflowWrap: "break-word",
                maxWidth: "100%",
                boxSizing: "border-box",
              }}
              dangerouslySetInnerHTML={{ __html: R(data.title) }}
            />
            <div
              style={{
                height: "3.5px",
                background:
                  "linear-gradient(90deg, #7A4E0B 0%, #B8860B 20%, #FFF6BF 50%, #D4AF37 80%, #7A4E0B 100%)",
              }}
            />
          </div>
          <TitleWingView flip />
        </div>
      )}
      <div style={{ marginTop: "2mm", marginBottom: "0.5mm" }}>
        <ScrollDivider widthMm={64} />
      </div>
      {data.subtitle && (
        <div
          className="text-[11.5pt] font-semibold mb-2 mt-1 rich-text-content"
          style={{
            color: "#475569",
            wordBreak: "break-word",
            overflowWrap: "break-word",
            maxWidth: "100%",
            textAlign: "center",
            lineHeight: "1.5",
          }}
          dangerouslySetInnerHTML={{ __html: R(data.subtitle) }}
        />
      )}
      {data.year && (
        <div
          className="text-[16pt] font-bold inline-flex items-center gap-3 rich-text-content"
          style={{
            color: "#0D1117",
            background: "#FFFFFF",
            border: "1.5px solid #D4AF37",
            borderRadius: "999px",
            padding: "5px 26px",
            boxShadow: "0 2px 6px rgba(212, 175, 55, 0.18)",
            lineHeight: "1.4",
            marginTop: "6px",
          }}
        >
          <span style={{ color: "#D4AF37", fontSize: "9pt", lineHeight: 1 }} aria-hidden>
            ◆
          </span>
          <span dangerouslySetInnerHTML={{ __html: R(data.year) }} />
          <span style={{ color: "#D4AF37", fontSize: "9pt", lineHeight: 1 }} aria-hidden>
            ◆
          </span>
        </div>
      )}
    </section>
  );
}

function ParagraphView({ data }: { data: ParagraphBlockData }) {
  const vs =
    data.variant === "intro"
      ? { size: "11pt", color: "#1A1F2B" }
      : data.variant === "note"
        ? { size: "10pt", color: "#64748B" }
        : { size: "11pt", color: "#0D1117" };
  return (
    <div
      className="rich-text-content"
      style={{
        fontSize: vs.size,
        color: vs.color,
        textAlign: data.align === "center" ? "center" : data.align === "justify" ? "justify" : "right",
        lineHeight: "1.625",
        marginBottom: "10px",
        wordBreak: "break-word",
        overflowWrap: "break-word",
        maxWidth: "100%",
      }}
      dangerouslySetInnerHTML={{ __html: R(data.text) }}
    />
  );
}

function ActivityListView({ data }: { data: ActivityListBlockData }) {
  return (
    <section className="mb-2">
      {data.intro && (
        <p
          className="text-[11.5pt] mb-3 text-right font-medium rich-text-content"
          style={{ color: "#0D1117" }}
          dangerouslySetInnerHTML={{ __html: R(data.intro) }}
        />
      )}
      <div className="space-y-2">
        {data.items.map((item, idx) => (
          <div
            key={item.id}
            className="flex items-stretch rounded-lg overflow-hidden"
            style={{
              border: "1.5px solid #CBD5E1",
              borderRight: "4px solid #D4AF37",
              background: "#FFFFFF",
              boxShadow: "0 1px 3px rgba(13,17,23,0.06)",
            }}
          >
            <div className="flex items-center justify-center px-3" style={{ background: "#0D1117" }}>
              <span className="font-bold text-[14pt]" style={{ color: "#F5C542" }}>
                {idx + 1}
              </span>
            </div>
            <div className="flex-1 p-3" style={{ minWidth: 0 }}>
              <div
                className="text-[12pt] font-bold mb-1 rich-text-content"
                style={{ color: "#0D1117", wordBreak: "break-word", overflowWrap: "break-word" }}
                dangerouslySetInnerHTML={{ __html: R(item.text) }}
              />
              <div className="flex items-center gap-2 flex-wrap">
                {item.day && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10pt] font-medium"
                    style={{ background: "#F8FAFC", color: "#0D1117", border: "1px solid #CBD5E1" }}
                  >
                    <MapPin className="w-3 h-3" style={{ color: "#D4AF37" }} />
                    <span className="rich-text-content" dangerouslySetInnerHTML={{ __html: R(item.day) }} />
                  </span>
                )}
                {item.date && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10pt] font-bold"
                    style={{ background: "#0D1117", color: "#F5C542" }}
                  >
                    <Calendar className="w-3 h-3" style={{ color: "#F5C542" }} />
                    <span className="rich-text-content" dangerouslySetInnerHTML={{ __html: R(item.date) }} />
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SignatureView({ data }: { data: SignatureBlockData }) {
  return (
    <section data-sig-measure="true" style={{ marginTop: "6px", flexShrink: 0 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "20px",
          width: "100%",
        }}
      >
        {(["right", "left"] as const).map((side) => (
          <div
            key={side}
            style={{
              border: "1.5px solid #D4AF37",
              background: "#FFFFFF",
              borderRadius: "6px",
              overflow: "hidden",
              boxShadow: "0 1px 3px rgba(13,17,23,0.06)",
            }}
          >
            <div
              style={{
                padding: "6px 12px",
                textAlign: "center",
                background: "#0D1117",
                borderBottom: "1.5px solid #D4AF37",
              }}
            >
              <div
                className="text-[10pt] font-bold rich-text-content"
                style={{
                  color: "#F5C542",
                  wordBreak: "break-word",
                  overflowWrap: "break-word",
                  lineHeight: "1.5",
                  padding: "1px 4px",
                }}
                dangerouslySetInnerHTML={{ __html: R(data[side].role) }}
              />
            </div>
            <div
              style={{
                padding: "6px 14px",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                minHeight: "22mm",
                background: "#FFFFFF",
              }}
            >
              <div
                className="text-[11pt] font-bold rich-text-content"
                style={{
                  color: "#0D1117",
                  wordBreak: "break-word",
                  overflowWrap: "break-word",
                  lineHeight: "1.3",
                  marginTop: "2px",
                  flexShrink: 0,
                }}
                dangerouslySetInnerHTML={{ __html: R(data[side].name) }}
              />
              <div
                style={{
                  flex: "1 1 auto",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: "11mm",
                }}
              >
                <div
                  style={{
                    borderTop: "1.5px solid #0D1117",
                    width: "72%",
                  }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function TableChunk({
  data,
  start,
  end,
  showIntro,
}: {
  data: ParticipantsTableBlockData;
  start: number;
  end: number;
  showIntro: boolean;
}) {
  const rows = data.rows.slice(start, end);
  const cols = data.columns;

  const DEFAULT_LABELS: Record<string, string> = {
    index: "م",
    name: "الاسم",
    grade: "الفرقة",
    division: "الشعبة",
  };
  const DEFAULT_WIDTHS: Record<string, string> = {
    index: "8%",
    name: "52%",
    grade: "20%",
    division: "20%",
  };

  const fieldForKey = (key: string): keyof (typeof rows)[number] | null => {
    if (key === "index") return null;
    if (key === "name") return "name";
    if (key === "grade") return "grade";
    if (key === "division") return "division";
    return null;
  };

  return (
    <section style={{ flexShrink: 0, marginTop: "8px", marginBottom: "12px" }}>
      {showIntro && data.intro && (
        <p
          data-intro-measure="true"
          className="text-[11pt] mb-2 text-right rich-text-content"
          style={{ color: "#334155" }}
          dangerouslySetInnerHTML={{ __html: R(data.intro) }}
        />
      )}
      <div
        style={{
          borderRadius: "6px",
          overflow: "hidden",
          border: "1.5px solid #0D1117",
          boxShadow: "0 1px 3px rgba(13,17,23,0.08)",
          width: "100%",
          maxWidth: "100%",
          background: "#FFFFFF",
        }}
      >
        <table
          className="w-full border-collapse"
          dir="rtl"
          style={{ tableLayout: "fixed", width: "100%", background: "#FFFFFF" }}
        >
          <thead>
            <tr>
              {cols.map((col, colIdx) => {
                const isFirst = colIdx === 0;
                const isLast = colIdx === cols.length - 1;
                const label = col.label || DEFAULT_LABELS[col.key] || "";
                const width = col.width || DEFAULT_WIDTHS[col.key] || "auto";
                return (
                  <th
                    key={`exp-col-${colIdx}-${col.key}`}
                    className="text-[12pt] font-bold text-center rich-text-content"
                    style={{
                      background: isFirst ? "#0D1117" : "#1A1F2B",
                      color: "#FFFFFF",
                      borderBottom: "3.5px solid #D4AF37",
                      borderLeft: !isLast ? "1px solid rgba(255,255,255,0.15)" : undefined,
                      width,
                      padding: "6px 8px",
                    }}
                    dangerouslySetInnerHTML={{ __html: R(label) }}
                  />
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const globalIdx = start + idx;
              const bg = globalIdx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
              const isLastRow = idx === rows.length - 1;
              return (
                <tr key={row.id} style={{ minHeight: "7.8mm" }}>
                  {cols.map((col, colIdx) => {
                    const isLast = colIdx === cols.length - 1;
                    if (col.key === "index") {
                      return (
                        <td
                          key={`exp-cell-${row.id}-${colIdx}`}
                          className="text-center text-[12pt] font-bold"
                          style={{
                            background: bg,
                            borderRight: "3.5px solid #D4AF37",
                            borderTop: "1px solid #CBD5E1",
                            borderLeft: "1px solid #CBD5E1",
                            borderBottom: "1px solid #CBD5E1",
                            color: "#0D1117",
                            fontWeight: 700,
                            fontSize: "12pt",
                            padding: "3px 8px",
                            borderBottomLeftRadius: isLastRow ? "6px" : "0",
                          }}
                        >
                          {globalIdx + 1}
                        </td>
                      );
                    }
                    const fieldKey = fieldForKey(col.key);
                    const cellValue = fieldKey ? String(row[fieldKey] ?? "") : "";
                    const isTextCol = col.key === "name";
                    return (
                      <td
                        key={`exp-cell-${row.id}-${colIdx}`}
                        className={`rich-text-content ${isTextCol ? "text-right" : "text-center"}`}
                        style={{
                          background: bg,
                          color: "#0D1117",
                          fontWeight: 700,
                          fontSize: "12pt",
                          borderTop: "1px solid #CBD5E1",
                          borderLeft: !isLast ? "1px solid #CBD5E1" : undefined,
                          borderBottom: "1px solid #CBD5E1",
                          wordBreak: "break-word",
                          overflowWrap: "break-word",
                          overflow: "hidden",
                          padding: "3px 8px",
                          lineHeight: "1.4",
                          borderBottomRightRadius: isLastRow && isLast ? "6px" : "0",
                        }}
                        dangerouslySetInnerHTML={{ __html: R(cellValue) }}
                      />
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FullPageImageView({
  image,
  isLandscape,
  dims,
}: {
  image: DocGalleryImage;
  isLandscape: boolean;
  dims?: ImageDims;
}) {
  const size = dims ? computeImageMm(dims, isLandscape, !!image.caption) : null;

  return (
    <div className="flex flex-col w-full h-full items-center justify-center" style={{ padding: "2mm" }}>
      <div
        className="flex items-center justify-center"
        style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #CBD5E1",
          padding: "3mm",
          maxWidth: "100%",
          maxHeight: "100%",
          overflow: "hidden",
          boxSizing: "border-box",
        }}
      >
        <img
          src={image.src}
          alt={image.caption || ""}
          crossOrigin={isExternalUrl(image.src) ? "anonymous" : undefined}
          style={
            size
              ? {
                  width: `${size.widthMm}mm`,
                  height: `${size.heightMm}mm`,
                  objectFit: "contain",
                  display: "block",
                  borderRadius: "6px",
                }
              : {
                  maxWidth: "100%",
                  maxHeight: "100%",
                  width: "auto",
                  height: "auto",
                  objectFit: "contain",
                  display: "block",
                  borderRadius: "6px",
                }
          }
        />
      </div>
      {image.caption && (
        <div className="mt-2 text-center text-[11pt]" style={{ color: "#334155", maxWidth: "90%" }}>
          {image.caption}
        </div>
      )}
    </div>
  );
}
