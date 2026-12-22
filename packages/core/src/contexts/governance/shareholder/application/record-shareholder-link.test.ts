import { ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { type ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { expect, test } from "vitest"
import { RecordShareholderLink } from "@open-base/core/governance/shareholder/application/record-shareholder-link"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import {
  nextId,
  shareholderOf,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

function fake(shareholder: Readonly<ShareholderChangeValue> | null, decidedByHuman = true) {
  const saved: Array<{ link: ShareholderLinkEntity; references: readonly unknown[] }> = []
  const checks: string[] = []
  const context = {
    shareholdersRepository: repositoryFake(ShareholderRepository, {
      readLatest: async () => shareholder,
    }),
    linksRepository: repositoryFake(ShareholderLinkRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (link: ShareholderLinkEntity, _key: string, references: readonly object[]) => {
        saved.push({ link, references })
        return { id: link.shareholderId, revision: 1 }
      },
    }),
  }
  const preparation = {
    decidedByHuman,
    checkSubject: async (subject: { type: string }) => {
      checks.push(subject.type)
      return [fakeWriteEffect({ name: "known" })]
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
    await new RecordShareholderLink(unitContext, {
      ...linked.context,
      ...linked.preparation,
    }).execute({ ...linkOf(entry.id), key: "key" }),
  ).toEqual({ id: entry.id, revision: 1 })
  expect(linked.checks).toEqual(["organization"])
  expect(linked.saved.map((item) => item.references)).toEqual([[{ name: "known" }]])
  const missing = fake(null)
  const shareholderNotFound = await new RecordShareholderLink(unitContext, {
    ...missing.context,
    ...missing.preparation,
  }).execute({ ...linkOf(entry.id), key: "key" })
  expect(shareholderNotFound).toBeInstanceOf(NotFoundError)
  expect(shareholderNotFound).toMatchObject({ code: "shareholder_not_found" })
  const agent = fake(entry, false)
  const shareholderHumanDecisionRequired = await new RecordShareholderLink(unitContext, {
    ...agent.context,
    ...agent.preparation,
  }).execute({
    ...linkOf(entry.id),
    key: "key",
  })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect([...missing.saved, ...agent.saved]).toEqual([])
  expect(agent.checks).toEqual([])
})
