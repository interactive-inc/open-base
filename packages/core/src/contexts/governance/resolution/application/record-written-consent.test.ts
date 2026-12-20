import { expect, test } from "vitest"
import { recordWrittenConsent } from "@open-base/core/governance/resolution/application/record-written-consent"
import type { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  consentOf,
  dateOf,
  now,
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

const command = writtenOf()
const entity = WrittenResolutionEntity.change(null, command, {
  today,
  frozen: writtenFrozenOf(command),
  articles: { revision: 1, board_written_resolution: true },
  consents: [],
})
if (typeof entity === "string") throw new Error(entity)
const proposals = { readLatest: async () => ({ revision: 1, snapshot: entity.snapshot }) }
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
      return { id: consent.snapshot.id, revision: 1 }
    },
  }
  expect(
    await recordWrittenConsent(
      { consents, proposals },
      consentOf(command.id, command.targets[0]!.id),
      "key",
      preparation,
    ),
  ).toBe("resolution_written_target_recorded")
  const second = consentOf(command.id, command.targets[1]!.id)
  expect(await recordWrittenConsent({ consents, proposals }, second, "key", preparation)).toEqual({
    id: second.id,
    revision: 1,
  })
  const replayed = {
    ...consents,
    load: async () => ({ replay: { snapshot: second, revision: 1 }, existing: second }),
  }
  expect(
    await recordWrittenConsent({ consents: replayed, proposals }, second, "key", preparation),
  ).toEqual({
    id: second.id,
    revision: 1,
  })
  expect(
    await recordWrittenConsent(
      { consents: replayed, proposals },
      { ...second, note: "Other" },
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  const exists = { ...consents, load: async () => ({ replay: null, existing: second }) }
  expect(
    await recordWrittenConsent({ consents: exists, proposals }, second, "other", preparation),
  ).toBe("resolution_consent_exists")
})
