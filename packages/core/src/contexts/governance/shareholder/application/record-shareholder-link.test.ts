import { ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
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

function fake(shareholder: Readonly<ShareholderChangeValue> | null, known = true) {
  const saved: ShareholderLinkEntity[] = []
  const checks: string[] = []
  const context = {
    shareholdersRepository: repositoryFake(ShareholderRepository, {
      readLatest: async () => shareholder,
    }),
    linksRepository: repositoryFake(ShareholderLinkRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (link: ShareholderLinkEntity) => {
        saved.push(link)
        return { id: link.shareholderId, revision: 1 }
      },
    }),
    isKnownPerson: repositoryFake(IsKnownPerson, {
      execute: async () => {
        checks.push("person")
        return known
      },
    }),
    isKnownOrganization: repositoryFake(IsKnownOrganization, {
      execute: async () => {
        checks.push("organization")
        return known
      },
    }),
  }
  return { context, saved, checks }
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
    }).execute({ ...linkOf(entry.id), decidedByHuman: true, key: "key" }),
  ).toEqual({ id: entry.id, revision: 1 })
  expect(linked.checks).toEqual(["organization"])
  expect(linked.saved).toHaveLength(1)
  const unknown = fake(entry, false)
  const organizationNotFound = await new RecordShareholderLink(
    unitContext,
    unknown.context,
  ).execute({ ...linkOf(entry.id), decidedByHuman: true, key: "key" })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  expect(unknown.saved).toEqual([])
  const missing = fake(null)
  const shareholderNotFound = await new RecordShareholderLink(unitContext, {
    ...missing.context,
  }).execute({ ...linkOf(entry.id), decidedByHuman: true, key: "key" })
  expect(shareholderNotFound).toBeInstanceOf(NotFoundError)
  expect(shareholderNotFound).toMatchObject({ code: "shareholder_not_found" })
  const agent = fake(entry)
  const shareholderHumanDecisionRequired = await new RecordShareholderLink(unitContext, {
    ...agent.context,
  }).execute({
    ...linkOf(entry.id),
    decidedByHuman: false,
    key: "key",
  })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect([...missing.saved, ...agent.saved]).toEqual([])
  expect(agent.checks).toEqual([])
})
