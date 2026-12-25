import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ConvertLead } from "@open-base/core/marketing/lead/application/convert-lead"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

type Fields = ReturnType<typeof leadOf>

const entityOf = (fields: Fields) => new LeadEntity({ version: new LeadChangeValue(fields) })

const lead = leadOf()
const conversion = {
  id: lead.id,
  expected_revision: 1,
  organization_id: crypto.randomUUID(),
  person_id: null,
  converted_on: "2027-04-01",
  key: "key",
}

function convert(state: { latest?: Fields; replay?: Fields }) {
  const saved: LeadEntity[] = []
  const leadRepository = repositoryFake(LeadRepository, {
    load: async () => ({
      replay: state.replay ? entityOf(state.replay) : null,
      latest: state.latest ? entityOf(state.latest) : null,
    }),
    save: async (entity: LeadEntity) => {
      saved.push(entity)
      return { id: entity.id, revision: entity.revision }
    },
  })
  return { saved, useCase: new ConvertLead(unitContext, { leadRepository }) }
}

test("今の版の次に、取引を始めた版を一つ足す", async () => {
  const started = convert({ latest: lead })
  expect(await started.useCase.execute(conversion)).toEqual({ id: lead.id, revision: 2 })
  expect(started.saved.map((entity) => entity.version)).toMatchObject([
    {
      expected_revision: 1,
      organization_id: conversion.organization_id,
      status: "converted",
      converted_on: "2027-04-01",
    },
  ])
})

test("無いリードと、始められないリードは、保存せずに理由を返す", async () => {
  const missing = convert({})
  expect(await missing.useCase.execute(conversion)).toMatchObject({
    constructor: NotFoundError,
    code: "lead_not_found",
  })
  const excluded = convert({
    latest: { ...lead, status: "excluded", excluded_reason: "unreachable" },
  })
  expect(await excluded.useCase.execute(conversion)).toMatchObject({
    constructor: ConflictError,
    code: "lead_excluded",
  })
  expect([...missing.saved, ...excluded.saved]).toEqual([])
})

test("同じ冪等キーの再送は、日が変わった後も保存済みの版を返し、内容が違えば断る", async () => {
  const replayed = convert({
    replay: {
      ...lead,
      expected_revision: 1,
      organization_id: conversion.organization_id,
      status: "converted",
      converted_on: "2027-04-01",
    },
  })
  expect(await replayed.useCase.execute({ ...conversion, converted_on: "2027-04-02" })).toEqual({
    id: lead.id,
    revision: 2,
  })
  // 別のリードに使った冪等キーでは、そのリードの答えを返さない。
  for (const other of [{ organization_id: crypto.randomUUID() }, { id: crypto.randomUUID() }]) {
    expect(await replayed.useCase.execute({ ...conversion, ...other })).toMatchObject({
      constructor: ConflictError,
      code: "idempotency_key_reused",
    })
  }
  expect(replayed.saved).toEqual([])
})
