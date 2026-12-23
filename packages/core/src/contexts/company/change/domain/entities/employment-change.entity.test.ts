import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { test, expect } from "vitest"
import { EmploymentChangeEntity } from "@open-base/core/company/change/domain/entities/employment-change.entity"
import type { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyChangeInput } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { EmploymentActor } from "@open-base/core/company/employment/domain/values/employment-actor.value"

const actor: EmploymentActor = {
  accountId: "actor",
  canAccessOrganization: (id) => id === "org",
  canUpdateWorkforce: () => true,
  hasCapability: () => false,
}
const employment = {
  organizationId: "org",
  id: "employment-1",
  type: "employment",
  revision: 2,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2030-01-01"),
  effectiveTo: null,
  attributes: { employeeId: "employee-1", status: "ACTIVE", employmentType: "FULL_TIME" },
} as const
const change: Omit<CompanyChangeInput, "actorAccountId"> = {
  commandId: "change",
  reason: "Update contract",
  expectedRevision: 1,
  recordedAt: 1,
  resources: [employment],
}

test("更新権限から登録や取消に切り替えられず、別会社と別の資源も混ぜられない", () => {
  expect(EmploymentChangeEntity.plan("create", actor, change)).toBeInstanceOf(CompanyForbiddenError)
  expect(EmploymentChangeEntity.plan("delete", actor, change)).toBeInstanceOf(CompanyForbiddenError)
  for (const extra of [
    { ...employment, id: "other", organizationId: "other" },
    { ...employment, revision: 1 },
    { ...employment, state: "void" as const },
    {
      ...employment,
      id: "person",
      type: "person" as const,
      attributes: { officialName: "Example" },
    },
  ]) {
    expect(
      EmploymentChangeEntity.plan("update", actor, { ...change, resources: [employment, extra] }),
    ).toBeInstanceOf(Error)
  }
})
test("保存は検証済みの雇用変更だけを受け取り、依頼者は認証した主体に固定する", () => {
  const request = { ...change, actorAccountId: "other" }
  const aggregate = EmploymentChangeEntity.plan("update", actor, request)
  if (aggregate instanceof Error) {
    throw new Error("expected valid employment")
  }
  expect(aggregate.entry.actorAccountId).toBe("actor")
  const imitation = {
    commandId: aggregate.commandId,
    organizationId: aggregate.organizationId,
    entry: aggregate.entry,
  }
  // @ts-expect-error JSON から作った同じ形の値は業務モデルとして保存できない。
  const saved: Parameters<CompanyChangeRepository["save"]>[0] = imitation
  expect(saved).not.toBeInstanceOf(EmploymentChangeEntity)
})
