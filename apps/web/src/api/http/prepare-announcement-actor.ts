import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareAnnouncementAudience } from "@/api/http/prepare-announcement-audience"
import { prepareAnnouncementNotifications } from "@/api/http/prepare-announcement-notifications"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"

export type AnnouncementPermission =
  | "announcement:read"
  | "announcement:acknowledge"
  | "announcement:write"

/**
 * 社内告知の主体。在籍と告知の権限をSystemとCompanyで確かめる。対象者は掲載した日の在籍と主務の組織を
 * Companyの公開操作で解決し、通知はSystemの通知の公開操作で版の追記と同じバッチに並べる。
 */
export async function prepareAnnouncementActor(
  c: Context<HonoEnv>,
  permission: AnnouncementPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("announcement:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const notifications = prepareAnnouncementNotifications(actor.db, actor.now)

  /** 掲載は対象者の全員に、題名か本文の訂正は前の版を確認した人に知らせる。 */
  const notify = async (announcement: AnnouncementEntity) => {
    const { snapshot, notification } = announcement
    if (notification === null || snapshot.recipients === null) return []
    const accounts = new Map(
      snapshot.recipients.map((recipient) => [recipient.employee_id, recipient.account_id]),
    )
    const employees =
      notification === "published"
        ? [...accounts.keys()]
        : new Set(
            (await new AnnouncementAcknowledgmentRepository(actor).list(snapshot.id)).map(
              (acknowledgment) => acknowledgment.employee_id,
            ),
          )
    return notifications({
      kind: notification,
      announcementId: snapshot.id,
      publicationKey: `${snapshot.id}:${snapshot.expected_revision + 1}`,
      title: snapshot.title,
      accountIds: [...employees].flatMap((employeeId) => accounts.get(employeeId) ?? []),
    })
  }

  return {
    ...actor,
    today,
    /** 告知を管理する人はすべての告知と確認の状況を読み、それ以外は自分が対象者の掲載中の告知だけを読む。 */
    manages: actor.permissionKeys.has("announcement:write"),
    announcement: {
      today,
      resolveRecipients: prepareAnnouncementAudience(c, today),
      notify,
    },
    reminder: {
      today,
      notify: (
        snapshot: AnnouncementEntity["snapshot"],
        reminderId: string,
        recipients: ReadonlyArray<{ account_id: string | null }>,
      ) =>
        notifications({
          kind: "reminded",
          announcementId: snapshot.id,
          publicationKey: `${snapshot.id}:reminder:${reminderId}`,
          title: snapshot.title,
          accountIds: recipients.flatMap((recipient) => recipient.account_id ?? []),
        }),
    },
  }
}
