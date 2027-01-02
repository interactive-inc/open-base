import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { reviewSheets } from "@open-base/core/database/schema/talent/review"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { chunksOf } from "@open-base/core/lib/utils"
import { UnavailableError } from "@open-base/core/lib/errors"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  cycleId: string
  rosterOn: string
  targetEmployeeIds: readonly string[] | undefined
}>

/** 評価の対象者に対する現在の提出状況。個別の評価票、目標、点数を読まない。 */
export class ReadReviewProgress {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private async members(props: Props) {
    if (props.targetEmployeeIds) {
      return { employees: props.targetEmployeeIds, organizationRevision: null }
    }

    const roster = await new ReadCompanyResources(this.c).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["employment", "employee"],
      effectiveOn: CalendarDateValue.restore(props.rosterOn),
    })

    if (!roster.ok) {
      return new UnavailableError("review_roster_unavailable", undefined, { cause: roster.cause })
    }

    const active = new Set(
      roster.resources.flatMap((resource) =>
        resource.type === "employment" &&
        resource.attributes.status === "ACTIVE" &&
        typeof resource.attributes.employeeId === "string"
          ? [resource.attributes.employeeId]
          : [],
      ),
    )

    const employees = roster.resources
      .filter((resource) => resource.type === "employee" && active.has(resource.id))
      .map((resource) => resource.id)

    return { employees, organizationRevision: roster.organizationRevision }
  }

  async execute(props: Props) {
    const roster = await this.members(props)

    if (roster instanceof UnavailableError) {
      return roster
    }

    const rows = await this.c.env.DB.batch<{ id: string; revision: number; status: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT id,revision,status FROM ${reviewSheets}
       WHERE cycle_id=${props.cycleId} AND employee_id IN (SELECT value FROM json_each(${JSON.stringify(roster.employees)})) ORDER BY id`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    if (!rows[0]) {
      return new UnavailableError("review_progress_unavailable")
    }

    const sheets = rows[0].results

    const records = [
      { id: props.cycleId, revision: 1 },
      ...sheets.map((row) => ({ id: row.id, revision: row.revision })),
    ]

    for (const block of chunksOf(records, 1000)) {
      await this.c.var.revisions.access.disclose("review_progress", block)
    }

    const goals = sheets.filter((s) =>
      [
        "goals_pending",
        "goals_approved",
        "evaluation_pending",
        "evaluation_returned",
        "evaluation_rejected",
        "finalized",
      ].includes(s.status),
    ).length

    const evaluations = sheets.filter((s) =>
      ["evaluation_pending", "finalized"].includes(s.status),
    ).length

    const rate = (count: number) =>
      roster.employees.length ? Math.round((10000 * count) / roster.employees.length) / 100 : null

    return {
      cycle_id: props.cycleId,
      roster_basis: props.targetEmployeeIds ? "fixed" : "active_on_date",
      roster_on: props.targetEmployeeIds ? null : props.rosterOn,
      organization_revision: roster.organizationRevision,
      as_of: this.c.var.revisions.access.now.toISOString(),
      target_count: roster.employees.length,
      created_count: sheets.length,
      not_created_count: roster.employees.length - sheets.length,
      cancelled_count: sheets.filter((s) => s.status === "cancelled").length,
      goals: { submitted: goals, percent: rate(goals) },
      evaluation: { submitted: evaluations, percent: rate(evaluations) },
      finalized_count: sheets.filter((s) => s.status === "finalized").length,
    }
  }
}
