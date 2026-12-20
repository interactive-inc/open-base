import { expect, test } from "vitest"
import {
  PlanPhaseEntity,
  type PlanPhaseSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import type { PlanPhaseCommand } from "@open-base/core/work/plan/domain/plan-command"

const projectId = crypto.randomUUID()
const assignee = crypto.randomUUID()
const command: PlanPhaseCommand = {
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
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

test("登録は最初の版で、親の段に一つ足した段を持ち、新しい担当者と依存を確かめさせる", () => {
  const top = PlanPhaseEntity.change(null, command, null)
  expect(top).toMatchObject({
    snapshot: { depth: 1, status: "active" },
    addedDependencies: [],
    checksAssignee: true,
  })
  const child = PlanPhaseEntity.change(
    null,
    { ...command, parent_id: parent.id, depends_on: [parent.id] },
    parent,
  )
  expect(child).toMatchObject({ snapshot: { depth: 2 }, addedDependencies: [parent.id] })
  expect(PlanPhaseEntity.change(null, { ...command, action: "revise" }, null)).toBe(
    "invalid_plan_phase_transition",
  )
  expect(PlanPhaseEntity.change(null, { ...command, expected_revision: 1 }, null)).toBe(
    "plan_phase_revision_conflict",
  )
})

test("親は同じ案件の有効な工程に限り、木は3段まで", () => {
  const withParent = { ...command, parent_id: parent.id }
  expect(PlanPhaseEntity.change(null, withParent, null)).toBe("plan_parent_unavailable")
  expect(
    PlanPhaseEntity.change(null, withParent, {
      ...parent,
      kind: "milestone",
      ends_on: parent.starts_on,
    }),
  ).toBe("plan_parent_unavailable")
  expect(PlanPhaseEntity.change(null, withParent, { ...parent, status: "cancelled" })).toBe(
    "plan_parent_unavailable",
  )
  expect(
    PlanPhaseEntity.change(null, withParent, { ...parent, project_id: crypto.randomUUID() }),
  ).toBe("plan_parent_unavailable")
  expect(
    PlanPhaseEntity.change(null, withParent, {
      ...parent,
      depth: 3,
      parent_id: crypto.randomUUID(),
    }),
  ).toBe("plan_hierarchy_too_deep")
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
  ).toBe("invalid_plan_phase_transition")
  expect(PlanPhaseEntity.change(previous, { ...revise, parent_id: parent.id }, null)).toBe(
    "invalid_plan_phase_transition",
  )
  expect(
    PlanPhaseEntity.change(
      previous,
      { ...revise, kind: "milestone", ends_on: command.starts_on },
      null,
    ),
  ).toBe("invalid_plan_phase_transition")
  const cancel = { ...command, expected_revision: 1, action: "cancel" as const, reason: "Drop" }
  expect(PlanPhaseEntity.change(previous, { ...cancel, name: "Other" }, null)).toBe(
    "invalid_plan_phase_transition",
  )
  const cancelled = PlanPhaseEntity.change(previous, cancel, null)
  if (typeof cancelled === "string") throw new Error(cancelled)
  expect(cancelled.snapshot.status).toBe("cancelled")
  expect(cancelled.checksAssignee).toBe(false)
  expect(
    PlanPhaseEntity.change(cancelled.snapshot, { ...revise, expected_revision: 2 }, null),
  ).toBe("plan_phase_cancelled")
})
