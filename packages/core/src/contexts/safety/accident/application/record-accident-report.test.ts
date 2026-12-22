import { NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"
import { expect, test } from "vitest"
import { RecordAccident } from "@open-base/core/safety/accident/application/record-accident"
import { RecordAccidentReport } from "@open-base/core/safety/accident/application/record-accident-report"
import type { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import type { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import type { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import {
  accidentId,
  accidentOf,
  injured,
  reportOf,
  today,
} from "@open-base/core/safety/accident/test/accident.test-support"

const guardOf = (name: string) => fakeWriteEffect({ name })

function fake(accidents: AccidentChangeValue[] = []) {
  const saved: Array<readonly object[]> = []
  return {
    saved,
    accidentsRepository: repositoryFake(AccidentRepository, {
      load: async () => ({ replay: null, state: null }),
      readStates: async () => accidents.map((accident) => ({ accident, revision: 1 })),
      requireRevision: (id: string, revision: number) => guardOf(`accident:${id}:${revision}`),
      save: async (entity: AccidentEntity, _key: string, references: readonly object[]) => {
        saved.push(references)
        return { id: entity.id, revision: 1 }
      },
    }),
    reportsRepository: repositoryFake(AccidentReportRepository, {
      load: async () => ({ replay: null, state: null }),
      requireRevision: (id: string, revision: number) => guardOf(`report:${id}:${revision}`),
      save: async (entity: AccidentReportEntity, _key: string, references: readonly object[]) => {
        saved.push(references)
        return { id: entity.id, revision: 1 }
      },
    }),
  }
}

test("災害は最初の版で従業員を名簿で確かめ、同じバッチに並べる", async () => {
  const context = fake()
  expect(
    await new RecordAccident(unitContext, {
      ...context,
      today,
      checkEmployee: async (id: string) =>
        id === injured ? [guardOf("employee")] : new NotFoundError("employee_not_found"),
    }).execute({ ...accidentOf(), key: "key" }),
  ).toEqual({ id: accidentId, revision: 1 })
  expect(context.saved[0]).toEqual([guardOf("employee")])
  expect(
    await new RecordAccident(unitContext, {
      ...fake(),
      today,
      checkEmployee: async () => new NotFoundError("employee_not_found"),
    }).execute({ ...accidentOf({ employee_id: crypto.randomUUID() }), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("報告を出した記録は指す災害の読んだ版を同じバッチで確かめる", async () => {
  const context = fake([accidentOf()])
  expect(
    await new RecordAccidentReport(unitContext, context).execute({
      ...reportOf(),
      key: "key",
      context: { today },
    }),
  ).toEqual({
    id: reportOf().id,
    revision: 1,
  })
  expect(context.saved[0]).toEqual([guardOf(`accident:${accidentId}:1`)])
  expect(
    await new RecordAccidentReport(unitContext, fake()).execute({
      ...reportOf(),
      key: "key",
      context: { today },
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "accident_not_found" })
})
