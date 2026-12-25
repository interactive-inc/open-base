import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteLead } from "@open-base/core/marketing/lead/application/delete-lead"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

const lead = leadOf()
const command = { id: lead.id, expected_revision: 1 }
const unreferenced = { ...command, isReferenced: false }
type Result = Awaited<ReturnType<LeadRepository["delete"]>>

function remove(
  state: {
    lead?: ReturnType<typeof leadOf> | null
    isSurvivor?: boolean
    result?: Result
  } = {},
) {
  const deleted: unknown[] = []
  const found = state.lead === undefined ? lead : state.lead
  const leadRepository = repositoryFake(LeadRepository, {
    find: async () => found && new LeadEntity({ version: new LeadChangeValue(found) }),
    isSurvivor: async () => state.isSurvivor ?? false,
    delete: async (target: { id: string }) => {
      deleted.push(target)
      return state.result ?? { id: target.id, deleted_revisions: 1 }
    },
  })
  return { deleted, useCase: new DeleteLead(unitContext, { leadRepository }) }
}

test("誤って入れたリードを、読んだ最新の版で全ての版ごと消す", async () => {
  const { deleted, useCase } = remove()
  expect(await useCase.execute(unreferenced)).toEqual({ id: lead.id, deleted_revisions: 1 })
  expect(deleted).toEqual([command])
})

test("無いリード、古い版、断られた記録、ほかからの参照を、消す前に符号で分けて断る", async () => {
  const refused = { ...lead, call_refusal: { on: "2027-04-01", note: null } }

  for (const [state, type, code] of [
    [{ lead: null }, NotFoundError, "lead_not_found"],
    [{ lead: { ...lead, expected_revision: 1 } }, ConflictError, "lead_revision_conflict"],
    [{ lead: refused }, ConflictError, "lead_consent_retained"],
    [{ isSurvivor: true }, ConflictError, "lead_referenced"],
  ] as const) {
    const { deleted, useCase } = remove(state)
    const failure = await useCase.execute(unreferenced)
    expect(failure).toBeInstanceOf(type)
    expect(failure).toMatchObject({ code })
    expect(deleted).toEqual([])
  }

  const { deleted, useCase } = remove()
  expect(await useCase.execute({ ...command, isReferenced: true })).toMatchObject({
    constructor: ConflictError,
    code: "lead_referenced",
  })
  expect(deleted).toEqual([])
})

test("読んだ後に消えたか版が進んだリードを、保存の失敗から分ける", async () => {
  expect(
    await remove({ result: new NotFoundError("catalog_record_not_found") }).useCase.execute(
      unreferenced,
    ),
  ).toMatchObject({ constructor: NotFoundError, code: "lead_not_found" })
  expect(
    await remove({ result: new ConflictError("catalog_revision_conflict") }).useCase.execute(
      unreferenced,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "lead_revision_conflict" })
})
