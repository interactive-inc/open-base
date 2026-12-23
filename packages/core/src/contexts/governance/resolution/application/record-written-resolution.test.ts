import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"
import { ConflictError } from "@open-base/core/lib/errors"
import { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"
import { ResolutionArticlesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-articles.repository"
import { expect, test } from "vitest"
import { RecordWrittenResolution } from "@open-base/core/governance/resolution/application/record-written-resolution"
import type { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  today,
  writtenFrozenOf,
  writtenOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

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
      return { id: entity.id, revision: 1 }
    },
  }
  const seen: Array<{ ids: string[]; on: string }> = []
  const officerAdapter = repositoryFake(ResolutionOfficerAdapter, {
    freeze: async (references, on) => {
      seen.push({ ids: references.map((officer) => officer.attendee_id), on })
      return writtenFrozenOf(command).officers
    },
  })
  const readShareholderRevisionsOn = repositoryFake(ReadShareholderRevisionsOn, {
    execute: async () => new Map(),
  })
  const consents = { readFor: async () => [] }
  const later = { readAll: async () => [article(1, "2027-07-01", true)] }
  const resolutionArticlesNotProvided = await new RecordWrittenResolution(unitContext, {
    proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
    consentsRepository: repositoryFake(WrittenConsentRepository, consents),
    articlesRepository: repositoryFake(ResolutionArticlesRepository, later),
    officerAdapter,
    readShareholderRevisionsOn,
  }).execute({ ...command, today, key: "key" })
  expect(resolutionArticlesNotProvided).toBeInstanceOf(ConflictError)
  expect(resolutionArticlesNotProvided).toMatchObject({ code: "resolution_articles_not_provided" })
  const articles = {
    readAll: async () => [article(1, "2027-04-01", true), article(2, "2027-07-01", false)],
  }
  expect(
    await new RecordWrittenResolution(unitContext, {
      proposalsRepository: repositoryFake(WrittenResolutionRepository, proposals),
      consentsRepository: repositoryFake(WrittenConsentRepository, consents),
      articlesRepository: repositoryFake(ResolutionArticlesRepository, articles),
      officerAdapter,
      readShareholderRevisionsOn,
    }).execute({ ...command, today, key: "key" }),
  ).toEqual({ id: command.id, revision: 1 })
  expect(saved[0]!.articlesRevision).toBe(1)
  expect(seen[0]!.on).toBe("2027-06-20")
  expect(seen[0]!.ids).toContain(writtenResolutionContentRules.PROPOSER_REFERENCE_ID)
})
