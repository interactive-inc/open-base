import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareObjectiveReference } from "@/api/http/prepare-objective-reference"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openOrganizationUnits } from "@open-base/core/company/organization/interface/operations/open-organization-units"
import { readForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { readConfirmedOrderTotals } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order-totals"
import { MAX_TARGET_SOURCES } from "@open-base/core/commerce/target/domain/target-command"
import type {
  TargetOutlookPreparation,
  TargetSalesFacts,
} from "@open-base/core/commerce/target/application/outlook/lib/build-target-outlook"

/** 暦日を日数だけずらした UTC の0時の時刻。 */
const midnight = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00.000Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString()
}

/**
 * 営業目標と予測の主体。在籍と権限をSystemとCompanyで確かめる。対象の組織はCompanyの組織の公開操作で、担当者、
 * 責任者、閲覧者の在籍はCompanyの名簿で今日の状態を確かめる。結び付ける会社目標は目標の公開操作で、見込みと実績は
 * 商談と受注の公開操作で読み、読んだ版を監査に残す。読んだ後に商談か受注が変われば、写しの保存のバッチを取り消す。
 */
export async function prepareTargetActor(
  c: Context<HonoEnv>,
  permission: "target:read" | "target:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("target:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const timeZone = c.env.COMPANY_TIME_ZONE
  const today = resolveCompanyBusinessDate({ timeZone, now: actor.now.toISOString() })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  const areActiveEmployees = async (employeeIds: readonly string[]) => {
    const entries = await openCompanyEmployeeDirectory({
      env: c.env,
      asOf: today,
    }).findForEmployeeIds(employeeIds.map((id) => restoreWorkforceId("employee", id)))
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    const active = new Set<string>(
      entries.flatMap((entry) => (entry.employment?.status === "ACTIVE" ? [entry.id] : [])),
    )
    return employeeIds.every((id) => active.has(id))
  }

  /** 組織の単位が今日の期間の中にあるか。期間の終わりの日はその日を含まない。 */
  const isActiveOrganization = async (organizationUnitId: string) => {
    const read = await openOrganizationUnits(c).readSnapshot(today)
    if (!read.ok) throw new HTTPException(503, { message: "organization_unavailable" })
    return read.snapshot.units.some(
      (unit) =>
        unit.organizationUnitId === organizationUnitId &&
        !unit.isVoid &&
        unit.startsOn <= today &&
        (unit.endsOn === null || today < unit.endsOn),
    )
  }

  /**
   * 期間の商談と受注を読む。受注は確定した時刻を会社のタイムゾーンの日付に直して期間で絞るので、時差の分だけ前後に
   * 広げた時刻の範囲で読む。商談と受注の機能と参照の権限が無ければ読まない。
   */
  const readSales = async (
    period: Readonly<{ starts_on: string; ends_on: string }>,
  ): Promise<TargetSalesFacts> => {
    if (
      disabled.includes("opportunity") ||
      disabled.includes("order") ||
      !actor.permissionKeys.has("opportunity:read") ||
      !actor.permissionKeys.has("order:read")
    )
      throw new HTTPException(403, { message: "sales_reference_forbidden" })
    const forecast = await readForecastOpportunities(
      actor.db,
      { from: period.starts_on, to: period.ends_on },
      MAX_TARGET_SOURCES,
    )
    const results = await readConfirmedOrderTotals(actor.db, {
      from: midnight(period.starts_on, -1),
      before: midnight(period.ends_on, 2),
      opportunityIds: forecast.opportunities.map((item) => item.id),
      limit: MAX_TARGET_SOURCES,
    })
    const orders = results.orders.map((order) => {
      const confirmedOn = resolveCompanyBusinessDate({ timeZone, now: order.confirmed_at })
      if (confirmedOn instanceof Error)
        throw new HTTPException(503, { message: "company_time_zone_unavailable" })
      return { ...order, confirmed_on: confirmedOn }
    })
    await actor.disclose(
      "opportunity",
      forecast.opportunities.map((item) => ({ id: item.id, revision: item.revision })),
    )
    await actor.disclose(
      "order",
      orders.map((order) => ({ id: order.id, revision: 1 })),
    )
    return {
      opportunities: forecast.opportunities,
      orderedOpportunityIds: results.orderedOpportunityIds,
      orders,
      truncated: forecast.truncated || results.truncated,
      guards: [forecast.guard, results.guard],
    }
  }

  const outlook: TargetOutlookPreparation = {
    employeeId: actor.employeeId,
    asOf: actor.now.toISOString(),
    asOfDate: today,
    readSales,
  }

  return {
    ...actor,
    today,
    target: {
      employeeId: actor.employeeId,
      isActiveOrganization,
      areActiveEmployees,
      requireObjective: prepareObjectiveReference(c, actor),
    },
    outlook,
  }
}
