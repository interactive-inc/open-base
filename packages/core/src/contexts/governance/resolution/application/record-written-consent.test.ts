import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { expect, test } from "vitest"
import { RecordWrittenConsent } from "@open-base/core/governance/resolution/application/record-written-consent"
import type { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  consentOf,
  dateOf,
  now,
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const command = writtenOf()
const entity = WrittenResolutionEntity.change(null, command, {
  today,
  frozen: writtenFrozenOf(command),
  articles: { revision: 1, board_written_resolution: true },
  consents: [],
})
if (entity instanceof ApplicationError) {
  throw entity
}
const proposals = {
  readLatest: async () => ({
    revision: 1,
    snapshot: {
      frozen: entity.frozen,
      articles_revision: entity.articlesRevision,
      id: entity.id,
      expected_revision: entity.baseRevision,
      body: entity.body,
      proposed_on: entity.proposedOn,
      proposer: entity.proposer,
      subject: entity.subject,
      content: entity.content,
      targets: entity.targets,
      auditors: entity.auditors,
      status: entity.status,
      reason: entity.reason,
    },
  }),
}
const preparation = { now, dateOf, decidedByHuman: true }

test("記録済みの意思表示を読んで一人一つを確かめ、再送は記録済みの意思表示を返す", async () => {
  const first = consentOf(command.id, command.targets[0]!.id)
  const saved: WrittenConsentEntity[] = []
  const consents = {
    load: async () => ({ replay: null, existing: null }),
    readFor: async () => [
      { ...first, actor_account_id: "account", recorded_at: "2027-06-21T01:00:00.000Z" },
    ],
    save: async (consent: WrittenConsentEntity) => {
      saved.push(consent)
      return { id: consent.id, revision: 1 }
    },
  }
  const resolutionWrittenTargetRecorded = await new RecordWrittenConsent(unitContext, {
    consentsRepository: repositoryFake(WrittenConsentRepository, consents),
    proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
    ...preparation,
  }).execute({
    ...consentOf(command.id, command.targets[0]!.id),
    key: "key",
  })
  expect(resolutionWrittenTargetRecorded).toBeInstanceOf(ConflictError)
  expect(resolutionWrittenTargetRecorded).toMatchObject({
    code: "resolution_written_target_recorded",
  })
  const second = consentOf(command.id, command.targets[1]!.id)
  expect(
    await new RecordWrittenConsent(unitContext, {
      consentsRepository: repositoryFake(WrittenConsentRepository, consents),
      proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
      ...preparation,
    }).execute({
      ...second,
      key: "key",
    }),
  ).toEqual({
    id: second.id,
    revision: 1,
  })
  const replayed = {
    ...consents,
    load: async () => ({ replay: { snapshot: second, revision: 1 }, existing: second }),
  }
  expect(
    await new RecordWrittenConsent(unitContext, {
      consentsRepository: repositoryFake(WrittenConsentRepository, replayed),
      proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
      ...preparation,
    }).execute({
      ...second,
      key: "key",
    }),
  ).toEqual({
    id: second.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordWrittenConsent(unitContext, {
    consentsRepository: repositoryFake(WrittenConsentRepository, replayed),
    proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
    ...preparation,
  }).execute({
    ...second,
    note: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const exists = { ...consents, load: async () => ({ replay: null, existing: second }) }
  const resolutionConsentExists = await new RecordWrittenConsent(unitContext, {
    consentsRepository: repositoryFake(WrittenConsentRepository, exists),
    proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
    ...preparation,
  }).execute({
    ...second,
    key: "other",
  })
  expect(resolutionConsentExists).toBeInstanceOf(ConflictError)
  expect(resolutionConsentExists).toMatchObject({ code: "resolution_consent_exists" })
})
