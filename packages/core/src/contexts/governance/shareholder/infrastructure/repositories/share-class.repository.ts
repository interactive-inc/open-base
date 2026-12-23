import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderClassRevisions as classes } from "@open-base/core/database/schema/governance/shareholder"
import { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"

const storage = { table: classes, target: "shareholder_class" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  issued_shares: z.number(),
  effective_on: z.string(),
  reason: z.string(),
})

/** 一度に読む版の数。 */
const PAGE = 500

export class ShareClassRepository {
  constructor(private readonly c: Context) {}

  /** 種類の最新の版か、一つの種類のすべての版を返す。読んだ識別子と版を監査に残す。 */
  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  /**
   * すべての種類のすべての版を読む。異動を確かめ、ある日の名簿を組み立てるための読み取りで、
   * 返す前に読んだ記録を監査に残すのは呼び出し側。
   */
  async readAll(): Promise<ShareClassEntity[]> {
    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const versions: ShareClassEntity[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0` },
          { offset, limit: PAGE, history: true },
        )

      versions.push(
        ...page.map((row) => this.toEntity({ ...row, expected_revision: row.revision - 1 })),
      )

      if (page.length < PAGE) {
        return versions
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(classes, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(shareClass: ShareClassEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(shareClass), key })
  }

  private toRow(shareClass: ShareClassEntity): z.infer<typeof rowSchema> {
    return {
      id: shareClass.id,
      expected_revision: shareClass.version.expected_revision,
      name: shareClass.version.name,
      issued_shares: shareClass.version.issued_shares,
      effective_on: shareClass.version.effective_on,
      reason: shareClass.version.reason,
    }
  }

  /** 保存したJSONから種類の版を組み立てる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(stored.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new ShareClassEntity({
      version: new ShareClassValue({
        id: row.id,
        expected_revision: row.expected_revision,
        name: row.name,
        issued_shares: row.issued_shares,
        effective_on: row.effective_on,
        reason: row.reason,
      }),
    })
  }
}
