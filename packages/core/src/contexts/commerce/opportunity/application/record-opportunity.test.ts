import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"

type Stage = ConstructorParameters<typeof OpportunityStageChangeValue>[0]

const stageOf = (extra: Partial<Stage>): Stage => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Stage",
  outcome: "open",
  probability: 10,
  position: 1,
  status: "active",
  ...extra,
})

const first = stageOf({})
const second = stageOf({ probability: 50 })
const retired = stageOf({ status: "inactive" })
const won = stageOf({ outcome: "won", probability: 100 })
const lost = stageOf({ outcome: "lost", probability: 0 })

type Command = Parameters<RecordOpportunity["execute"]>[0]

const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "New plan",
  customer_id: crypto.randomUUID(),
  stage_id: first.id,
  close_on: null,
  amount_yen: null,
  owner_employee_id: null,
  organization_unit_id: null,
  stakeholders: [],
}

/** 入口が読んだ答え。取引先、担当、関係者、リード、キャンペーンのどれも使える。 */
const available = {
  today: "2027-04-10",
  isCustomerActive: true,
  isOwnerActive: true,
  isOrganizationUnitActive: true,
  areStakeholdersKnown: true,
  isLeadKnown: true,
  isCampaignKnown: true,
}

/** `retiring` は、商談を置いた後に使わなくなった段階。 */
function fake(retiring?: string) {
  const saved = new Map<string, OpportunityEntity>()
  const stages = new Map([first, second, retired, won, lost].map((stage) => [stage.id, stage]))
  const record = new RecordOpportunity(unitContext, {
    opportunityRepository: repositoryFake(OpportunityRepository, {
      load: async (_id: string, key: string) => ({
        replay: saved.get(key) ?? null,
        beforeReplay:
          [...saved.values()].find(
            (item) => item.revision === saved.get(key)?.version.expected_revision,
          ) ?? null,
        latest: [...saved.values()].at(-1) ?? null,
      }),
      save: async (opportunity: OpportunityEntity, key: string) => {
        saved.set(key, opportunity)
        return { id: opportunity.id, revision: opportunity.revision }
      },
    }),
    opportunityStageRepository: repositoryFake(OpportunityStageRepository, {
      latest: async (id: string) => {
        const stage = stages.get(id)
        return stage
          ? new OpportunityStageEntity({
              version: new OpportunityStageChangeValue({
                ...stage,
                status: id === retiring && saved.size > 0 ? "inactive" : stage.status,
              }),
            })
          : null
      },
    }),
  })
  /** 今の最新の版に続けて、段階などを替えた版を足す。 */
  const move = (change: Partial<Command>) =>
    record.execute({
      ...command,
      ...available,
      expected_revision: saved.size,
      key: crypto.randomUUID(),
      ...change,
    })
  return { record, saved, move }
}

test("どの段階からでも始められ、進める、飛ばす、戻す、受注と失注にする、進行中に戻す", async () => {
  for (const stage of [first, second, lost]) {
    expect(await fake().move({ stage_id: stage.id })).toEqual({ id: command.id, revision: 1 })
  }
  const { saved, move } = fake()
  const path = [
    { stage_id: second.id },
    { stage_id: first.id },
    { stage_id: won.id, close_on: "2027-04-01" },
    { stage_id: first.id, close_on: "2027-05-01" },
    { stage_id: lost.id, loss_reason: "Budget", close_on: "2027-05-01" },
    { stage_id: second.id },
  ]
  for (const [index, step] of path.entries()) {
    expect(await move(step)).toEqual({ id: command.id, revision: index + 1 })
  }
  expect([...saved.values()].map((item) => item.version.loss_reason)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    "Budget",
    undefined,
  ])
})

test("無い段階と使わなくなった段階には移せず、今そこにいる商談はほかの項目を直して出られる", async () => {
  const unavailable = { constructor: ConflictError, code: "opportunity_stage_unavailable" }
  expect(await fake().move({ stage_id: crypto.randomUUID() })).toMatchObject(unavailable)
  expect(await fake().move({ stage_id: retired.id })).toMatchObject(unavailable)

  const { move } = fake(first.id)
  expect(await move({})).toMatchObject({ revision: 1 })
  expect(await move({ name: "Renamed" })).toMatchObject({ revision: 2 })
  expect(await move({ stage_id: second.id })).toMatchObject({ revision: 3 })
  expect(await move({})).toMatchObject(unavailable)
})

