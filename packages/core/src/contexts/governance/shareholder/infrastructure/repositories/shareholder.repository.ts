import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderRevisions as shareholders } from "@open-base/core/database/schema/governance/shareholder"
import type { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import {
  shareholderRegisterRules,
  type StoredShareholder,
} from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"
import { shareholderViewRules } from "@open-base/core/governance/shareholder/lib/shareholder-view-rules"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: shareholders, target: "shareholder" }

/** 名簿の記載の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  kind: z.enum(["individual", "corporation"]),
  name: shareholderFieldsRules.asGiven(300),
  address: shareholderFieldsRules.asGiven(500),
  effective_on: shareholderFieldsRules.date,
  reason: shareholderFieldsRules.text(1000),
})

type ShareholderRecord = Readonly<z.infer<typeof recordSchema>>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

/**
 * 監査に残す対象の名前。個人の株主の氏名と住所を返しうる読み取りは `shareholder_personal` に分け、誰がいつ個人の
 * 情報を読んだかを後から絞り込めるようにする。
 */
const shareholderDisclosureTarget = (personal: boolean) =>
  personal ? "shareholder_personal" : "shareholder"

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
    const rows = await this.c.var.revisions.read<ShareholderRecord>(
      { ...storage, target: shareholderDisclosureTarget(personal), predicate: () => sql`0` },
      query,
    )

    return rows.map((row) => shareholderViewRules.viewShareholder(row, personal))
  }

  /**
   * すべての記載のすべての版を、記載ごとに版の昇順で読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側（`disclose`）。
   */
  async readAll(): Promise<Map<string, StoredShareholder[]>> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const rows: StoredShareholder[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<ShareholderRecord>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return shareholderRegisterRules.groupVersions(rows)
      }
    }
  }

  /** 返す記載の識別子と版を、返す前に監査に残す。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>, personal: boolean) {
    return this.c.var.revisions.access.disclose(shareholderDisclosureTarget(personal), records)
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

    return row ? parse(row) : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(shareholders, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(shareholder: ShareholderEntity, key: string) {
    const command = {
      id: shareholder.id,
      expected_revision: shareholder.baseRevision,
      kind: shareholder.kind,
      name: shareholder.name,
      address: shareholder.address,
      effective_on: shareholder.effectiveOn,
      reason: shareholder.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
