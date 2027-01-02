import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { expect, test } from "vitest"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

type Fields = ConstructorParameters<typeof PlanPhaseChangeValue>[0]

const projectId = crypto.randomUUID()
const assignee = crypto.randomUUID()
const command: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  project_id: projectId,
  parent_id: null,
  kind: "phase",
  name: "Design",
  description: "",
  assignee_id: assignee,
  starts_on: "2027-04-01",
  ends_on: "2027-04-30",
  depends_on: [],
  progress: "not_started",
  action: "register",
  reason: "Plan",
}
const parentId = crypto.randomUUID()

const parentOf = (fields: Partial<Fields> = {}, depth = 1) =>
  new PlanPhaseEntity({
    version: new PlanPhaseChangeValue({ ...command, id: parentId, assignee_id: null, ...fields }),
    depth,
  })

const parent = parentOf()

const open = (fields: Partial<Fields> = {}, on: PlanPhaseEntity | null = null) =>
  PlanPhaseEntity.open(new PlanPhaseChangeValue({ ...command, ...fields }), on)

const change = (previous: PlanPhaseEntity, fields: Partial<Fields>) =>
  previous.change(new PlanPhaseChangeValue({ ...command, ...fields }))

const registered = () => {
  const phase = open()

  if (phase instanceof ApplicationError) {
    throw phase
  }

  return phase
}

test("登録は最初の版で、親の段に一つ足した段を持ち、新しい担当者と依存を確かめさせる", () => {
  const top = registered()

  expect(top).toMatchObject({ depth: 1, status: "active" })
  expect(top.dependenciesAddedTo(null)).toEqual([])
  expect(top.assignsAnew(null)).toBe(true)

  const child = open({ parent_id: parent.id, depends_on: [parent.id] }, parent)

  if (child instanceof ApplicationError) {
    throw child
  }

  expect(child.depth).toBe(2)
  expect(child.dependenciesAddedTo(null)).toEqual([parent.id])
  expect(open({ action: "revise" })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_phase_transition",
  })
  expect(open({ expected_revision: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_revision_conflict",
  })
})

test("親は同じ案件の有効な工程に限り、木は3段まで", () => {
  const under = (on: PlanPhaseEntity | null) => open({ parent_id: parent.id }, on)

  for (const unavailable of [
    null,
    parentOf({ kind: "milestone", ends_on: command.starts_on }),
    parentOf({ expected_revision: 1, action: "cancel" }),
    parentOf({ project_id: crypto.randomUUID() }),
  ]) {
    expect(under(unavailable)).toMatchObject({
      constructor: ConflictError,
      code: "plan_parent_unavailable",
    })
  }

  expect(under(parentOf({ parent_id: crypto.randomUUID() }, 3))).toMatchObject({
    constructor: ConflictError,
    code: "plan_hierarchy_too_deep",
  })
})

test("変更は案件、親、種類を変えず、取消は内容を変えずに最後の版になる", () => {
  const previous = registered()
  const revise = {
    expected_revision: 1,
    action: "revise" as const,
    assignee_id: assignee,
    depends_on: [parent.id],
  }
  const revised = change(previous, revise)

  if (revised instanceof ApplicationError) {
    throw revised
  }

  expect(revised.dependenciesAddedTo(previous)).toEqual([parent.id])
  expect(revised.assignsAnew(previous)).toBe(false)

  const cancel = { expected_revision: 1, action: "cancel" as const, reason: "Drop" }

  for (const fields of [
    { ...revise, project_id: crypto.randomUUID() },
    { ...revise, parent_id: parent.id },
    { ...revise, kind: "milestone" as const, ends_on: command.starts_on },
    { ...cancel, name: "Other" },
  ]) {
    expect(change(previous, fields)).toMatchObject({
      constructor: ConflictError,
      code: "invalid_plan_phase_transition",
    })
  }

  const cancelled = change(previous, cancel)

  if (cancelled instanceof ApplicationError) {
    throw cancelled
  }

  expect(cancelled.status).toBe("cancelled")
  expect(cancelled.assignsAnew(previous)).toBe(false)
  expect(change(cancelled, { ...revise, expected_revision: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_cancelled",
  })
})
