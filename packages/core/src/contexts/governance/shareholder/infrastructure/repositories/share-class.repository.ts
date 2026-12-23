import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderClassRevisions as classes } from "@open-base/core/database/schema/governance/shareholder"
import type { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import {
  shareholderRegisterRules,
  type StoredShareClass,
} from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"

const storage = { table: classes, target: "shareholder_class" }

/** 株式の種類の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  name: shareholderFieldsRules.text(100),
  issued_shares: z.number().int().min(0).max(shareholderFieldsRules.MAX_SHARES),
  effective_on: shareholderFieldsRules.date,
  reason: shareholderFieldsRules.text(1000),
})

type ShareClassRecord = Readonly<z.infer<typeof recordSchema>>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class ShareClassRepository {
  constructor(private readonly c: Context) {}

  /** 種類の最新の版か、一つの種類のすべての版を返す。読んだ識別子と版を監査に残す。 */
  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<ShareClassRecord>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  /**
   * すべての種類のすべての版を、種類ごとに版の昇順で読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側。
   */
  async readAll(): Promise<Map<string, StoredShareClass[]>> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const rows: StoredShareClass[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<ShareClassRecord>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return shareholderRegisterRules.groupVersions(rows)
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(classes, {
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

  save(shareClass: ShareClassEntity, key: string) {
    const command = {
      id: shareClass.id,
      expected_revision: shareClass.baseRevision,
      name: shareClass.name,
      issued_shares: shareClass.issuedShares,
      effective_on: shareClass.effectiveOn,
      reason: shareClass.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
