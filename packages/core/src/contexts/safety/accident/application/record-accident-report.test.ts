import { expect, test } from "vitest"
import { saveAccident } from "@open-base/core/safety/accident/application/save-accident"
import { recordAccidentReport } from "@open-base/core/safety/accident/application/record-accident-report"
import type { Accident } from "@open-base/core/safety/accident/domain/accident-command"
import type { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import type { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import {
  accidentId,
  accidentOf,
  injured,
  reportOf,
  today,
} from "@open-base/core/safety/accident/domain/accident.test-support"

const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(accidents: Accident[] = []) {
  const saved: Array<readonly D1PreparedStatement[]> = []
  return {
    saved,
    accidents: {
      load: async () => ({ replay: null, state: null }),
      readStates: async () => accidents.map((accident) => ({ accident, revision: 1 })),
      requireRevision: (id: string, revision: number) => guardOf(`accident:${id}:${revision}`),
      save: async (
        entity: AccidentEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push(references)
        return { id: entity.snapshot.id, revision: 1 }
      },
    },
    reports: {
      load: async () => ({ replay: null, state: null }),
      requireRevision: (id: string, revision: number) => guardOf(`report:${id}:${revision}`),
      save: async (
        entity: AccidentReportEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push(references)
        return { id: entity.snapshot.id, revision: 1 }
      },
    },
  }
}

test("災害は最初の版で従業員を名簿で確かめ、同じバッチに並べる", async () => {
  const context = fake()
  expect(
    await saveAccident(context, accidentOf(), "key", {
      today,
      checkEmployee: async (id: string) =>
        id === injured ? [guardOf("employee")] : ("employee_not_found" as const),
    }),
  ).toEqual({ id: accidentId, revision: 1 })
  expect(context.saved[0]).toEqual([guardOf("employee")])
  expect(
    await saveAccident(fake(), accidentOf({ employee_id: crypto.randomUUID() }), "key", {
      today,
      checkEmployee: async () => "employee_not_found" as const,
    }),
  ).toBe("employee_not_found")
})

test("報告を出した記録は指す災害の読んだ版を同じバッチで確かめる", async () => {
  const context = fake([accidentOf()])
  expect(await recordAccidentReport(context, reportOf(), "key", { today })).toEqual({
    id: reportOf().id,
    revision: 1,
  })
  expect(context.saved[0]).toEqual([guardOf(`accident:${accidentId}:1`)])
  expect(await recordAccidentReport(fake(), reportOf(), "key", { today })).toBe(
    "accident_not_found",
  )
})
