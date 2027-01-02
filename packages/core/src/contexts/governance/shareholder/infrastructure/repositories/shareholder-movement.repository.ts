import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { shareholderMovements as movements } from "@open-base/core/database/schema/governance/shareholder"
import { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: movements, target: "shareholder_movement" }

/** 保存した異動のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  kind: z.enum(["transfer", "issuance", "cancellation", "split", "consolidation", "other"]),
  effective_on: z.string(),
  lines: z.array(
    z.strictObject({
      shareholder_id: z.string(),
      class_id: z.string(),
      shares: z.number(),
      acquired_on: z.string().nullable(),
      certificate_numbers: z.array(z.string()),
    }),
  ),
  evidence: z.array(
    z.discriminatedUnion("type", [
      z.strictObject({
        type: z.literal("attachment"),
        attachment_id: z.string(),
        sha256: z.string(),
      }),
      z.strictObject({ type: z.literal("document"), description: z.string() }),
    ]),
  ),
  decision: z
    .strictObject({ decided_on: z.string(), decided_by: z.string(), reference: z.string() })
    .nullable(),
  note: z.string().nullable(),
})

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
    const page = omitKeys(query, ["shareholder_id", "class_id"])

    const line = (path: string, value: string | undefined) =>
      value === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line
              WHERE json_extract(line.value, ${path}) = ${value})`,
          ]

    const filters = [
      ...line("$.shareholder_id", query.shareholder_id),
      ...line("$.class_id", query.class_id),
    ]

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history: false },
    )
  }

  /**
   * すべての異動を記録した順に読む。異動を確かめ、ある日の持株を求めるための読み取りで、監査に残すのは返す記録を決めた呼び出し側。
   * 読んだ数を保存と同じバッチで確かめると、読んだ後に足された異動を見落とさない。
   */
  async readAll(): Promise<ShareholderMovementEntity[]> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }

    const rows: Array<
      Omit<z.infer<typeof rowSchema>, "expected_revision"> & { recorded_at: string }
    > = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return rows
          .toSorted(
            (left, right) =>
              left.recorded_at.localeCompare(right.recorded_at) || left.id.localeCompare(right.id),
          )
          .map((row) => this.toEntity(row))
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 異動を足す。`recordedCount` は持株を確かめたときに記録済みだった異動の数で、変わっていないことを同じバッチで確かめる。
   * 増えていれば、確かめた持株が古い。根拠の添付は、記録する本人のものとして確かめて同じバッチで紐付ける。
   */
  async save(movement: ShareholderMovementEntity, key: string, recordedCount: number) {
    const links = await new SystemAttachmentLinks(this.c).prepare({
      attachments: movement.version.evidence.filter((item) => item.type === "attachment"),
    })

    if (links instanceof ApplicationError) {
      return links
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(movement),
      key,
      references: [
        batchGuard(this.c.env.DB, sql`(SELECT count(*) FROM ${movements}) = ${recordedCount}`),
        ...links,
      ],
    })
  }

  private toRow(movement: ShareholderMovementEntity): z.infer<typeof rowSchema> {
    return {
      id: movement.id,
      expected_revision: 0,
      kind: movement.version.kind,
      effective_on: movement.version.effective_on,
      lines: movement.version.lines,
      evidence: movement.version.evidence,
      decision: movement.version.decision,
      note: movement.version.note,
    }
  }

  /** 保存したJSONから異動を組み立てる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(stored.snapshot_json)))
  }

  private toEntity(row: Omit<z.infer<typeof rowSchema>, "expected_revision">) {
    return new ShareholderMovementEntity({
      version: new ShareholderMovementValue({
        id: row.id,
        expected_revision: 0,
        kind: row.kind,
        effective_on: row.effective_on,
        lines: row.lines,
        evidence: row.evidence,
        decision: row.decision,
        note: row.note,
      }),
    })
  }
}