test("受注には取引先と期日が要り、失注の理由は失注の段階だけが持ち、長くても断らない", async () => {
  const incomplete = { constructor: UnprocessableError, code: "opportunity_won_incomplete" }
  expect(await fake().move({ stage_id: won.id })).toMatchObject(incomplete)
  expect(
    await fake().move({ stage_id: won.id, close_on: "2027-04-01", customer_id: null }),
  ).toMatchObject(incomplete)
  expect(await fake().move({ stage_id: won.id, close_on: "2027-04-01" })).toMatchObject({
    revision: 1,
  })
  expect(await fake().move({ loss_reason: "Budget" })).toMatchObject({
    constructor: UnprocessableError,
    code: "opportunity_loss_reason_unexpected",
  })
  expect(await fake().move({ stage_id: lost.id, loss_reason: "理由".repeat(5000) })).toMatchObject({
    revision: 1,
  })
})

test("取引先は一度決めたら替えず、決めるときと失注でない段階へ移すときに利用中かを確かめる", async () => {
  const unavailable = { constructor: ConflictError, code: "opportunity_customer_unavailable" }
  const { saved, move } = fake()
  const execute = (change: Partial<Command>) => move({ isCustomerActive: false, ...change })
  expect(await execute({})).toMatchObject(unavailable)
  expect(saved.size).toBe(0)
  expect(await execute({ customer_id: null })).toEqual({ id: command.id, revision: 1 })
  expect(await move({})).toMatchObject({ revision: 2 })
  expect(await move({ customer_id: crypto.randomUUID() })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_customer_fixed",
  })
  // 段階を替えない訂正と失注は、取引先が止まった後もできる。
  expect(await execute({ name: "Renamed" })).toMatchObject({ revision: 3 })
  expect(await execute({ stage_id: second.id })).toMatchObject(unavailable)
  expect(await execute({ stage_id: lost.id })).toMatchObject({ revision: 4 })
})

test("担当の従業員と部署は変えるときだけ確かめ、退職や廃止の後もほかの項目を直せて外せる", async () => {
  for (const [field, answer, code] of [
    ["owner_employee_id", "isOwnerActive", "opportunity_owner_unavailable"],
    ["organization_unit_id", "isOrganizationUnitActive", "opportunity_organization_unavailable"],
  ] as const) {
    const { saved, move } = fake()
    const execute = (change: Partial<Command>) => move({ [answer]: false, ...change })
    const unavailable = { constructor: ConflictError, code }
    expect(await execute({ [field]: "a:1" })).toMatchObject(unavailable)
    expect(saved.size).toBe(0)
    expect(await move({ [field]: "a:1" })).toMatchObject({ revision: 1 })
    expect(await execute({ [field]: "a:1", name: "Renamed" })).toMatchObject({ revision: 2 })
    expect(await execute({ [field]: "a:2" })).toMatchObject(unavailable)
    expect(await execute({ [field]: null })).toMatchObject({ revision: 3 })
    expect([...saved.values()].map((item) => item.version[field])).toEqual(["a:1", "a:1", null])
  }
})

test("関係者は何人でも並びのまま残し、記録の無い人物は断り、同じ人物は二度入れない", async () => {
  const stakeholders = Array.from({ length: 1000 }, (_, index) => ({
    person_id: crypto.randomUUID(),
    role: index === 0 ? "Decision maker" : null,
  }))
  const { saved, move } = fake()
  expect(await move({ stakeholders, areStakeholdersKnown: false })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_stakeholder_unavailable",
  })
  await expect(move({ stakeholders: [...stakeholders, stakeholders[0]!] })).rejects.toThrow(
    "duplicate stakeholder",
  )
  expect(saved.size).toBe(0)
  expect(await move({ stakeholders })).toMatchObject({ revision: 1 })
  expect([...saved.values()][0]!.version.stakeholders).toEqual(stakeholders)
})

test("リードとキャンペーンは書いた版でだけ確かめ、省いた版は引き継ぎ、null で外す", async () => {
  for (const [field, answer, code] of [
    ["lead_id", "isLeadKnown", "opportunity_lead_unavailable"],
    ["campaign_id", "isCampaignKnown", "opportunity_campaign_unavailable"],
  ] as const) {
    const id = crypto.randomUUID()
    const { saved, move } = fake()
    const execute = (change: Partial<Command>) => move({ [answer]: false, ...change })
    const unavailable = { constructor: ConflictError, code }
    expect(await execute({ [field]: id })).toMatchObject(unavailable)
    expect(await execute({})).toMatchObject({ revision: 1 })
    expect(await move({ [field]: id })).toMatchObject({ revision: 2 })
    // 指した後に記録が消えても、触れない版は足せて、同じものを書き直した版は断る。
    expect(await execute({ name: "Renamed" })).toMatchObject({ revision: 3 })
    expect(await execute({ [field]: id })).toMatchObject(unavailable)
    expect(await execute({ [field]: null })).toMatchObject({ revision: 4 })
    expect([...saved.values()].map((item) => item.version[field])).toEqual([null, id, id, null])
    await expect(move({ [field]: "not-a-uuid" })).rejects.toThrow()
  }
})

