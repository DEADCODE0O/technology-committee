"use client";

import { useState, useTransition } from "react";
import {
  Bot,
  Check,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  rotateAutomationApiKeyAction,
  revokeAutomationApiKeyAction,
} from "@/actions/automation";
import type { AutomationKeyMeta } from "@/lib/automation/api-auth";

const MCP_TOOLS = [
  { name: "create_workshop_quick", desc: "إنشاء ورشة + جلسة + رابط تسجيل مستقل فورًا" },
  { name: "list_workshops", desc: "جلب قائمة الورش والجلسات والتقارير المعلقة" },
  { name: "create_session", desc: "إضافة محاضرة أو موعد داخل نشاط قائم" },
  { name: "register_participants", desc: "تسجيل مشارك أو مجموعة مشاركين في جلسة" },
  { name: "get_session_participants_by_division", desc: "جلب المشاركين مقسّمين حسب الشُّعب الأربع" },
  { name: "update_session_report", desc: "تحديث بيانات طلب النشاط أو تقرير الورشة" },
  { name: "get_platform_stats", desc: "ملخص إحصائي فوري للمنصة والتقارير المطلوبة" },
];

export function AutomationMcpCard({
  initialMeta,
  canManage,
  baseUrl,
}: {
  initialMeta: AutomationKeyMeta;
  canManage: boolean;
  baseUrl: string;
}) {
  const [meta, setMeta] = useState<AutomationKeyMeta>(initialMeta);
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const origin = baseUrl.replace(/\/+$/, "");
  const mcpUrl = `${origin}/api/mcp`;
  const displayToken = freshKey || "YOUR_API_KEY_HERE";

  const mcpJsonConfig = JSON.stringify(
    {
      mcpServers: {
        "end-and-beginning": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${displayToken}`,
          },
        },
      },
    },
    null,
    2
  );

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
  }

  function handleRotate() {
    if (
      meta.active &&
      !window.confirm("توليد مفتاح جديد سيُوقف المفتاح القديم فورًا. هل تريد المتابعة؟")
    ) {
      return;
    }
    setError(null);
    start(async () => {
      const res = await rotateAutomationApiKeyAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFreshKey(res.apiKey);
      setMeta(res.meta);
    });
  }

  function handleRevoke() {
    if (!window.confirm("سيتم تعطيل جميع النماذج والأدوات المرتبطة بالمفتاح الحالي فورًا. متأكد؟")) {
      return;
    }
    setError(null);
    start(async () => {
      const res = await revokeAutomationApiKeyAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFreshKey(null);
      setMeta({ active: false });
    });
  }

  return (
    <section className="rounded-3xl border border-violet-500/25 bg-card p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-foreground">
                ربط الذكاء الاصطناعي والأتمتة (MCP Server &amp; REST API)
              </h2>
              <p className="text-xs text-muted-foreground">
                اربط أي نموذج ذكاء اصطناعي (Antigravity، Claude، Cursor، n8n) لإنشاء الورش وتسجيل المشاركين وتحديث التقارير تلقائيًا
              </p>
            </div>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold ${
            meta.active
              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border border-border bg-muted/50 text-muted-foreground"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              meta.active ? "bg-emerald-500" : "bg-muted-foreground/50"
            }`}
          />
          {meta.active ? "مفعّل وجاهز للربط" : "غير مفعّل بعد"}
        </span>
      </div>

      {/* حالة المفتاح والأزرار */}
      <div className="rounded-2xl border border-border bg-muted/35 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="h-4 w-4 shrink-0 text-gold-deep dark:text-gold-light" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-foreground">
                مفتاح الربط الآمن (Bearer API Key)
              </p>
              <p className="text-[11px] text-muted-foreground" dir="ltr">
                {meta.active
                  ? `${meta.prefix}${meta.createdAt ? ` · أُنشئ ${new Date(meta.createdAt).toLocaleDateString("ar-EG")}` : ""}`
                  : "لا يوجد مفتاح نشط — ولّد مفتاحًا لتفعيل /api/mcp و /api/v1/*"}
              </p>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={handleRotate}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-l from-gold to-gold-light px-3.5 text-xs font-extrabold text-night shadow-xs hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {pending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {meta.active ? "تدوير المفتاح" : "توليد مفتاح ربط"}
              </button>
              {meta.active && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleRevoke}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 text-xs font-extrabold text-red-700 dark:text-red-300 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  إلغاء
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {/* عرض المفتاح الجديد مرة واحدة فقط */}
        {freshKey && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>انسخ هذا المفتاح الآن — لن يُعرض كاملًا مرة أخرى لأمانك (يُحفظ مُشفّرًا بـ SHA-256)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code
                dir="ltr"
                className="flex-1 min-w-[200px] truncate rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-bold text-foreground select-all"
              >
                {freshKey}
              </code>
              <button
                type="button"
                onClick={() => copyText("key", freshKey)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                {copiedId === "key" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedId === "key" ? "تم النسخ" : "نسخ المفتاح"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* إعداد MCP الجاهز للنسخ */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
            <Terminal className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <span>إعداد خادم MCP الجاهز (Streamable HTTP JSON-RPC 2.0)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyText("url", mcpUrl)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-foreground hover:border-violet-500/40 cursor-pointer"
            >
              {copiedId === "url" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              نسخ رابط MCP
            </button>
            <button
              type="button"
              onClick={() => copyText("json", mcpJsonConfig)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/10 px-2.5 text-[11px] font-extrabold text-violet-700 dark:text-violet-200 hover:bg-violet-500/20 cursor-pointer"
            >
              {copiedId === "json" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === "json" ? "تم النسخ" : "نسخ JSON"}
            </button>
          </div>
        </div>
        <pre
          dir="ltr"
          className="overflow-x-auto rounded-2xl border border-border bg-muted/50 p-3.5 font-mono text-[11px] leading-relaxed text-foreground"
        >
          {mcpJsonConfig}
        </pre>
      </div>

      {/* الأدوات المتاحة للذكاء الاصطناعي + REST Endpoints */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-muted/25 p-3.5 space-y-2">
          <p className="text-xs font-extrabold text-foreground">
            أدوات MCP المتاحة للنموذج ({MCP_TOOLS.length})
          </p>
          <ul className="space-y-1.5 text-[11px]">
            {MCP_TOOLS.map((t) => (
              <li key={t.name} className="flex flex-col gap-0.5">
                <code dir="ltr" className="w-fit rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                  {t.name}
                </code>
                <span className="text-muted-foreground">{t.desc}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-border bg-muted/25 p-3.5 space-y-2">
          <p className="text-xs font-extrabold text-foreground">
            نقاط REST API المباشرة (لـ n8n / Zapier / Scripts)
          </p>
          <ul className="space-y-2 font-mono text-[11px]" dir="ltr">
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-400">GET</span>{" "}
              <span className="text-foreground">/api/v1/activities</span>
            </li>
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-amber-700 dark:text-amber-400">POST</span>{" "}
              <span className="text-foreground">/api/v1/workshops/quick</span>
            </li>
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-amber-700 dark:text-amber-400">POST</span>{" "}
              <span className="text-foreground">/api/v1/sessions</span>
            </li>
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-amber-700 dark:text-amber-400">POST</span>{" "}
              <span className="text-foreground">/api/v1/sessions/[id]/register</span>
            </li>
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-400">GET</span>{" "}
              <span className="text-foreground">/api/v1/sessions/[id]/participants</span>
            </li>
            <li className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5">
              <span className="font-extrabold text-sky-700 dark:text-sky-400">GET / PATCH</span>{" "}
              <span className="text-foreground">/api/v1/sessions/[id]/documents</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
