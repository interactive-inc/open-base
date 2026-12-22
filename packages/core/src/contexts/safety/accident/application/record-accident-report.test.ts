import { NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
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
  reportOf,
  today,
} from "@open-base/core/safety/accident/test/accident.test-support"

function fake(accidents: AccidentChangeValue[] = []) {
  const saved: string[] = []
  return {
    saved,
    accidentsRepository: repositoryFake(AccidentRepository, {
      load: async () => ({ replay: null, state: null }),
      readStates: async () => accidents.map((accident) => ({ accident, revision: 1 })),
      save: async (entity: AccidentEntity) => {
        saved.push(entity.id)
        return { id: entity.id, revision: 1 }
      },
    }),
    reportsRepository: repositoryFake(AccidentReportRepository, {
      load: async () => ({ replay: null, state: null }),
      save: async (entity: AccidentReportEntity) => {
        saved.push(entity.id)
        return { id: entity.id, revision: 1 }
      },
    }),
  }
}

test("災害は最初の版で従業員を名簿で確かめる", async () => {
  const context = fake()
  expect(
    await new RecordAccident(unitContext, context).execute({
      ...accidentOf(),
      key: "key",
      isEmployeeRegistered: true,
      today,
    }),
  ).toEqual({ id: accidentId, revision: 1 })
  expect(context.saved).toEqual([accidentId])
  expect(
    await new RecordAccident(unitContext, fake()).execute({
      ...accidentOf(),
      key: "key",
      isEmployeeRegistered: false,
      today,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("報告を出した記録は指す災害があることを確かめる", async () => {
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
  expect(context.saved).toEqual([reportOf().id])
  expect(
    await new RecordAccidentReport(unitContext, fake()).execute({
      ...reportOf(),
      key: "key",
      context: { today },
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "accident_not_found" })
})
