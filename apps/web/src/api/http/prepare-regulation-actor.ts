import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { requestControls } from "@/lib/http/request-controls"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import { prepareSystemNotificationPublicationBatch } from "@/lib/system/operations/prepare-system-notification-publication-batch"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openCompanyAccountEmployeeLinksRead } from "@open-base/core/company/profile/interface/operations/open-company-account-employee-links-read"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import type { RegulationPreparation } from "@open-base/core/governance/regulation/application/save-regulation"
import type { RegulationEventPreparation } from "@open-base/core/governance/regulation/application/record-regulation-event"

export type RegulationPermission = "regulation:acknowledge" | "regulation:read" | "regulation:write"

/**
 * 規程と労使協定の主体。在籍と規程の権限をSystemとCompanyで確かめる。確定はSystemの申請と判断で、下書きを記録した
 * 人以外の承認を確かめる。原本はSystemの添付で照合し、更新の担当者の在籍とアカウントはCompanyの公開操作で読む。
 * 担当者に知らせる通知はSystemの通知の公開操作で、手続きの記録と同じバッチに並べる。
 */
export async function prepareRegulationActor(
  c: Context<HonoEnv>,
  permission: RegulationPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (permission === "regulation:write" && !actor.permissionKeys.has("regulation:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const procedure = c.env.REGULATION_APPROVAL_PROCEDURE

  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  const authorize: RegulationPreparation["authorize"] = async (number, author, submittedAt) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "regulation_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "regulation_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  /** 今日在籍している従業員か。名簿に無い従業員も在籍していないとみなす。 */
  const isActiveEmployee = async (employeeId: string) => {
    const entries = await openCompanyEmployeeDirectory({
      env: c.env,
      asOf: today,
    }).findForEmployeeIds([restoreWorkforceId("employee", employeeId)])
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return entries.some((entry) => entry.id === employeeId && entry.employment?.status === "ACTIVE")
  }

  /** 新しく足す原本の所有者、内容、名前を固定し、版の追記と同じバッチで紐付ける文を返す。 */
  const documents: RegulationPreparation["documents"] = async (added) => {
    const prepared = await prepareSystemAttachmentEvidence(
      { env: { DB: actor.db } },
      {
        attachmentIds: added.map((document) => document.attachment_id),
        ownerAccountId: actor.accountId,
        linkedAttachmentIds: new Set(),
        expected: added.map((document) => ({
          id: document.attachment_id,
          sha256: document.sha256,
          fileName: document.file_name,
          contentType: document.content_type,
          byteSize: document.byte_size,
        })),
        at: actor.now,
      },
    )
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable")
        throw new HTTPException(503, { message: "regulation_document_unavailable" })
      throw new HTTPException(409, { message: "regulation_document_invalid" })
    }
    return [...prepared.guards, ...prepared.effects]
  }

  /** 更新の担当者のアカウント。今日在籍し、今日アカウントと結び付いている人だけ。 */
  const renewalRecipient: RegulationEventPreparation["renewalRecipient"] = async (employeeId) => {
    if (!(await isActiveEmployee(employeeId))) return null
    const links = await openCompanyAccountEmployeeLinksRead({ env: c.env }).findMany({
      employeeIds: [employeeId],
      asOf: today,
    })
    if (links instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return links.find((link) => link.employeeId === employeeId)?.accountId ?? null
  }

  /** 題名だけを送り、本文は規程の側で読ませる。同じ記録の通知は公開の鍵で一度だけにする。 */
  const notifyRenewal: RegulationEventPreparation["notifyRenewal"] = (input) => {
    const statements = prepareSystemNotificationPublicationBatch({
      database: actor.db,
      publications: [
        {
          message: {
            id: crypto.randomUUID(),
            kind: "regulation:renewal_reminded",
            title: input.title,
            body: null,
            source: { type: "governance:regulation", id: input.regulationId },
            action: null,
            resourceScope: null,
            priority: "normal",
            publicationKey: `regulation:${input.regulationId}:reminder:${input.eventId}`,
            createdAt: actor.now,
          },
          deliveries: [
            {
              id: crypto.randomUUID(),
              recipientAccountId: input.accountId,
              deliveredAt: actor.now,
            },
          ],
        },
      ],
    })
    if (statements instanceof Error)
      throw new HTTPException(503, { message: "regulation_notification_unavailable" })
    return statements
  }

  const regulation: RegulationPreparation = {
    accountId: actor.accountId,
    authorize,
    isActiveEmployee,
    documents,
  }
  const event: RegulationEventPreparation = { today, renewalRecipient, notifyRenewal }
  return { ...actor, today, regulation, event }
}
