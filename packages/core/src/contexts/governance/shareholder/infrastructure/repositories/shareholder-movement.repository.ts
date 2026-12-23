import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { shareholderMovements as movements } from "@open-base/core/database/schema/governance/shareholder"
import type { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import type { StoredShareholderMovement } from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: movements, target: "shareholder_movement" }

const certificateNumberSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z-]{0,39}$/u, "certificate")

const lineSchema = z
  .strictObject({
    shareholder_id: shareholderFieldsRules.id,
    class_id: shareholderFieldsRules.id,
    shares: z
      .number()
      .int()
      .min(-shareholderFieldsRules.MAX_SHARES)
      .max(shareholderFieldsRules.MAX_SHARES)
      .refine((value) => value !== 0, "zero"),
    acquired_on: shareholderFieldsRules.date.nullable(),
    certificate_numbers: shareholderFieldsRules.distinct(certificateNumberSchema, 0, 1000),
  })
  .refine(
    (line) => line.shares > 0 === (line.acquired_on !== null),
    "an increase has the acquired date and a decrease does not",
  )

const evidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: shareholderFieldsRules.id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: shareholderFieldsRules.text(500) }),
])

const decisionSchema = z.strictObject({
  decided_on: shareholderFieldsRules.date,
  decided_by: shareholderFieldsRules.text(200),
  reference: shareholderFieldsRules.text(500),
})

/** 株式の異動の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z
  .strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: z.literal(0),
    kind: z.enum(["transfer", "issuance", "cancellation", "split", "consolidation", "other"]),
    effective_on: shareholderFieldsRules.date,
    lines: z.array(lineSchema).min(1).max(1000),
    evidence: shareholderFieldsRules.distinct(evidenceSchema, 1, 20),
    decision: decisionSchema.nullable(),
    note: shareholderFieldsRules.text(1000).nullable(),
  })
  .refine(
    (movement) =>
      new Set(movement.lines.map((line) => `${line.shareholder_id}:${line.class_id}`)).size ===
      movement.lines.length,
    "one line per shareholder and class",
  )
  .refine(
    (movement) => movement.lines.every((line) => (line.acquired_on ?? "") <= movement.effective_on),
    "the acquired date is not after the effective date",
  )

type ShareholderMovementRecord = Readonly<z.infer<typeof recordSchema>>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む記録の数。 */
const PAGE = 500

export class ShareholderMovementRepository {
  constructor(private readonly c: Context) {}

  /**
   * 異動を一覧する。株主か種類を指せば、その行を含む異動だけを返す。読んだ識別子を監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      shareholder_id?: string
      class_id?: string
      offset: number
      limit: number
    }>,
  ) {
    const shareholder_id = query.shareholder_id
    const class_id = query.class_id
    const page = omitKeys(query, ["shareholder_id", "class_id"])

    const line = (path: string, value: string | undefined) =>
      value === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line
              WHERE json_extract(line.value, ${path}) = ${value})`,
          ]

    const filters = [...line("$.shareholder_id", shareholder_id), ...line("$.class_id", class_id)]

    return this.c.var.revisions.read<ShareholderMovementRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history: false },
    )
  }

  /**
   * すべての異動を読む。異動を確かめ、ある日の持株を求めるための読み取りで、監査に残すのは返す記録を決めた呼び出し側。
   * 読んだ数を保存と同じバッチで確かめると、読んだ後に足された異動を見落とさない。
   */
  async readAll(): Promise<StoredShareholderMovement[]> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const rows: StoredShareholderMovement[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<ShareholderMovementRecord>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return rows
      }
    }
  }

  /** 記録済みの異動の最後の有効日。異動が無ければ null。 */
  async readLatestEffectiveOn(): Promise<string | null> {
    const result = (
      await this.c.env.DB.batch<{ effective_on: string | null }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT max(json_extract(${movements.snapshotJson}, '$.effective_on')) AS effective_on
          FROM ${movements}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.effective_on ?? null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(movements, {
      id,
      key,
      compare: "first",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 異動を足す。持株を確かめたときの異動の数が変わっていないことを、同じバッチで確かめる。 */
  save(movement: ShareholderMovementEntity, key: string) {
    const command = {
      id: movement.id,
      expected_revision: 0 as const,
      kind: movement.kind,
      effective_on: movement.effectiveOn,
      lines: movement.lines,
      evidence: movement.evidence,
      decision: movement.decision,
      note: movement.note,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`(SELECT count(*) FROM ${movements}) = ${movement.recordedCount}`,
        ),
      ],
    })
  }
}
