import type { Metadata } from "next";

import { getI18n } from "@/i18n/music/server";
import { requirePageUser } from "@/server/music/auth";
import { getMyNotificationPreferences } from "@/server/music/models/notification-preferences";
import { getLivePushSettings } from "@/server/music/models/push-subscriptions";
import { pushConfig } from "@/server/music/push";
import { requireWorkspaceModule } from "@/server/workspace-nav";
import { isWorkspaceModuleOn } from "@/server/workspace-nav";
import { NotificationsForm } from "./preferences-form";
import { PushSettings } from "./push-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.notifications.page.metadataTitle, robots: { index: false, follow: false } };
}

// The notifications of the music module: the kinds of notification (emails to the outbox and push), and
// this device for push (the live session toggle needs the module "sheet.live"; VAPID keys from the
// environment, none in the demo).
export default async function NotificationsPage() {
  await requireWorkspaceModule("ws.music.events");
  await requirePageUser();
  const [{ m }, settings, preferences, liveOn] = await Promise.all([
    getI18n(),
    getLivePushSettings(),
    getMyNotificationPreferences(),
    isWorkspaceModuleOn("ws.music.sheet.live"),
  ]);
  return (
    <div className="grid max-w-2xl gap-6">
      <header>
        <h1 className="m-0 text-[2rem] leading-tight font-bold tracking-[-0.02em]">
          {m.notifications.page.title}
        </h1>
        <p className="mt-1 mb-0 text-fs-4 text-muted">{m.notifications.page.lead}</p>
      </header>
      <NotificationsForm preferences={preferences} pushEnabled={pushConfig() !== null} />
      <PushSettings
        publicKey={pushConfig()?.publicKey ?? null}
        liveSession={settings.liveSession}
        devices={settings.devices}
        showLive={liveOn}
      />
    </div>
  );
}
