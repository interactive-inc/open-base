import { expect, test } from "vitest"
import { saveWrittenResolution } from "@open-base/core/governance/resolution/application/save-written-resolution"
import type { ResolutionFreeze } from "@open-base/core/governance/resolution/domain/resolution-references"
import type { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { PROPOSER_REFERENCE_ID } from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

const article = (revision: number, effective_on: string, board_written_resolution: boolean) => ({
  revision,
  expected_revision: revision - 1,
  board_written_resolution,
  effective_on,
  article_reference: "Article 25",
  document: null,
  reason: "Amended",
})

test("取締役会の提案は提案した日に有効な定款の定めの版を固定し、提案した人も提案した日の版で固定する", async () => {
  const command = writtenOf()
  const saved: WrittenResolutionEntity[] = []
  const proposals = {
    load: async () => ({ replay: null, latest: null }),
    save: async (entity: WrittenResolutionEntity) => {
      saved.push(entity)
      return { id: entity.snapshot.id, revision: 1 }
    },
  }
  const seen: Array<{ ids: string[]; on: string }> = []
  const freeze: ResolutionFreeze = async (references, on) => {
    seen.push({ ids: references.officers.map((officer) => officer.attendee_id), on })
    return { frozen: writtenFrozenOf(command), statements: [] }
  }
  const consents = { readFor: async () => [] }
  const later = { readAll: async () => [article(1, "2027-07-01", true)] }
  expect(
    await saveWrittenResolution({ proposals, consents, articles: later }, command, "key", {
      today,
      freeze,
    }),
  ).toBe("resolution_articles_not_provided")
  const articles = {
    readAll: async () => [article(1, "2027-04-01", true), article(2, "2027-07-01", false)],
  }
  expect(
    await saveWrittenResolution({ proposals, consents, articles }, command, "key", {
      today,
      freeze,
    }),
  ).toEqual({ id: command.id, revision: 1 })
  expect(saved[0]!.snapshot.articles_revision).toBe(1)
  expect(seen[0]!.on).toBe("2027-06-20")
  expect(seen[0]!.ids).toContain(PROPOSER_REFERENCE_ID)
})
