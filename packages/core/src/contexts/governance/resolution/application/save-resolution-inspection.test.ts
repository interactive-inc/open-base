import { expect, test } from "vitest"
import { saveResolutionInspection } from "@open-base/core/governance/resolution/application/save-resolution-inspection"
import type { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import {
  inspectionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

test("記録されていない議事録と提案への請求は記録しない", async () => {
  const saved: ResolutionInspectionEntity[] = []
  const inspections = (known: boolean) => ({
    load: async () => ({ replay: null, latest: null }),
    isKnownTarget: async () => known,
    save: async (entity: ResolutionInspectionEntity) => {
      saved.push(entity)
      return { id: entity.snapshot.id, revision: 1 }
    },
  })
  const preparation = { today, decidedByHuman: true }
  const minutes = inspectionOf(nextId())
  expect(
    await saveResolutionInspection(
      { inspections: inspections(false) },
      minutes,
      "key",
      preparation,
    ),
  ).toBe("resolution_minutes_not_found")
  const written = inspectionOf(nextId(), {
    target: { type: "written_resolution", written_resolution_id: nextId() },
  })
  expect(
    await saveResolutionInspection(
      { inspections: inspections(false) },
      written,
      "key",
      preparation,
    ),
  ).toBe("resolution_written_not_found")
  expect(saved).toHaveLength(0)
  expect(
    await saveResolutionInspection({ inspections: inspections(true) }, minutes, "key", preparation),
  ).toEqual({ id: minutes.id, revision: 1 })
})
