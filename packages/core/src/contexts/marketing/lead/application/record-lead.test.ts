import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordLead } from "@open-base/core/marketing/lead/application/record-lead"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

type Fields = ReturnType<typeof leadOf>

/** Repositoryと同じく、後から足した項目を持たない版を null として読む。 */
const entityOf = (fields: Fields) =>
  new LeadEntity({
    version: new LeadChangeValue({
      company_name_kana: null,
      email_undeliverable_on: null,
      converted_on: null,
      ...fields,
    }),
  })
const unchecked = {
  key: "key",
  isOwnerActive: false,
  isOrganizationKnown: false,
  isPersonKnown: false,
  today: "2027-04-01",
}

function record(
  state: { latest?: Fields; replay?: Fields; survivor?: Fields; isSurvivor?: boolean } = {},
) {
  const saved: LeadEntity[] = []
  const leadRepository = repositoryFake(LeadRepository, {
    load: async () => ({
      replay: state.replay ? entityOf(state.replay) : null,
      latest: state.latest ? entityOf(state.latest) : null,
    }),
    find: async () => (state.survivor ? entityOf(state.survivor) : null),
    isSurvivor: async () => state.isSurvivor ?? false,
    save: async (lead: LeadEntity) => {
      saved.push(lead)
      return { id: lead.id, revision: lead.revision }
    },
  })
  return { saved, useCase: new RecordLead(unitContext, { leadRepository }) }
}

test("担当者と組織と人物は新しく指すときだけ確かめ、使えなければ理由ごとに断る", async () => {
  const assigned = leadOf({
    owner_employee_id: "employee-1",
    organization_id: crypto.randomUUID(),
    person_id: crypto.randomUUID(),
  })
  const checked = {
    ...assigned,
    ...unchecked,
    isOwnerActive: true,
    isOrganizationKnown: true,
    isPersonKnown: true,
  }
  const first = record()
  for (const [missing, code] of [
    [{ isOwnerActive: false }, "lead_owner_unavailable"],
    [{ isOrganizationKnown: false }, "lead_organization_unavailable"],
    [{ isPersonKnown: false }, "lead_person_unavailable"],
  ] as const) {
    expect(await first.useCase.execute({ ...checked, ...missing })).toMatchObject({
      constructor: ConflictError,
      code,
    })
  }
  expect(first.saved).toEqual([])

  // 担当者が退職した後も、ほかの項目は直せる。
  const later = { ...assigned, expected_revision: 1, note: "Call back" }
  expect(await record({ latest: assigned }).useCase.execute({ ...later, ...unchecked })).toEqual({
    id: assigned.id,
    revision: 2,
  })
})

test("重複の印は、断られた記録を引き継いだ重複でないリードだけを指し、ほかから指されるリードには付けない", async () => {
  const survivor = leadOf()
  const duplicate = leadOf({
    status: "excluded",
    excluded_reason: "duplicate",
    duplicate_of_id: survivor.id,
  })
  const command = { ...duplicate, ...unchecked }

  expect(await record().useCase.execute(command)).toMatchObject({
    code: "lead_survivor_unavailable",
  })
  expect(
    await record({
      survivor: { ...duplicate, id: survivor.id, duplicate_of_id: crypto.randomUUID() },
    }).useCase.execute(command),
  ).toMatchObject({ code: "lead_survivor_unavailable" })
  expect(await record({ survivor, isSurvivor: true }).useCase.execute(command)).toMatchObject({
    code: "lead_referenced",
  })
  expect(await record({ survivor }).useCase.execute(command)).toEqual({
    id: duplicate.id,
    revision: 1,
  })

  // 印を付けた後に断られたときも、残した方に先に記録するまで断る。
  const call_refusal = { on: "2027-04-01", note: null }
  const refused = { ...command, expected_revision: 1, call_refusal }
  expect(await record({ latest: duplicate, survivor }).useCase.execute(refused)).toMatchObject({
    constructor: ConflictError,
    code: "lead_survivor_lacks_refusal",
  })
  expect(
    await record({ latest: duplicate, survivor: { ...survivor, call_refusal } }).useCase.execute(
      refused,
    ),
  ).toEqual({ id: duplicate.id, revision: 2 })
})

test("取引を始めたリードは、取引を始めたまま直せて、始めた日を引き継ぐ", async () => {
  const converted = leadOf({ status: "converted", converted_on: "2027-04-01" })
  const later = leadOf({
    id: converted.id,
    expected_revision: 1,
    status: "converted",
    note: "Corrected",
  })
  const corrected = record({ latest: converted })

  expect(await corrected.useCase.execute({ ...later, ...unchecked })).toEqual({
    id: converted.id,
    revision: 2,
  })
  expect(corrected.saved[0]?.version).toMatchObject({
    note: "Corrected",
    converted_on: "2027-04-01",
  })
  expect(
    await record({ replay: { ...later, converted_on: "2027-04-01" } }).useCase.execute({
      ...later,
      ...unchecked,
    }),
  ).toEqual({ id: converted.id, revision: 2 })
})

test("同じ冪等キーの再送は、担当者が退職した後も保存済みの版を返し、内容が違えば断る", async () => {
  const lead = leadOf({ owner_employee_id: "employee-1" })
  const replayed = record({ replay: lead })
  expect(await replayed.useCase.execute({ ...lead, ...unchecked })).toEqual({
    id: lead.id,
    revision: 1,
  })
  expect(
    await replayed.useCase.execute({ ...lead, ...unchecked, status: "working" }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})
