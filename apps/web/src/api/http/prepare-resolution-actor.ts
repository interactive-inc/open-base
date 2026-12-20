import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import {
  readCompanyOfficers,
  type CompanyOfficer,
} from "@/lib/company/operations/read-company-officers"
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
  OfficerKind,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { ResolutionFreeze } from "@open-base/core/governance/resolution/domain/resolution-references"

/** Companyの役員等の区分のうち、会議に出席し決議の省略の相手になる区分。代表取締役の任期は出席の根拠にしない。 */
const RESOLUTION_OFFICER_KIND: Readonly<Record<CompanyOfficer["kind"], OfficerKind | null>> = {
  director: "director",
  auditor: "auditor",
  "accounting-advisor": "accounting_advisor",
  "representative-director": null,
  "executive-officer": null,
  "representative-executive-officer": null,
  "accounting-auditor": null,
}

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
 * 取締役、監査役、会計参与と、決議の省略の対象者と監査役はCompanyの役員等の任期を会議の日か提案した日の版で読み、株主は
 * 株主名簿の公開の読み取りでその日の記載の版を読んで固定する。取締役には、同じ人がその日に持つ代表取締役の任期の版を添える。株主を指すには株主名簿の機能と参照の権限を求め、固定した記載の版は保存と同じバッチ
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
      const effectiveOn = restoreCalendarDate(on)
      const terms = await readCompanyOfficers({
        database: actor.db,
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        officerIds: references.officers.map((officer) => officer.officer_id),
        effectiveOn,
      })
      if (terms instanceof Error)
        throw new HTTPException(503, { message: "company_officer_unavailable" })
      for (const officer of references.officers) {
        const term = terms.get(officer.officer_id)
        if (!term) return "resolution_officer_not_found"
        if (RESOLUTION_OFFICER_KIND[term.kind] !== officer.kind)
          return "resolution_officer_kind_mismatch"
      }
      const representatives = references.officers.some((officer) => officer.kind === "director")
        ? await readCompanyOfficers({
            database: actor.db,
            organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
            kinds: ["representative-director"],
            effectiveOn,
          })
        : new Map<string, CompanyOfficer>()
      if (representatives instanceof Error)
        throw new HTTPException(503, { message: "company_officer_unavailable" })
      for (const officer of references.officers) {
        const term = terms.get(officer.officer_id)!
        const representative =
          officer.kind !== "director" || term.person_id === null
            ? undefined
            : [...representatives.values()].find((item) => item.person_id === term.person_id)
        officers.push({
          attendee_id: officer.attendee_id,
          officer_id: term.officer_id,
          officer_revision: term.officer_revision,
          kind: officer.kind,
          holder_type: term.holder_type,
          person_id: term.person_id,
          employee_id: term.employee_id,
          outside: term.outside,
          starts_on: term.starts_on,
          ended_on: term.ended_on,
          representative: representative
            ? {
                officer_id: representative.officer_id,
                officer_revision: representative.officer_revision,
              }
            : null,
          organization_revision: term.organization_revision,
        })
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
