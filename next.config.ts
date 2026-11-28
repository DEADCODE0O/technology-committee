import type { NextConfig } from "next";

// ═══════════════════════════════════════════════════════════════
//  إعدادات الإنتاج — المنصة تعمل على Vercel (Supabase Postgres)
//  ولا يجوز تجاهل أخطاء TypeScript في الإنتاج إطلاقًا
// ═══════════════════════════════════════════════════════════════

const nextConfig: NextConfig = {
  output: process.env.VERCEL ? undefined : "standalone",
  outputFileTracingIncludes: {
    "/api/admin/doc-logo": ["./src/assets/official-committee-logo.png"],
  },
  // الإنتاج يجب أن يفشل البناء عند وجود أخطاء TypeScript — لا تجاهل
  typescript: {
    ignoreBuildErrors: false,
  },
  // كشف المشاكل مبكرًا (تأثيرات مزدوجة / حالة غير نقية) — قياس React الرسمي
  reactStrictMode: true,
  // رؤوس أمنية موحدة لكل الاستجابات
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
        ],
      },
    ];
  },
  // تحويلات الروابط الرسمية (توحيد تسجيل الدخول عبر /login)
  async redirects() {
    return [
      {
        source: "/admin/login",
        destination: "/login?returnTo=/admin",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    const extHost = process.env.NEXT_PUBLIC_EXTERNAL_REG_HOST || "k9m4x2v8q7.vercel.app";
    return {
      beforeFiles: [
        {
          source: "/images/logo.png",
          has: [{ type: "host", value: extHost }],
          destination: "/api/external-deny",
        },
        {
          source: "/logo.svg",
          has: [{ type: "host", value: extHost }],
          destination: "/api/external-deny",
        },
        {
          source: "/favicon.ico",
          has: [{ type: "host", value: extHost }],
          destination: "/api/external-deny",
        },
        {
          source: "/robots.txt",
          has: [{ type: "host", value: extHost }],
          destination: "/api/external-robots",
        },
      ],
    };
  },
  experimental: {
    serverActions: {
      // بروكسي المعاينة يمرر طلبات Server Actions بعنوان داخلي (x-forwarded-host)
      // مختلف عن عنوان Origin الذي يرسله المتصفح — Next يرفضها حمايةً من CSRF.
      // نسمح بنطاقات المعاينة المعروفة فتعمل كل الإجراءات (دخول/تسجيل/حجز).
      // على Vercel هذا الإعداد غير ضروري لكنه آمن ولا يؤثر إطلاقًا.
      allowedOrigins: [
        "*.space-z.ai",
        "*.vercel.app",
        "localhost:3000",
        "localhost:81",
        "127.0.0.1:3000",
      ],
    },
  },
  images: {
    // صور الورش: Supabase Storage أو روابط https خارجية فقط
    // (http يسبب Mixed Content في الإنتاج ويُرفض)
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "localhost" },
      { protocol: "http", hostname: "127.0.0.1" },
    ],
  },
};

export default nextConfig;
