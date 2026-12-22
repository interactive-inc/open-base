import { UnavailableError } from "@open-base/core/lib/errors"
import { organizationUnitPeriods } from "@open-base/core/company/organization/lib/organization-unit-periods"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type OrganizationRevisionReadResult,
  type OrganizationUnitReadPort,
  type OrganizationUnitSnapshotReadResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { InvalidOrganizationLifecycleStateError } from "@open-base/core/company/organization/domain/errors"
import { WorkforceSnapshotChangedError } from "@open-base/core/company/workforce/domain/errors"
import { projectOrganizationUnitSnapshot } from "@open-base/core/company/organization/lib/workforce/organization-unit-row.adapter"
import {
  organizationChangeOperations,
  organizationLifecycleStates,
  organizationUnitPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { asc, eq } from "drizzle-orm"

/** Company組織のappend-only tablesをrevision付き共通snapshot portへ接続する。 */
export class ReadOrganizationUnits implements OrganizationUnitReadPort {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findActiveOn(id: string, on: CalendarDate) {
    const read = await this.readSnapshot(on)

    if (!read.ok) {
      throw new UnavailableError("organization_unavailable", "organization_unavailable", {
        cause: read.cause,
      })
    }

    const unit = organizationUnitPeriods.findActiveOrganizationUnitOn(read.snapshot.units, id, on)

    return unit ? { unit, revision: read.snapshot.revision } : null
  }

  async isActiveOn(id: string, on: CalendarDate) {
    return (await this.findActiveOn(id, on)) !== null
  }

  private async revision(): Promise<number> {
    const pending = await this.c.var.database
      .select({ id: organizationChangeOperations.id })
      .from(organizationChangeOperations)
      .where(eq(organizationChangeOperations.status, "PENDING"))
      .limit(1)

    if (pending.length !== 0) {
      throw new InvalidOrganizationLifecycleStateError()
    }

    const rows = await this.c.var.database
      .select({ revision: organizationLifecycleStates.revision })
      .from(organizationLifecycleStates)
      .where(eq(organizationLifecycleStates.id, 1))
      .limit(2)

    const revision = rows[0]?.revision

    if (
      rows.length !== 1 ||
      revision === undefined ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    ) {
      throw new InvalidOrganizationLifecycleStateError()
    }

    return revision
  }

  async readRevision(): Promise<OrganizationRevisionReadResult> {
    try {
      return { ok: true, revision: await this.revision() }
    } catch (cause) {
      return { ok: false, cause }
    }
  }

  async readSnapshot(asOf: CalendarDate): Promise<OrganizationUnitSnapshotReadResult> {
    try {
      const revision = await this.revision()

      const rows = await this.c.var.database
        .select()
        .from(organizationUnitPeriodVersions)
        .orderBy(
          asc(organizationUnitPeriodVersions.periodId),
          asc(organizationUnitPeriodVersions.revision),
        )

      if ((await this.revision()) !== revision) {
        throw new WorkforceSnapshotChangedError()
      }

      return {
        ok: true,
        snapshot: projectOrganizationUnitSnapshot({ revision, asOf, rows }),
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
