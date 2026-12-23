import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { shareholderLinkRevisions as links } from "@open-base/core/database/schema/governance/shareholder"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"

const storage = { table: links, target: "shareholder_link" }

/** 結び付けの行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  shareholder_id: shareholderFieldsRules.id,
  expected_revision: shareholderFieldsRules.revision,
  subject: z
    .discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: shareholderFieldsRules.id }),
      z.strictObject({
        type: z.literal("organization"),
        organization_id: shareholderFieldsRules.id,
      }),
    ])
    .nullable(),
  evidence: z.enum(["document", "meeting", "call", "self_declared", "corporate_number", "other"]),
  evidence_note: shareholderFieldsRules.text(500),
  reason: shareholderFieldsRules.text(1000),
  id: z.uuid(),
})

type ShareholderLinkRecord = Readonly<z.infer<typeof recordSchema>>

/** 保存した版から、記録の識別子として足した株主の識別子を除く。 */
const parse = (row: { snapshot_json: string }) =>
  omitKeys(recordSchema.parse(JSON.parse(row.snapshot_json)), ["id"])

export class ShareholderLinkRepository {
  constructor(private readonly c: Context) {}

  /** 一つの記載の結び付けのすべての版を、記録した人と時刻とともに返す。読んだ版を監査に残す。 */
  history(shareholderId: string) {
    return this.c.var.revisions.read<ShareholderLinkRecord>(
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

  save(link: ShareholderLinkEntity, key: string) {
    const command = {
      id: link.shareholderId,
      shareholder_id: link.shareholderId,
      expected_revision: link.baseRevision,
      subject: link.subject,
      evidence: link.evidence,
      evidence_note: link.evidenceNote,
      reason: link.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
