import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemNotificationPublicationBatch } from "@open-base/core/system/notification/interface/operations/system-notification-publication-batch"

/**
 * 社内告知の通知の文を、Systemの通知の公開操作で作る。題名だけを送り、本文は告知の側で読ませる。同じ版の
 * 通知は公開の鍵で一度だけにする。知らせる相手が居なければ文を作らない。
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

    const publicationBatch = new SystemNotificationPublicationBatch(this.c)

    const statements = publicationBatch.execute({
      inputs: [
        {
          message: {
            id: this.c.var.uuid(),
            kind: `announcement:${input.kind}`,
            title: input.title,
            body: null,
            source: { type: "knowledge:announcement", id: input.announcementId },
            action: null,
            resourceScope: null,
            priority: "normal",
            publicationKey: `announcement:${input.publicationKey}`,
            createdAt: at,
          },
          deliveries: accountIds.map((recipientAccountId) => ({
            id: this.c.var.uuid(),
            recipientAccountId,
            deliveredAt: at,
          })),
        },
      ],
    })

    if (statements instanceof Error) {
      return new UnavailableError("announcement_notification_unavailable", undefined, {
        cause: statements,
      })
    }

    return statements
  }
}
