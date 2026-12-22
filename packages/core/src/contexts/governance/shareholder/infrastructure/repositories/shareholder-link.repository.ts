import {
  ShareholderLinkValue,
  type ShareholderLinkCommand,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"

const storage = { table: links, target: "shareholder_link" }
const storedSchema = ShareholderLinkValue.schema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した株主の識別子を除く。 */
const parse = (row: { snapshot_json: string }): ShareholderLinkCommand => {
  const command = omitKeys(storedSchema.parse(JSON.parse(row.snapshot_json)), ["id"])
  return command
}

export class ShareholderLinkRepository {
  constructor(private readonly c: Context) {}

  /** 一つの記載の結び付けのすべての版を、記録した人と時刻とともに返す。読んだ版を監査に残す。 */
  history(shareholderId: string) {
    return this.c.var.revisions.read<ShareholderLinkCommand & { id: string }>(
      { ...storage, predicate: () => sql`0` },
      { id: shareholderId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 同じ冪等キーで記録した版と、記載の結び付けの最新の版。 */
  async load(shareholderId: string, key: string) {
    const loaded = await this.c.var.revisions.load(links, {
      id: shareholderId,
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

  save(link: ShareholderLinkEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: link.shareholderId,
      shareholder_id: link.shareholderId,
      expected_revision: link.baseRevision,
      subject: link.subject,
      evidence: link.evidence,
      evidence_note: link.evidenceNote,
      reason: link.reason,
    }
    return this.c.var.revisions.save(storage, { command, key, references })
  }
}