test("リードとキャンペーンを省いた版の再送は、引き継いだ版を返し、別のものを書けば拒否する", async () => {
  const { record } = fake()
  const pointed = { lead_id: crypto.randomUUID(), campaign_id: crypto.randomUUID() }
  await record.execute({ ...command, ...pointed, ...available, key: "first" })
  const renamed = { ...command, ...available, name: "Renamed", expected_revision: 1, key: "second" }
  const answer = { id: command.id, revision: 2 }
  expect(await record.execute(renamed)).toEqual(answer)
  expect(await record.execute(renamed)).toEqual(answer)
  expect(await record.execute({ ...renamed, ...pointed })).toEqual(answer)
  for (const change of [{ lead_id: null }, { campaign_id: crypto.randomUUID() }]) {
    expect(await record.execute({ ...renamed, ...change })).toMatchObject({
      constructor: ConflictError,
      code: "idempotency_key_reused",
    })
  }
})

test("始まった日と説明は、省いた版が引き継ぎ、null で外し、始まった日は会社の今日より後にできない", async () => {
  const { record, saved, move } = fake()
  expect(await move({ opened_on: "2027-04-11" })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_opened_in_future",
  })
  expect(saved.size).toBe(0)
  const written = { opened_on: "2027-04-10", description: "説明".repeat(5000) }
  // 受注した後で記録する商談もあるので、期日より後に始まっていてもよい。
  expect(await move({ ...written, close_on: "2027-04-01" })).toMatchObject({ revision: 1 })
  const renamed = { ...command, ...available, name: "Renamed", expected_revision: 1, key: "second" }
  const answer = { id: command.id, revision: 2 }
  expect(await record.execute(renamed)).toEqual(answer)
  expect(await record.execute({ ...renamed, ...written })).toEqual(answer)
  expect(await record.execute({ ...renamed, description: null })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(await move({ opened_on: null, description: null })).toMatchObject({ revision: 3 })
  expect(
    [...saved.values()].map((item) => [item.version.opened_on, item.version.description]),
  ).toEqual([
    [written.opened_on, written.description],
    [written.opened_on, written.description],
    [null, null],
  ])
})

test("取り消した商談は、省いた版が取り消したまま直し、戻すときに取引先が利用中かを確かめる", async () => {
  const { saved, move } = fake()
  const stopped = { isCustomerActive: false }
  expect(await move({})).toMatchObject({ revision: 1 })
  expect(await move({ ...stopped, status: "cancelled" })).toMatchObject({ revision: 2 })
  expect(await move({ ...stopped, name: "Renamed" })).toMatchObject({ revision: 3 })
  expect(await move({ ...stopped, status: "active" })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_customer_unavailable",
  })
  expect(await move({ status: "active" })).toMatchObject({ revision: 4 })
  expect([...saved.values()].map((item) => item.version.status)).toEqual([
    "active",
    "cancelled",
    "cancelled",
    "active",
  ])

  // 失注の商談は、取引先が止まった後でも失注のまま戻せる。
  const lostDeal = fake()
  await lostDeal.move({ stage_id: lost.id, status: "cancelled" })
  expect(await lostDeal.move({ ...stopped, stage_id: lost.id, status: "active" })).toMatchObject({
    revision: 2,
  })
})

test("同じ冪等キーの再送は、取引先や担当が使えなくなった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const { record, saved } = fake()
  const owned = { ...command, owner_employee_id: "employee:1", lead_id: crypto.randomUUID() }
  const unavailable = {
    today: "2027-04-11",
    isCustomerActive: false,
    isOwnerActive: false,
    isOrganizationUnitActive: false,
    areStakeholdersKnown: false,
    isLeadKnown: false,
    isCampaignKnown: false,
  }
  await record.execute({ ...owned, ...available, key: "first" })
  expect(await record.execute({ ...owned, ...unavailable, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  for (const change of [{ name: "Other" }, { owner_employee_id: null }]) {
    expect(
      await record.execute({ ...owned, ...change, ...unavailable, key: "first" }),
    ).toMatchObject({
      constructor: ConflictError,
      code: "idempotency_key_reused",
    })
  }
  expect(await record.execute({ ...owned, ...unavailable, key: "other" })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_revision_conflict",
  })
  expect(saved.size).toBe(1)
})
