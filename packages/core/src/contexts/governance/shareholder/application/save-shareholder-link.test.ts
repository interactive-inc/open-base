import { expect, test } from "vitest"
import { saveShareholderLink } from "@open-base/core/governance/shareholder/application/save-shareholder-link"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import type { ShareholderCommand } from "@open-base/core/governance/shareholder/domain/shareholder-command"
import {
  nextId,
  shareholderOf,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

function fake(shareholder: ShareholderCommand | null, decidedByHuman = true) {
  const saved: Array<{ link: ShareholderLinkEntity; references: readonly unknown[] }> = []
  const checks: string[] = []
  const context = {
    shareholders: { readLatest: async () => shareholder },
    links: {
      load: async () => ({ replay: null, latest: null }),
      save: async (
        link: ShareholderLinkEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ link, references })
        return { id: link.snapshot.shareholder_id, revision: 1 }
      },
    },
  }
  const preparation = {
    decidedByHuman,
    checkSubject: async (subject: { type: string }) => {
      checks.push(subject.type)
      return [{ name: "known" } as unknown as D1PreparedStatement]
    },
  }
  return { context, preparation, saved, checks }
}

const linkOf = (shareholderId: string) => ({
  shareholder_id: shareholderId,
  expected_revision: 0,
  subject: { type: "organization" as const, organization_id: nextId() },
  evidence: "corporate_number" as const,
  evidence_note: "Checked the corporate number",
  reason: "Same company",
})

test("人の本人の結び付けは相手を確かめる文を保存と同じバッチに並べ、記載が無ければ記録しない", async () => {
  const entry = shareholderOf({ kind: "corporation" })
  const linked = fake(entry)
  expect(
    await saveShareholderLink(linked.context, linkOf(entry.id), "key", linked.preparation),
  ).toEqual({ id: entry.id, revision: 1 })
  expect(linked.checks).toEqual(["organization"])
  expect(linked.saved.map((item) => item.references)).toEqual([[{ name: "known" }]])
  const missing = fake(null)
  expect(
    await saveShareholderLink(missing.context, linkOf(entry.id), "key", missing.preparation),
  ).toBe("shareholder_not_found")
  const agent = fake(entry, false)
  expect(await saveShareholderLink(agent.context, linkOf(entry.id), "key", agent.preparation)).toBe(
    "shareholder_human_decision_required",
  )
  expect([...missing.saved, ...agent.saved]).toEqual([])
  expect(agent.checks).toEqual([])
})
