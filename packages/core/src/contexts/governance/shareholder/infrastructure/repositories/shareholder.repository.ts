import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderRevisions as shareholders } from "@open-base/core/database/schema/governance/shareholder"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: shareholders, target: "shareholder" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum(["individual", "corporation"]),
  name: z.string(),
  address: z.string(),
  effective_on: z.string(),
  reason: z.string(),
})

/** 版を記録した主体と時刻。 */
type Recorded = Readonly<{ actor_account_id: string; request_id: string; recorded_at: string }>

/** 一度に読む版の数。 */
const PAGE = 500

export class ShareholderRepository {
  constructor(private readonly c: Context) {}

  /**
   * 名簿の記載の最新の版か、一つの記載のすべての版を、読む人の権限で絞って返す。名前や住所では検索させない。読んだ
   * 識別子と版を監査に残す。
   */
  async list(
    query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>,
    personal: boolean,
  ) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, target: this.targetOf(personal), predicate: () => sql`0` },
      query,
    )

    return rows.map((row) => this.recorded(row).disclosedTo({ personal }))
  }

  /**
   * すべての記載のすべての版を読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側（`disclose`）。
   */
  async readAll(): Promise<ShareholderEntity[]> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const versions: ShareholderEntity[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      versions.push(...page.map((row) => this.recorded(row)))

      if (page.length < PAGE) {
        return versions
      }
    }
  }

  /** 返す記載の識別子と版を、返す前に監査に残す。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>, personal: boolean) {
    return this.c.var.revisions.access.disclose(this.targetOf(personal), records)
  }

  /** 記載の最新の版。記録が無ければ null。 */
  async readLatest(id: string) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${shareholders}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(shareholders, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(shareholder: ShareholderEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(shareholder), key })
  }

  /**
   * 監査に残す対象の名前。個人の株主の氏名と住所を返しうる読み取りは `shareholder_personal` に分け、誰がいつ個人の
   * 情報を読んだかを後から絞り込めるようにする。
   */
  private targetOf(personal: boolean) {
    return personal ? "shareholder_personal" : "shareholder"
  }

  private toRow(shareholder: ShareholderEntity): z.infer<typeof rowSchema> {
    return {
      id: shareholder.id,
      expected_revision: shareholder.version.expected_revision,
      kind: shareholder.version.kind,
      name: shareholder.version.name,
      address: shareholder.version.address,
      effective_on: shareholder.version.effective_on,
      reason: shareholder.version.reason,
    }
  }

  /** 保存したJSONから記載の版を組み立てる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(stored.snapshot_json)), null)
  }

  /** 一覧で読んだ行から、記録した主体と時刻の付いた記載の版を組み立てる。 */
  private recorded(
    row: Omit<z.infer<typeof rowSchema>, "expected_revision"> & Recorded & { revision: number },
  ) {
    return this.toEntity({ ...row, expected_revision: row.revision - 1 }, row)
  }

  private toEntity(row: z.infer<typeof rowSchema>, recorded: Recorded | null) {
    return new ShareholderEntity({
      version: new ShareholderChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        kind: row.kind,
        name: row.name,
        address: row.address,
        effective_on: row.effective_on,
        reason: row.reason,
      }),
      recorded: recorded && {
        accountId: recorded.actor_account_id,
        requestId: recorded.request_id,
        at: recorded.recorded_at,
      },
    })
  }
}
