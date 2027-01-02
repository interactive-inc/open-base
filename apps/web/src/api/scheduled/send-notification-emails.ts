import { createContext } from "@open-base/core/lib/database/create-context"
import { NotificationEmailRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-email.repository"
import type { Bindings } from "@/bindings"
import { z } from "zod"

/** 通知の題名や本文はメールに出さない。送信結果を確認できない場合は重複を防ぐため自動再送しない。 */
export async function sendNotificationEmails(
  env: Pick<
    Bindings,
    "DB" | "EMAIL" | "NOTIFICATION_EMAIL_FROM" | "NOTIFICATION_EMAIL_SINCE" | "EMAIL_SENDER_NAME"
  >,
  now: Date,
) {
  if (!env.NOTIFICATION_EMAIL_FROM && !env.NOTIFICATION_EMAIL_SINCE) {
    return
  }
  const from = z.email().safeParse(env.NOTIFICATION_EMAIL_FROM)
  const start = z.iso.datetime({ offset: true }).safeParse(env.NOTIFICATION_EMAIL_SINCE)
  if (!env.EMAIL || !from.success || !start.success) {
    throw new Error("notification_email_configuration_invalid")
  }
  const since = new Date(Math.max(Date.parse(start.data), now.getTime() - 86400000))
  const repository = new NotificationEmailRepository(createContext(env.DB))
  const pending = await repository.pending(since, now)
  let failed = false
  for (const item of pending) {
    if (!(await repository.claim(item.id, item.email, now))) {
      continue
    }
    try {
      const text = "新しい通知が届きました。サインインして受信箱を確認してください。"
      await env.EMAIL.send({
        from: { email: from.data, name: env.EMAIL_SENDER_NAME ?? "Notifications" },
        to: z.email().parse(item.email),
        subject: "新しい通知があります",
        text,
        html: `<p>${text}</p>`,
      })
    } catch {
      await repository.finish(item.id, "unknown")
      failed = true
      continue
    }
    await repository.finish(item.id, "accepted")
  }
  if (failed) {
    throw new Error("notification_email_result_unknown")
  }
}
