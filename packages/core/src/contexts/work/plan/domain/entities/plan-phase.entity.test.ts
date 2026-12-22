import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import { expect, test } from "vitest"
import {
  PlanPhaseEntity,
  type PlanPhaseSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

const projectId = crypto.randomUUID()
const assignee = crypto.randomUUID()
const command: Readonly<PlanPhaseChangeValue> = {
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
const parent: PlanPhaseSnapshot = {
  ...command,
  id: crypto.randomUUID(),
  assignee_id: null,
  depth: 1,
  status: "active",
}

const registered = () => {
  const entity = PlanPhaseEntity.change(null, command, null)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return recordOf(entity)
}

test("登録は最初の版で、親の段に一つ足した段を持ち、新しい担当者と依存を確かめさせる", () => {
  const top = PlanPhaseEntity.change(null, command, null)
  expect(top).toMatchObject({
    depth: 1,
    status: "active",
    addedDependencies: [],
    checksAssignee: true,
  })
  const child = PlanPhaseEntity.change(
    null,
    { ...command, parent_id: parent.id, depends_on: [parent.id] },
    parent,
  )
  expect(child).toMatchObject({ depth: 2, addedDependencies: [parent.id] })
  expect(PlanPhaseEntity.change(null, { ...command, action: "revise" }, null)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_phase_transition",
  })
  expect(PlanPhaseEntity.change(null, { ...command, expected_revision: 1 }, null)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_revision_conflict",
  })
})

test("親は同じ案件の有効な工程に限り、木は3段まで", () => {
  const withParent = { ...command, parent_id: parent.id }
  expect(PlanPhaseEntity.change(null, withParent, null)).toMatchObject({
    constructor: ConflictError,
    code: "plan_parent_unavailable",
  })
  expect(
    PlanPhaseEntity.change(null, withParent, {
      ...parent,
      kind: "milestone",
      ends_on: parent.starts_on,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_parent_unavailable" })
  expect(
    PlanPhaseEntity.change(null, withParent, { ...parent, status: "cancelled" }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_parent_unavailable" })
  expect(
    PlanPhaseEntity.change(null, withParent, { ...parent, project_id: crypto.randomUUID() }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_parent_unavailable" })
  expect(
    PlanPhaseEntity.change(null, withParent, {
      ...parent,
      depth: 3,
      parent_id: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_hierarchy_too_deep" })
})

test("変更は案件、親、種類を変えず、取消は内容を変えずに最後の版になる", () => {
  const previous = registered()
  const revise = {
    ...command,
    expected_revision: 1,
    action: "revise" as const,
    assignee_id: assignee,
    depends_on: [parent.id],
  }
  expect(PlanPhaseEntity.change(previous, revise, null)).toMatchObject({
    addedDependencies: [parent.id],
    checksAssignee: false,
  })
  expect(
    PlanPhaseEntity.change(previous, { ...revise, project_id: crypto.randomUUID() }, null),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_phase_transition" })
  expect(PlanPhaseEntity.change(previous, { ...revise, parent_id: parent.id }, null)).toMatchObject(
    { constructor: ConflictError, code: "invalid_plan_phase_transition" },
  )
  expect(
    PlanPhaseEntity.change(
      previous,
      { ...revise, kind: "milestone", ends_on: command.starts_on },
      null,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_plan_phase_transition" })
  const cancel = { ...command, expected_revision: 1, action: "cancel" as const, reason: "Drop" }
  expect(PlanPhaseEntity.change(previous, { ...cancel, name: "Other" }, null)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_plan_phase_transition",
  })
  const cancelled = PlanPhaseEntity.change(previous, cancel, null)
  if (cancelled instanceof ApplicationError) {
    throw cancelled
  }
  expect(cancelled.status).toBe("cancelled")
  expect(cancelled.checksAssignee).toBe(false)
  expect(
    PlanPhaseEntity.change(recordOf(cancelled), { ...revise, expected_revision: 2 }, null),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_cancelled" })
})

function recordOf(entity: PlanPhaseEntity) {
  return {
    id: entity.id,
    expected_revision: entity.baseRevision,
    project_id: entity.projectId,
    parent_id: entity.parentId,
    kind: entity.kind,
    name: entity.name,
    description: entity.description,
    assignee_id: entity.assigneeId,
    starts_on: entity.startsOn,
    ends_on: entity.endsOn,
    depends_on: entity.dependsOn,
    progress: entity.progress,
    action: entity.action,
    reason: entity.reason,
    depth: entity.depth,
    status: entity.status,
  }
}
