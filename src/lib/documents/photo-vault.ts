"use client";

import type { DocGalleryImage } from "@/lib/documents/types";

// ═══════════════════════════════════════════════════════════════
//  خزنة الصور المحلية على الجهاز (IndexedDB) + باك أب الترم الكامل (.zip)
//  • تحفظ صور تقارير الورش محليًا على جهازك (0 بايت على Supabase Storage!)
//  • تصدير ملف .zip واحد منظم لكل ورش وصور الترم لإرساله لتليجرام/درايف
//  • استدعاء نفس الـ .zip على أي جهاز لإرجاع كل صورة في مكانها بالضبط!
// ═══════════════════════════════════════════════════════════════

const DB_NAME = "eb_local_photo_vault_v1";
const STORE_NAME = "session_photos";

export interface VaultPhotoItem {
  id: string;
  sessionId: string;
  order: number;
  caption: string;
  width: number;
  height: number;
  fullPage: boolean;
  orientation: "landscape" | "portrait";
  naturalWidth: number;
  naturalHeight: number;
  dataUrl: string; // WebP/JPEG مضغوطة محليًا
  sizeBytes: number;
  updatedAt: string;
}

export interface VaultStats {
  sessionsCount: number;
  photosCount: number;
  totalBytes: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("التخزين المحلي غير متاح في هذا المتصفح"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("by_session", "sessionId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("تعذّر فتح الخزنة المحلية"));
  });
}

