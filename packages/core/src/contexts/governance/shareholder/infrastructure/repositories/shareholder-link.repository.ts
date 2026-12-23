import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder"
import { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import { ShareholderLinkValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"

const storage = { table: links, target: "shareholder_link" }

/** 保存した版のJSONの形。`id` は台帳の記録の識別子で、株主の識別子と同じ値を持つ。 */
const rowSchema = z.strictObject({
  id: z.string(),
  shareholder_id: z.string(),
  expected_revision: z.number(),
  subject: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: z.string() }),
      z.strictObject({ type: z.literal("organization"), organization_id: z.string() }),
    ])
    .nullable(),
  evidence: z.enum(["document", "meeting", "call", "self_declared", "corporate_number", "other"]),
  evidence_note: z.string(),
  reason: z.string(),
})

export class ShareholderLinkRepository {
  constructor(private readonly c: Context) {}

  /** 一つの記載の結び付けのすべての版を、記録した人と時刻とともに返す。読んだ版を監査に残す。 */
  history(shareholderId: string) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(link: ShareholderLinkEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(link), key })
  }

  private toRow(link: ShareholderLinkEntity): z.infer<typeof rowSchema> {
    return {
      id: link.id,
      shareholder_id: link.version.shareholder_id,
      expected_revision: link.version.expected_revision,
      subject: link.version.subject,
      evidence: link.version.evidence,
      evidence_note: link.version.evidence_note,
      reason: link.version.reason,
    }
  }

  /** 保存したJSONから結び付けの版を組み立てる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new ShareholderLinkEntity({ version: new ShareholderLinkValue(omitKeys(row, ["id"])) })
  }
}
