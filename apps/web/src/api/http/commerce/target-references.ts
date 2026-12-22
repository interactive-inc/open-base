import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { objectiveReference } from "@/api/http/goal/objective-reference"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { ReadConfirmedOrderTotals } from "@open-base/core/commerce/order/interface/queries/read-confirmed-order-totals"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import type {
  TargetSalesSource,
  TargetSalesFacts,
} from "@open-base/core/commerce/target/lib/build-target-outlook"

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
export class TargetReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.today = c.var.businessDateOf(actor.now.toISOString())
  }

  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>
  get disabled() {
    return resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
  }
  readonly areActiveEmployees = (ids: readonly string[]) =>
    this.c.var.employees.allActiveOn(ids, this.today)
  readonly isActiveOrganization = async (id: string) => {
    const units = new ReadOrganizationUnits(this.c)
    return units.isActiveOn(id, this.today)
  }
  readonly readSales = async (
    period: Readonly<{ starts_on: string; ends_on: string }>,
  ): Promise<TargetSalesFacts<D1PreparedStatement>> => {
    if (
      this.disabled.includes("opportunity") ||
      this.disabled.includes("order") ||
      !this.actor.permissionKeys.has("opportunity:read") ||
      !this.actor.permissionKeys.has("order:read")
    )
      throw new HTTPException(403, { message: "sales_reference_forbidden" })
    const forecast = await new ReadForecastOpportunities(this.c).execute(
      { from: period.starts_on, to: period.ends_on },
      TargetChangeValue.MAX_TARGET_SOURCES,
    )
    const results = await new ReadConfirmedOrderTotals(this.c).execute({
      from: midnight(period.starts_on, -1),
      before: midnight(period.ends_on, 2),
      opportunityIds: forecast.opportunities.map((item) => item.id),
      limit: TargetChangeValue.MAX_TARGET_SOURCES,
    })
    const orders = results.orders.map((order) => {
      const confirmedOn = this.c.var.businessDateOf(order.confirmed_at)
      return { ...order, confirmed_on: confirmedOn }
    })
    await this.actor.disclose(
      "opportunity",
      forecast.opportunities.map((item) => ({ id: item.id, revision: item.revision })),
    )
    await this.actor.disclose(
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
  get outlook(): TargetSalesSource<D1PreparedStatement> {
    return {
      employeeId: this.actor.employeeId,
      asOf: this.actor.now.toISOString(),
      asOfDate: this.today,
      readSales: this.readSales,
    }
  }
  get target() {
    return {
      employeeId: this.actor.employeeId,
      isActiveOrganization: this.isActiveOrganization,
      areActiveEmployees: this.areActiveEmployees,
      requireObjective: objectiveReference(this.c, this.actor),
    }
  }
}
