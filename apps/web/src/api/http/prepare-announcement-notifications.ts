import { HTTPException } from "hono/http-exception"
import { prepareSystemNotificationPublicationBatch } from "@/lib/system/operations/prepare-system-notification-publication-batch"

/**
 * 社内告知の通知の文を、Systemの通知の公開操作で作る。題名だけを送り、本文は告知の側で読ませる。同じ版の
 * 通知は公開の鍵で一度だけにする。知らせる相手が居なければ文を作らない。
 */
export function prepareAnnouncementNotifications(database: D1Database, at: Date) {
  return (
    input: Readonly<{
      kind: "published" | "amended" | "reminded"
      announcementId: string
      publicationKey: string
      title: string
      accountIds: readonly string[]
    }>,
  ): readonly D1PreparedStatement[] => {
    const accountIds = [...new Set(input.accountIds)]
    if (!accountIds.length) return []
    const statements = prepareSystemNotificationPublicationBatch({
      database,
      publications: [
        {
          message: {
            id: crypto.randomUUID(),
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
            id: crypto.randomUUID(),
            recipientAccountId,
            deliveredAt: at,
          })),
        },
      ],
    })
    if (statements instanceof Error)
      throw new HTTPException(503, { message: "announcement_notification_unavailable" })
    return statements
  }
}
