import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"

/**
 * 社内告知の通知の文を、Systemの通知の公開操作で作る。題名だけを送り、本文は告知の側で読ませる。同じ公開の鍵の
 * 通知は一度しか届かないので、呼ぶ側は掲載、訂正、督促のたびに別の鍵を渡す。知らせる相手が居なければ文を作らない。
 */
export class AnnouncementNotificationAdapter {
  constructor(private readonly c: Context) {}
  notify(
    at: Date,
    input: Readonly<{
      kind: "published" | "amended" | "reminded"
      announcementId: string
      publicationKey: string
      title: string
      accountIds: readonly string[]
    }>,
  ) {
    const accountIds = [...new Set(input.accountIds)]

    if (!accountIds.length) {
      return []
    }

    const statements = new PrepareSystemNotification(this.c).execute({
      recipientAccountIds: accountIds,
      kind: `announcement:${input.kind}`,
      title: input.title,
      source: { type: "knowledge:announcement", id: input.announcementId },
      publicationKey: `announcement:${input.publicationKey}`,
      createdAt: at,
    })

    if (statements instanceof Error) {
      return new UnavailableError("announcement_notification_unavailable", undefined, {
        cause: statements,
      })
    }

    return statements
  }
}
