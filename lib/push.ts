import "server-only";
import webpush from "web-push";
import { listPushSubs, savePushSub } from "./store";

const pub = process.env.VAPID_PUBLIC_KEY;
const priv = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT || "mailto:ASRANproperty@hotmail.com";

export const pushPublicKey = () => pub ?? null;

/** Sends a phone notification to every device the owner turned alerts on for. */
export async function sendPush(title: string, body: string, url = "/admin?tab=routes"): Promise<number> {
  if (!pub || !priv) {
    console.warn(`[push skipped - VAPID keys not set] ${title}`);
    return 0;
  }
  webpush.setVapidDetails(subject, pub, priv);
  const subs = await listPushSubs();
  let sent = 0;
  await Promise.all(
    Object.entries(subs).map(async ([id, s]) => {
      try {
        await webpush.sendNotification(s, JSON.stringify({ title, body, url }), { TTL: 24 * 3600, urgency: "high" });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await savePushSub(id, null);
        else console.error("[push failed]", code, err);
      }
    }),
  );
  return sent;
}
