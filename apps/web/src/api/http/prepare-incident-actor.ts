import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { prepareSystemNotificationPublicationBatch } from "@/lib/system/operations/prepare-system-notification-publication-batch"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openCompanyAccountEmployeeLinksRead } from "@open-base/core/company/profile/interface/operations/open-company-account-employee-links-read"
import { openPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"
import type { IncidentPreparation } from "@open-base/core/compliance/incident/application/save-incident"
import type { IncidentDeadlinePreparation } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import type { IncidentReminderPreparation } from "@open-base/core/compliance/incident/application/remind-incident-deadline"

export type IncidentPermission =
  | "incident:read"
  | "incident:write"
  | "incident:judge"
  | "incident:report"

/** 応答に載せる失敗の理由と状態。見つからない対象は404、人の判断の不足は403、それ以外は409。 */
export function incidentFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "incident_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}

/** 配備の設定から、GDPRの72時間の通知の期限を示すかを読む。読めない値は設定の誤りとして止める。 */
export function parseIncidentGdprApplies(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") return false
  if (value === "true") return true
  throw new HTTPException(503, { message: "incident_gdpr_setting_invalid" })
}

const DEADLINE_LABELS = {
  preliminary: "速報の目安",
  final: "確報の期限",
  gdpr: "GDPRの通知の期限",
} as const

/**
 * 事故と漏えいの記録の主体。在籍と権限をSystemとCompanyで確かめ、すべての操作に `incident:read` を求める。発見者は
 * Systemの主体の公開操作、担当者の在籍とアカウントはCompanyの公開操作で読む。担当者に期限を知らせる通知はSystemの
 * 通知の公開操作で、読んだ事故の版の確認と同じバッチに並べる。報告の要否の判定と報告の記録は人の本人に限る。
 */
export async function prepareIncidentActor(c: Context<HonoEnv>, permission: IncidentPermission) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("incident:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const dateOf = (instant: string) => {
    const date = resolveCompanyBusinessDate({ timeZone: c.env.COMPANY_TIME_ZONE, now: instant })
    if (date instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    return date
  }
  const today = dateOf(actor.now.toISOString())
  const human = resolveOperationPrincipal(c) === "human"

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

  /** 担当者のアカウント。今日在籍し、今日アカウントと結び付いている人だけ。 */
  const recipientOf = async (employeeId: string) => {
    if (!(await isActiveEmployee(employeeId))) return null
    const links = await openCompanyAccountEmployeeLinksRead({ env: c.env }).findMany({
      employeeIds: [employeeId],
      asOf: today,
    })
    if (links instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return links.find((link) => link.employeeId === employeeId)?.accountId ?? null
  }

  const incident: IncidentPreparation = {
    now: actor.now,
    checkDiscoverer: async (discoverer) => {
      if (discoverer.type === "text") return null
      const principal = await openPrincipalDirectory({ env: { DB: actor.db } }).find({
        principalId: discoverer.principal_id,
      })
      if (principal instanceof Error)
        throw new HTTPException(503, { message: "principal_directory_unavailable" })
      return principal === null ? "incident_discoverer_not_found" : null
    },
    checkAssignee: async (employeeId) =>
      (await recipientOf(employeeId)) === null ? "incident_assignee_not_found" : null,
  }

  const deadline: IncidentDeadlinePreparation = {
    gdprApplies: parseIncidentGdprApplies(c.env.INCIDENT_GDPR_APPLIES),
    dateOf,
  }

  /** 期限の種類と日付だけを送り、事故の題名や中身は送らない。 */
  const reminder: IncidentReminderPreparation = {
    ...deadline,
    recipientOf,
    notify: (input) => {
      const statements = prepareSystemNotificationPublicationBatch({
        database: actor.db,
        publications: [
          {
            message: {
              id: crypto.randomUUID(),
              kind: "incident:deadline_reminded",
              title: `事故と漏えいの${DEADLINE_LABELS[input.deadline]}は${input.dueOn}です`,
              body: null,
              source: { type: "compliance:incident", id: input.incidentId },
              action: null,
              resourceScope: null,
              priority: "high",
              publicationKey: input.publicationKey,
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
        throw new HTTPException(503, { message: "incident_notification_unavailable" })
      return statements
    },
  }

  return { ...actor, today, human, incident, deadline, reminder }
}
