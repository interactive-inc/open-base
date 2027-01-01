import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { and, sql } from "drizzle-orm"
import { drivingActivityRevisions as records } from "@open-base/core/database/schema/safety/driving"
import { DrivingActivityEntity } from "@open-base/core/safety/driving/domain/entities/driving-activity.entity"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"

const storage = { table: records, target: "driving_activity" }

/** 一覧も履歴も、運転者本人とその版の交代運転者、管理者か全員の確認を読める人だけに返す。 */
export class DrivingActivityRepository {
  constructor(private readonly c: Context) {}

  list(
    query: CatalogQuery & { vehicle_id?: string; kind?: string },
    access: Readonly<{ all: boolean; employeeId: string; today: string }>,
  ) {
    return this.c.var.revisions.read<DrivingActivityEntity["version"]>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          query.vehicle_id
            ? sql`json_extract(current.snapshot_json,'$.vehicle_id')=${query.vehicle_id}`
            : undefined,
          query.kind ? sql`json_extract(current.snapshot_json,'$.kind')=${query.kind}` : undefined,
          access.all
            ? undefined
            : sql`(json_extract(current.snapshot_json,'$.driver_employee_id')=${access.employeeId}
        OR json_extract(current.snapshot_json,'$.relief_driver_employee_id')=${access.employeeId}
        OR ${DrivingManagerRepository.activeOn(access.employeeId, access.today)})`,
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const revisions = await this.c.var.revisions.load(records, { id, key, compare: "latest" })

    return {
      replay: revisions.replay
        ? new DrivingActivityEntity({ version: JSON.parse(revisions.replay.snapshot_json) })
        : null,
      current: revisions.current
        ? new DrivingActivityEntity({ version: JSON.parse(revisions.current.snapshot_json) })
        : null,
    }
  }

  async latest(id: string) {
    const rows = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${records} WHERE record_id=${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const row = rows[0]?.results[0]

    return row ? new DrivingActivityEntity({ version: JSON.parse(row.snapshot_json) }) : null
  }

  save(
    activity: DrivingActivityEntity,
    key: string,
    employeeId: string,
    today: string,
    plan: Readonly<{ id: string; revision: number }> | null,
  ) {
    const references = [
      batchGuard(this.c.env.DB, DrivingManagerRepository.activeOn(employeeId, today)),
    ]

    if (plan) {
      references.push(
        batchGuard(
          this.c.env.DB,
          sql`(SELECT max(revision) FROM ${records} WHERE record_id=${plan.id})=${plan.revision}`,
        ),
      )
    }

    return this.c.var.revisions.save(storage, { command: activity.version, key, references })
  }
}
