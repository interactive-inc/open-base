import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { committeeRevisions as committees } from "@open-base/core/database/schema/safety/committee"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: committees, target: "committee" }

const committeeMemberSchema = z.strictObject({
  employee_id: z.string(),
  seat: z.enum([
    "chair",
    "safety_manager",
    "health_supervisor",
    "occupational_physician",
    "safety_experienced",
    "health_experienced",
    "measurement_expert",
    "other",
  ]),
  recommended: z.boolean(),
})

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum(["safety", "health", "safety_and_health"]),
  name: z.string(),
  workplace: z.string(),
  members: z.array(committeeMemberSchema),
  status: z.enum(["active", "dissolved"]),
  reason: z.string().nullable(),
})

/** 委員会の構成の版。読んだ識別子と版をSystemの監査に残す。 */
export class CommitteeRepository {
  constructor(private readonly c: Context) {}

  /** 委員会の最新の版か、一つの委員会のすべての版を一覧する。名前で検索できる。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(committees, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? this.restore(replay.snapshot_json) : null,
      state: await this.readState(id),
    }
  }

  /** 委員会の最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${committees}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  save(committee: CommitteeEntity, key: string) {
    const command = {
      id: committee.id,
      expected_revision: committee.baseRevision,
      kind: committee.kind,
      name: committee.name,
      workplace: committee.workplace,
      members: committee.members,
      status: committee.status,
      reason: committee.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return CommitteeEntity.from(new CommitteeChangeValue(rowSchema.parse(JSON.parse(snapshotJson))))
  }
}