export async function saveSessionPhotosToVault(
  sessionId: string,
  images: DocGalleryImage[]
): Promise<void> {
  const localOnly = images.filter((img) => img.src.startsWith("data:"));
  const db = await openVaultDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  const idx = store.index("by_session");

  await new Promise<void>((resolve, reject) => {
    const getReq = idx.getAllKeys(sessionId);
    getReq.onsuccess = () => {
      for (const k of getReq.result) {
        store.delete(k);
      }
      resolve();
    };
    getReq.onerror = () => reject(getReq.error);
  });

  const now = new Date().toISOString();
  localOnly.forEach((img, i) => {
    const item: VaultPhotoItem = {
      id: `${sessionId}::${img.id}`,
      sessionId,
      order: i,
      caption: img.caption || "",
      width: img.width || 100,
      height: img.height || 180,
      fullPage: Boolean(img.fullPage),
      orientation: img.orientation === "portrait" ? "portrait" : "landscape",
      naturalWidth: img.naturalWidth ?? 1200,
      naturalHeight: img.naturalHeight ?? 800,
      dataUrl: img.src,
      sizeBytes: Math.round((img.src.length * 3) / 4),
      updatedAt: now,
    };
    store.put(item);
  });

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadSessionPhotosFromVault(sessionId: string): Promise<DocGalleryImage[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const idx = store.index("by_session");

    const rows = await new Promise<VaultPhotoItem[]>((resolve, reject) => {
      const req = idx.getAll(sessionId);
      req.onsuccess = () => resolve((req.result as VaultPhotoItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    return rows
      .sort((a, b) => a.order - b.order)
      .map((r) => ({
        id: r.id.includes("::") ? r.id.split("::")[1] : r.id,
        src: r.dataUrl,
        caption: r.caption || "",
        width: r.width || 100,
        height: r.height || 180,
        fullPage: Boolean(r.fullPage),
        orientation: r.orientation === "portrait" ? "portrait" : "landscape",
        naturalWidth: r.naturalWidth || 1200,
        naturalHeight: r.naturalHeight || 800,
        isLocalOnly: true,
      }));
  } catch {
    return [];
  }
}

export async function listAllVaultPhotos(): Promise<VaultPhotoItem[]> {
  try {
    const db = await openVaultDb();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const rows = await new Promise<VaultPhotoItem[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as VaultPhotoItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function getVaultStats(): Promise<VaultStats> {
  const rows = await listAllVaultPhotos();
  const sessions = new Set(rows.map((r) => r.sessionId));
  const totalBytes = rows.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
  return {
    sessionsCount: sessions.size,
    photosCount: rows.length,
    totalBytes,
  };
}

export async function clearVaultPhotos(): Promise<void> {
  const db = await openVaultDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  tx.objectStore(STORE_NAME).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function dataUrlToBase64(dataUrl: string): string {
  const idx = dataUrl.indexOf(",");
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export interface BackupManifest {
  version: 1;
  exportedAt: string;
  termName: string;
  academicYear?: string;
  sessionsCount: number;
  photosCount: number;
  photos: Array<{
    file: string;
    id: string;
    sessionId: string;
    order: number;
    caption: string;
    width: number;
    height: number;
    fullPage: boolean;
    orientation: "landscape" | "portrait";
    naturalWidth: number;
    naturalHeight: number;
    mime: string;
  }>;
}

/**
 * تصدير باك أب الترم كاملًا في ملف .zip واحد منظم بالورش والصور والبيانات
 */
export async function exportFullTermBackupZip(params: {
  termId?: string | null;
  termName: string;
  academicYear?: string;
}): Promise<{ filename: string; photosCount: number; sessionsCount: number }> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  const url = params.termId
    ? `/api/admin/terms/backup-data?termId=${encodeURIComponent(params.termId)}`
    : "/api/admin/terms/backup-data";
  const res = await fetch(url);
  if (!res.ok) throw new Error("تعذّر جلب بيانات الترم للنسخ الاحتياطي");
  const serverData = (await res.json()) as {
    ok: boolean;
    term?: { name: string; academicYear?: string };
    activities?: Array<{
      id: string;
      title: string;
      sessions: Array<{ id: string; title: string }>;
    }>;
  };

  const allVaultPhotos = await listAllVaultPhotos();
  const sessionIdsInTerm = new Set<string>();
  for (const a of serverData.activities || []) {
    for (const s of a.sessions || []) {
      sessionIdsInTerm.add(s.id);
    }
  }

  const selectedPhotos =
    params.termId && sessionIdsInTerm.size > 0
      ? allVaultPhotos.filter((p) => sessionIdsInTerm.has(p.sessionId))
      : allVaultPhotos;

  const manifestPhotos: BackupManifest["photos"] = [];
  selectedPhotos.forEach((p, idx) => {
    const isJpeg = p.dataUrl.startsWith("data:image/jpeg");
    const mime = isJpeg ? "image/jpeg" : "image/webp";
    const ext = isJpeg ? "jpg" : "webp";
    const safeName = `${String(p.order + 1).padStart(2, "0")}_${idx}.${ext}`;
    const filePath = `photos/${p.sessionId}/${safeName}`;
    zip.file(filePath, dataUrlToBase64(p.dataUrl), { base64: true });
    manifestPhotos.push({
      file: filePath,
      id: p.id.includes("::") ? p.id.split("::")[1] : p.id,
      sessionId: p.sessionId,
      order: p.order,
      caption: p.caption || "",
      width: p.width || 100,
      height: p.height || 180,
      fullPage: Boolean(p.fullPage),
      orientation: p.orientation === "portrait" ? "portrait" : "landscape",
      naturalWidth: p.naturalWidth || 1200,
      naturalHeight: p.naturalHeight || 800,
      mime,
    });
  });

  const manifest: BackupManifest = {
    version: 1,
    exportedAt: new Date().toISOString(),
    termName: params.termName || serverData.term?.name || "أرشيف المنصة",
    academicYear: params.academicYear || serverData.term?.academicYear,
    sessionsCount: sessionIdsInTerm.size,
    photosCount: manifestPhotos.length,
    photos: manifestPhotos,
  };

  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  zip.file("workshops-data.json", JSON.stringify(serverData, null, 2));

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Backup-${(params.termName || "Term").replace(/\s+/g, "-")}-${dateStamp}.zip`;

  const dlUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = dlUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);

  return {
    filename,
    photosCount: manifestPhotos.length,
    sessionsCount: sessionIdsInTerm.size,
  };
}

/**
 * استدعاء ملف باك أب .zip وإرجاع كل صورة تلقائيًا إلى ورشتها وتقريرها الأصلي بالضبط!
 */
export async function importFullTermBackupZip(
  file: File
): Promise<{ restoredPhotos: number; restoredSessions: number; termName: string }> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) {
    throw new Error("ملف النسخة الاحتياطية غير صالح (لا يحتوي على manifest.json)");
  }

  const manifest = JSON.parse(await manifestFile.async("string")) as BackupManifest;
  if (!Array.isArray(manifest.photos)) {
    throw new Error("ملف الفهرس داخل الباك أب تالف");
  }

  const bySession = new Map<string, DocGalleryImage[]>();
  let restoredPhotos = 0;

  for (const entry of manifest.photos) {
    const imgZipEntry = zip.file(entry.file);
    if (!imgZipEntry) continue;
    const base64 = await imgZipEntry.async("base64");
    const mime = entry.mime || "image/webp";
    const dataUrl = `data:${mime};base64,${base64}`;
    const list = bySession.get(entry.sessionId) || [];
    list.push({
      id: entry.id,
      src: dataUrl,
      caption: entry.caption || "",
      width: entry.width || 100,
      height: entry.height || 180,
      fullPage: Boolean(entry.fullPage),
      orientation: entry.orientation === "portrait" ? "portrait" : "landscape",
      naturalWidth: entry.naturalWidth || 1200,
      naturalHeight: entry.naturalHeight || 800,
      isLocalOnly: true,
    });
    bySession.set(entry.sessionId, list);
    restoredPhotos++;
  }

  for (const [sessionId, imgs] of bySession.entries()) {
    await saveSessionPhotosToVault(sessionId, imgs);
  }

  return {
    restoredPhotos,
    restoredSessions: bySession.size,
    termName: manifest.termName || "النسخة الاحتياطية",
  };
}
