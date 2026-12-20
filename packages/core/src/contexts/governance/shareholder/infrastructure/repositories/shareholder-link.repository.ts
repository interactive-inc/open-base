import { sql } from "drizzle-orm"
import { z } from "zod"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import {
  shareholderLinkCommandSchema,
  type ShareholderLinkCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: links, target: "shareholder_link" }
const storedSchema = shareholderLinkCommandSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した株主の識別子を除く。 */
const parse = (row: { snapshot_json: string }): ShareholderLinkCommand => {
  const { id: _, ...command } = storedSchema.parse(JSON.parse(row.snapshot_json))
  return command
}

export class ShareholderLinkRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 一つの記載の結び付けのすべての版を、記録した人と時刻とともに返す。読んだ版を監査に残す。 */
  history(shareholderId: string) {
    return readCatalogRevisions<ShareholderLinkCommand & { id: string }>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      { id: shareholderId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 同じ冪等キーで記録した版と、記載の結び付けの最新の版。 */
  async load(shareholderId: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, links, {
      id: shareholderId,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(link: ShareholderLinkEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = { id: link.snapshot.shareholder_id, ...link.snapshot }
    return saveCatalogRevision(this.c, storage, { command, key, references })
  }
}
