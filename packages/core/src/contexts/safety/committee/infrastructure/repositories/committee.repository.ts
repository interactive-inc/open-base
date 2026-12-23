import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { committeeRevisions as committees } from "@open-base/core/database/schema/safety/committee"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: committees, target: "committee" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

const committeeMemberSchema = z.strictObject({
  employee_id: id,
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

/** 保存した一つの版。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(["safety", "health", "safety_and_health"]),
    name: text(200),
    workplace: text(200),
    members: z.array(committeeMemberSchema).min(1).max(100),
    status: z.enum(["active", "dissolved"]),
    reason: text(1000).nullable(),
  })
  .refine(
    (value) =>
      new Set(value.members.map((member) => member.employee_id)).size === value.members.length,
    { message: "duplicate member", path: ["members"] },
  )

type CommitteeRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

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
    return this.c.var.revisions.read<CommitteeRecord>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(committees, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 委員会の最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${committees}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? { committee: parse(row), revision: row.revision } : null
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
}
