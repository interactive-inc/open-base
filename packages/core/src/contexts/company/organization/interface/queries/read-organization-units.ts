import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { InvalidOrganizationLifecycleStateError } from "@open-base/core/company/organization/domain/errors"
import { WorkforceSnapshotChangedError } from "@open-base/core/company/workforce/domain/errors"
import {
  organizationChangeOperations,
  organizationLifecycleStates,
  organizationUnitPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { asc, eq } from "drizzle-orm"

type ReadFailure = Readonly<{ ok: false; cause: unknown }>

/** 追記式の台帳から、組織単位の期間を版と一緒に読む。 */
export class ReadOrganizationUnits {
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

    const unit = read.snapshot.findActiveOn(id, on)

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

  async readRevision(): Promise<Readonly<{ ok: true; revision: number }> | ReadFailure> {
    try {
      return { ok: true, revision: await this.revision() }
    } catch (cause) {
      return { ok: false, cause }
    }
  }

  async readSnapshot(
    asOf: CalendarDate,
  ): Promise<Readonly<{ ok: true; snapshot: OrganizationUnitSnapshotValue }> | ReadFailure> {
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
        snapshot: OrganizationUnitSnapshotValue.restore({ revision, asOf, history: rows }),
      }
    } catch (cause) {
      return { ok: false, cause }
    }
  }
}
