import { ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { expect, test } from "vitest"
import { RecordShareholderLink } from "@open-base/core/governance/shareholder/application/record-shareholder-link"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"
import type { ShareholderLinkEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-link.entity"
import {
  nextId,
  shareholderOf,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

function fake(shareholder: ReturnType<typeof shareholderOf> | null) {
  const saved: ShareholderLinkEntity[] = []
  const context = {
    shareholdersRepository: repositoryFake(ShareholderRepository, {
      readLatest: async () =>
        shareholder &&
        new ShareholderEntity({ version: new ShareholderChangeValue(shareholder), recorded: null }),
    }),
    linksRepository: repositoryFake(ShareholderLinkRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (link: ShareholderLinkEntity) => {
        saved.push(link)
        return { id: link.id, revision: 1 }
      },
    }),
  }
  return { context, saved }
}

const linkOf = (shareholderId: string) => ({
  shareholder_id: shareholderId,
  expected_revision: 0,
  subject: { type: "organization" as const, organization_id: nextId() },
  evidence: "corporate_number" as const,
  evidence_note: "Checked the corporate number",
  reason: "Same company",
})

test("人の本人の結び付けは相手を確かめてから保存し、相手か記載が無ければ記録しない", async () => {
  const entry = shareholderOf({ kind: "corporation" })
  const linked = fake(entry)
  expect(
    await new RecordShareholderLink(unitContext, {
      ...linked.context,
    }).execute({ ...linkOf(entry.id), decidedByHuman: true, isSubjectKnown: true, key: "key" }),
  ).toEqual({ id: entry.id, revision: 1 })
  expect(linked.saved).toHaveLength(1)
  const unknown = fake(entry)
  const organizationNotFound = await new RecordShareholderLink(
    unitContext,
    unknown.context,
  ).execute({ ...linkOf(entry.id), decidedByHuman: true, isSubjectKnown: false, key: "key" })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const personNotFound = await new RecordShareholderLink(unitContext, unknown.context).execute({
    ...linkOf(entry.id),
    subject: { type: "person", person_id: nextId() },
    decidedByHuman: true,
    isSubjectKnown: false,
    key: "key",
  })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  expect(unknown.saved).toEqual([])
  const missing = fake(null)
  const shareholderNotFound = await new RecordShareholderLink(unitContext, {
    ...missing.context,
  }).execute({ ...linkOf(entry.id), decidedByHuman: true, isSubjectKnown: true, key: "key" })
  expect(shareholderNotFound).toBeInstanceOf(NotFoundError)
  expect(shareholderNotFound).toMatchObject({ code: "shareholder_not_found" })
  const agent = fake(entry)
  const shareholderHumanDecisionRequired = await new RecordShareholderLink(unitContext, {
    ...agent.context,
  }).execute({
    ...linkOf(entry.id),
    decidedByHuman: false,
    isSubjectKnown: true,
    key: "key",
  })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect([...missing.saved, ...agent.saved]).toEqual([])
})
