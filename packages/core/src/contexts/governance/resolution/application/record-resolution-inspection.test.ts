import { NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"
import { expect, test } from "vitest"
import { RecordResolutionInspection } from "@open-base/core/governance/resolution/application/record-resolution-inspection"
import type { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import {
  inspectionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

test("記録されていない議事録と提案への請求は記録しない", async () => {
  const saved: ResolutionInspectionEntity[] = []
  const inspections = (known: boolean) => ({
    load: async () => ({ replay: null, latest: null }),
    isKnownTarget: async () => known,
    save: async (entity: ResolutionInspectionEntity) => {
      saved.push(entity)
      return { id: entity.id, revision: 1 }
    },
  })
  const preparation = { today, decidedByHuman: true }
  const minutes = inspectionOf(nextId())
  const resolutionMinutesNotFound = await new RecordResolutionInspection(unitContext, {
    inspectionsRepository: repositoryFake(ResolutionInspectionRepository, inspections(false)),
    ...preparation,
  }).execute({
    ...minutes,
    key: "key",
  })
  expect(resolutionMinutesNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionMinutesNotFound).toMatchObject({ code: "resolution_minutes_not_found" })
  const written = inspectionOf(nextId(), {
    target: { type: "written_resolution", written_resolution_id: nextId() },
  })
  const resolutionWrittenNotFound = await new RecordResolutionInspection(unitContext, {
    inspectionsRepository: repositoryFake(ResolutionInspectionRepository, inspections(false)),
    ...preparation,
  }).execute({
    ...written,
    key: "key",
  })
  expect(resolutionWrittenNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionWrittenNotFound).toMatchObject({ code: "resolution_written_not_found" })
  expect(saved).toHaveLength(0)
  expect(
    await new RecordResolutionInspection(unitContext, {
      inspectionsRepository: repositoryFake(ResolutionInspectionRepository, inspections(true)),
      ...preparation,
    }).execute({
      ...minutes,
      key: "key",
    }),
  ).toEqual({ id: minutes.id, revision: 1 })
})
