import type { Context } from "@open-base/core/lib/database/execution-context"
import { licenseAssignmentRevisions as records } from "@open-base/core/database/schema/asset/license"
import { and, asc, eq, gt, notExists, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"

type Props = Readonly<{ employeeId: string }>

/** 最新の版で本人に貸し出している記録の識別子と版だけを返す。 */
export class ListHeldAssignments {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const later = alias(records, "later")

    return this.c.var.database
      .select({ id: records.recordId, revision: records.revision })
      .from(records)
      .where(
        and(
          sql`json_extract(${records.snapshotJson}, '$.employee_id') = ${props.employeeId}`,
          sql`json_extract(${records.snapshotJson}, '$.revoked_on') is null`,
          notExists(
            this.c.var.database
              .select({ id: later.recordId })
              .from(later)
              .where(
                and(eq(later.recordId, records.recordId), gt(later.revision, records.revision)),
              ),
          ),
        ),
      )
      .orderBy(asc(records.recordId))
  }
}
