import { AdminSectionTabs } from "@/components/admin/admin-section-tabs";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { NotificationsPanel } from "@/components/admin/notifications-panel";
import { PushBroadcastCard } from "@/components/admin/push-broadcast-card";
import { parseTarget, describeTarget } from "@/lib/targeting";
import { GRADE_LABELS, SECTION_LABELS, GENDER_LABELS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const user = await requireAdmin();
  const canManage = canUser(user, MODULES.NOTIFICATIONS, "manage");

  const [notifications, activities, sessions, posts, driveAssets, pushSubscribersCount, studentsCount] =
    await Promise.all([
      db.notification.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { reads: { select: { readAt: true } } },
      }),
      db.activity.findMany({
        where: { publish: "PUBLISHED" },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true,
          title: true,
          type: true,
          image: true,
          teaser: true,
        },
      }),
      db.session.findMany({
        where: { activity: { publish: "PUBLISHED" }, status: { not: "CANCELLED" } },
        orderBy: { startsAt: "desc" },
        take: 50,
        include: {
          activity: { select: { id: true, title: true, type: true, image: true } },
          _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
        },
      }),
      db.communityPost.findMany({
        where: { status: "PUBLISHED" },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          title: true,
          body: true,
          imageUrl: true,
          type: true,
        },
      }),
      db.driveAsset.findMany({ orderBy: { createdAt: "desc" }, take: 20, select: { id: true, title: true, url: true } }),
      db.pushSubscription.count(),
      db.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminSectionTabs
        tabs={[
          { label: "منشورات المجتمع", href: "/admin/community", exact: true },
          { label: "الاستبيانات", href: "/admin/surveys" },
          { label: "الإشعارات", href: "/admin/notifications" },
        ]}
      />
      <div>
        <h1 className="text-2xl font-extrabold text-foreground">الإشعارات</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          أرسل إشعارًا فوريًا أو مربوطًا بـ{" "}
          <span className="font-bold text-gold-deep dark:text-gold-light">ورشة أو محاضرة أو بوست محدد</span> (مع صورته تلقائيًا)
          — يصل فورًا لتطبيق <span className="font-bold text-gold-deep dark:text-gold-light">Spark</span> ومركز إشعارات المنصة
          وإشعارات المتصفح.
        </p>
      </div>

      {/* إرسال إشعار فوري سريع للجميع (تطبيق Spark + المنصة + المتصفح) */}
      {canManage && <PushBroadcastCard subscribersCount={pushSubscribersCount} studentsCount={studentsCount} />}

      <NotificationsPanel
        canManage={canManage}
        notifications={notifications.map((n) => ({
          id: n.id,
          type: n.type,
          pinned: n.pinned,
          title: n.title,
          body: n.body,
          buttons: n.buttons,
          imageUrl: n.imageUrl,
          ctaLabel: n.ctaLabel,
          ctaUrl: n.ctaUrl,
          ctaNewTab: n.ctaNewTab,
          linkType: n.linkType,
          target: n.target,
          targetDesc: describeTarget(parseTarget(n.target), {
            grade: GRADE_LABELS,
            section: SECTION_LABELS,
            gender: GENDER_LABELS,
          }),
          expiresAt: n.expiresAt ? n.expiresAt.toISOString() : null,
          createdAt: n.createdAt.toISOString(),
          readCount: n.reads.filter((rr) => rr.readAt).length,
        }))}
        runs={sessions.map((x) => ({ id: x.id, label: `${x.activity.title} — ${x.title}` }))}
        activities={activities.map((a) => ({
          id: a.id,
          title: a.title,
          type: a.type,
          image: a.image,
          teaser: a.teaser,
        }))}
        sessionItems={sessions.map((s) => ({
          id: s.id,
          title: s.title,
          order: s.order,
          activityId: s.activity.id,
          activityTitle: s.activity.title,
          activityType: s.activity.type,
          image: s.image || s.activity.image,
          startsAt: s.startsAt.toISOString(),
          registrationOpensAt: s.registrationOpensAt ? s.registrationOpensAt.toISOString() : null,
          registrationClosesAt: s.registrationClosesAt ? s.registrationClosesAt.toISOString() : null,
          location: s.location,
          seats: s.seats,
          registeredCount: s._count.registrations,
        }))}
        postItems={posts.map((p) => ({
          id: p.id,
          title: p.title,
          body: p.body,
          imageUrl: p.imageUrl,
          type: p.type,
        }))}
        driveAssets={driveAssets}
      />
    </div>
  );
}
