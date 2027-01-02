import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ApplicationRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/application.repository"
import { PostingRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/posting.repository"
import { expect, test } from "vitest"
import { RecordApplication } from "@open-base/core/recruitment/recruitment/application/record-application"
import { ApplicationEntity } from "@open-base/core/recruitment/recruitment/domain/entities/application.entity"
import { PostingEntity } from "@open-base/core/recruitment/recruitment/domain/entities/posting.entity"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import {
  applied,
  next,
  posting,
  selector,
} from "@open-base/core/recruitment/recruitment/test/recruitment-command.test-support"

const session = {
  accountId: crypto.randomUUID(),
  employeeId: selector,
  procedure: undefined,
  submission: null,
  isHandoverEmployeeKnown: true,
}

const opened = new PostingEntity({ version: new PostingChangeValue(posting) })

function fake(state: { replay?: ApplicationEntity; latest?: ApplicationEntity }) {
  const saved: ApplicationEntity[] = []
  const context = {
    applicationsRepository: repositoryFake(ApplicationRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? "2026-06-01T00:00:00Z" : null,
      }),
      save: async (application: ApplicationEntity) => {
        saved.push(application)
        return { id: application.id, revision: application.revision }
      },
    }),
    postingsRepository: repositoryFake(PostingRepository, {
      read: async (id: string) => (id === posting.id ? { latest: opened, shown: opened } : null),
    }),
  }
  return { context, saved }
}

/** 保存済みの応募の版。 */
const entityOf = (
  fields: ConstructorParameters<typeof ApplicationChangeValue>[0],
  derived: Partial<ConstructorParameters<typeof ApplicationEntity>[0]> = {},
) =>
  new ApplicationEntity({
    version: new ApplicationChangeValue(fields),
    proposedBy: null,
    approval: null,
    conditionDifferences: null,
    eraseDueOn: null,
    ...derived,
  })

test("選考に関わる人は応募を受け付けられる", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
})

test("選考に関わらない人と、無い求人の応募を保存しない", async () => {
  const outsider = fake({})
  expect(
    await new RecordApplication(unitContext, outsider.context).execute({
      ...applied,
      key: crypto.randomUUID(),
      ...session,
      employeeId: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ForbiddenError, code: "recruitment_selector_required" })
  const missing = fake({})
  expect(
    await new RecordApplication(unitContext, missing.context).execute({
      ...applied,
      posting_id: crypto.randomUUID(),
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "recruitment_posting_not_found" })
  expect([...outsider.saved, ...missing.saved]).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いと古い版を拒否する", async () => {
  const { context, saved } = fake({ replay: entityOf(applied) })
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      key: "key",
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 1,
  })
  expect(
    await new RecordApplication(unitContext, context).execute({
      ...applied,
      candidate: { ...applied.candidate, name: "Other" },
      key: "key",
      ...session,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const stale = fake({
    latest: entityOf({ ...applied, expected_revision: 1, change: { type: "evaluated" } }),
  })
  expect(
    await new RecordApplication(unitContext, stale.context).execute({
      ...next(applied, { type: "advanced" }, { stage: "Interview" }),
      key: "k",
      ...session,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_application_revision_conflict" })
  expect([...saved, ...stale.saved]).toEqual([])
})

test("引き渡しは従業員台帳にいる従業員だけを指せる", async () => {
  const accepted = entityOf(
    {
      ...applied,
      expected_revision: 4,
      status: "accepted",
      stage: "Final interview",
      offer: { conditions: posting.conditions, starts_on: "2026-10-01", response_due_on: null },
      response: { answer: "accepted", responded_on: "2026-07-10" },
      change: { type: "responded" },
    },
    {
      proposedBy: crypto.randomUUID(),
      approval: { application_number: 1, offer_revision: 3 },
      conditionDifferences: [],
    },
  )

  const handover = next(
    accepted.version,
    { type: "handed_over" },
    {
      status: "handed_over",
      handover: { employee_id: crypto.randomUUID(), handed_over_on: "2026-07-11" },
    },
  )
  const missing = fake({ latest: accepted })
  expect(
    await new RecordApplication(unitContext, missing.context).execute({
      ...handover,
      key: crypto.randomUUID(),
      ...session,
      isHandoverEmployeeKnown: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_handover_employee_unavailable" })
  const found = fake({ latest: accepted })
  expect(
    await new RecordApplication(unitContext, found.context).execute({
      ...handover,
      key: crypto.randomUUID(),
      ...session,
    }),
  ).toEqual({
    id: applied.id,
    revision: 6,
  })
})
