import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { readCompanyOfficeHolders } from "@/lib/company/operations/read-company-office-holders"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import {
  readShareholderRevisionsOn,
  requireShareholderRevisionsOn,
} from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import type {
  FrozenOfficer,
  FrozenShareholder,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { ResolutionFreeze } from "@open-base/core/governance/resolution/domain/resolution-references"

export type ResolutionPermission =
  | "resolution:read"
  | "resolution:write"
  | "resolution:decide"
  | "resolution:inspection"

/** 応答に載せる失敗の理由と状態。見つからない対象は404、人の判断の不足は403、それ以外は409。 */
export function resolutionFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "resolution_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}

/**
 * 株主総会と取締役会の主体。在籍と権限をSystemとCompanyで確かめ、すべての操作に `resolution:read` を求める。出席する
 * 取締役と監査役、決議の省略の対象者はCompanyの役職の任期を会議の日か提案した日の版で読み、株主は株主名簿の公開の読み取り
 * でその日の記載の版を読んで固定する。株主を指すには株主名簿の機能と参照の権限を求め、固定した記載の版は保存と同じバッチ
 * で確かめる。請求者の名前は `resolution:inspection` を持つ人にだけ返す。決議、議事録の確定、意思表示、請求を拒んだ記録は
 * 人の本人に限る。
 */
export async function prepareResolutionActor(
  c: Context<HonoEnv>,
  permission: ResolutionPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (!has("resolution:read")) throw new HTTPException(403, { message: "permission_required" })
  const timeZone = c.env.COMPANY_TIME_ZONE
  const dateOf = (instant: string) => {
    const date = resolveCompanyBusinessDate({ timeZone, now: new Date(instant).toISOString() })
    if (date instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    return date
  }
  const today = dateOf(actor.now.toISOString())
  const human = resolveOperationPrincipal(c) === "human"
  const personal = has("resolution:inspection")
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  const freeze: ResolutionFreeze = async (references, on) => {
    const officers: FrozenOfficer[] = []
    const shareholders: FrozenShareholder[] = []
    const statements: D1PreparedStatement[] = []
    if (references.officers.length > 0) {
      const holders = await readCompanyOfficeHolders({
        database: actor.db,
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        officeAssignmentIds: references.officers.map((officer) => officer.office_assignment_id),
        effectiveOn: restoreCalendarDate(on),
      })
      if (holders instanceof Error)
        throw new HTTPException(503, { message: "company_office_unavailable" })
      for (const officer of references.officers) {
        const holder = holders.get(officer.office_assignment_id)
        if (!holder) return "resolution_office_assignment_not_found"
        officers.push({ attendee_id: officer.attendee_id, ...holder })
      }
    }
    if (references.shareholders.length > 0) {
      if (disabled.includes("shareholder") || !has("shareholder:read"))
        throw new HTTPException(403, { message: "shareholder_reference_forbidden" })
      const revisions = await readShareholderRevisionsOn(
        actor,
        references.shareholders.map((holder) => holder.shareholder_id),
        on,
      )
      for (const holder of references.shareholders) {
        const revision = revisions.get(holder.shareholder_id)
        if (revision === undefined) return "shareholder_not_found"
        shareholders.push({ ...holder, shareholder_revision: revision })
      }
      statements.push(
        requireShareholderRevisionsOn(
          actor.db,
          shareholders.map((holder) => ({
            shareholder_id: holder.shareholder_id,
            revision: holder.shareholder_revision,
          })),
          on,
        ),
      )
    }
    return { frozen: { officers, shareholders }, statements }
  }

  return { ...actor, today, human, personal, freeze, dateOf }
}
