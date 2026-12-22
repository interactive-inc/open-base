import {
  ShareClassValue,
  type ShareClassCommand,
} from "@open-base/core/governance/shareholder/domain/values/share-class.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shareholderClassRevisions as classes } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import type { ShareClassEntity } from "@open-base/core/governance/shareholder/domain/entities/share-class.entity"
import {
  shareholderRegisterRules,
  type StoredShareClass,
} from "@open-base/core/governance/shareholder/lib/shareholder-register-rules"

const storage = { table: classes, target: "shareholder_class" }
const parse = (row: { snapshot_json: string }) =>
  ShareClassValue.schema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class ShareClassRepository {
  constructor(private readonly c: Context) {}

  /** 種類の最新の版か、一つの種類のすべての版を返す。読んだ識別子と版を監査に残す。 */
  list(query: Readonly<{ id?: string; history: boolean; offset: number; limit: number }>) {
    return this.c.var.revisions.read<ShareClassCommand>(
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
        .read<ShareClassCommand>(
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
