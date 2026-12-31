import { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import { PersonnelReferencesValue } from "@open-base/core/company/personnel/domain/values/personnel-references.value"
import { FingerprintPersonnelActionRequestService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action-request.service"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import {
  CompanyConflictError,
  CompanyNotFoundError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompleteApprovedPersonnelActionRequest } from "@open-base/core/company/personnel/application/complete-approved-personnel-action-request"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/revalidate-personnel-action-execution.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

const accountId = new AccountIdValue({ value: "0190005b-0000-7000-8000-000000000001" }).value
const employeeId = WorkforceIdValue.restore("employee", "0190005b-0000-7000-8000-000000000002")
const session = { accountId, employeeId, hasPermission: () => true }
const input = {
  kind: "leave_started" as const,
  employeeCode: "E001",
  eventOn: CalendarDateValue.restore("2030-06-01"),
}
const request: PersonnelActionRequestRecord = {
  id: "request-1",
  applicationId: 7,
  systemProposalSeriesId: "request-1",
  systemCaseId: "0190005b-0000-7000-8000-000000000003",
  proposalDigest: "a".repeat(64),
  targetEmployeeId: employeeId,
  targetEmployeeCode: "E001",
  targetEmployeeName: "Example Person",
  targetDepartmentCode: null,
  kind: input.kind,
  action: input,
  payloadFingerprint: await new FingerprintPersonnelActionRequestService().fingerprint({
    employeeId,
    action: input,
    expectedCompanyRevision: null,
  }),
  requestedByEmployeeId: employeeId,
  requestedByEmployeeCode: "E001",
  requestedByEmployeeName: "Example Person",
  baseEmployeeRevision: 1,
  baseOrganizationRevision: null,
  baseCompanyRevision: null,
  status: "approved",
  currentStep: null,
  createdAt: 0,
  appliedActionId: null,
  withdrawnAt: null,
}
const action: PersonnelActionRecord = {
  id: "action-1",
  employeeId,
  kind: input.kind,
  eventOn: input.eventOn,
  recordedAt: 0,
  recordedByAccountId: accountId,
  requestedByEmployeeId: employeeId,
  sourceType: "application",
  sourceApplicationId: request.applicationId,
  correctsActionId: null,
  operationId: "application:7",
  payloadFingerprint: request.payloadFingerprint,
  summary: { kind: input.kind, eventOn: input.eventOn, status: "leave" },
}

const history = new EmployeeHistoryEntity({ employeeId, records: [] })

function complete(
  state: Readonly<{
    request: PersonnelActionRequestRecord | null
    failure?: Error
    raced?: PersonnelActionRecord | null
  }>,
) {
  return new CompleteApprovedPersonnelActionRequest(unitContext, {
    actions: repositoryFake(PersonnelActionAdapter, {
      findByOperationId: async (operationId) =>
        operationId === action.operationId ? (state.raced ?? null) : null,
    }),
    execution: repositoryFake(RevalidatePersonnelActionExecutionAdapter, {
      prepare: async () => [],
    }),
    completion: repositoryFake(PersonnelActionCompletionAdapter, {
      prepare: async () => ({
        command: {
          session,
          employeeId,
          input,
          idempotencyKey: action.operationId,
          expectedEmployeeRevision: 1,
          expectedOrganizationRevision: null,
        },
        action,
        projection: { before: history, after: history, summary: action.summary },
        references: new PersonnelReferencesValue({ units: [], employees: [], definitions: [] }),
        businessDate: CalendarDateValue.restore("2030-06-01"),
        revisions: { companyRevision: 1, employeeRevision: 1, organizationRevision: 0 },
        change: null,
      }),
    }),
    persistence: repositoryFake(PersonnelActionPersistenceAdapter, {
      executeAuthorized: async () => state.failure ?? true,
    }),
  }).execute({
    request: state.request,
    session,
    accountId,
    completedAt: new Date("2030-06-01T00:00:00Z"),
  })
}

test("読めない申請、承認前の申請、取り下げた申請は実行しない", async () => {
  expect(await complete({ request: null })).toMatchObject({
    constructor: CompanyNotFoundError,
    code: "personnel_action_request_not_found",
  })

  for (const changed of [{ status: "pending" as const }, { withdrawnAt: 1 }]) {
    expect(await complete({ request: { ...request, ...changed } })).toMatchObject({
      constructor: CompanyConflictError,
      code: "already_decided",
    })
  }
})

test("申請の行に残した指紋が申請の内容と合わなければ、実行しない", async () => {
  expect(await complete({ request: { ...request, payloadFingerprint: "other" } })).toMatchObject({
    constructor: CompanyConflictError,
    code: "idempotency_conflict",
  })
})

test("反映済みの申請は同じ発令を返し、未反映なら発令を確定する", async () => {
  expect(await complete({ request: { ...request, appliedActionId: "applied" } })).toEqual({
    actionId: "applied",
  })
  expect(await complete({ request })).toEqual({ actionId: action.id })
})

test("保存に失敗しても、同じ申請の発令が先に確定していればそれを返す", async () => {
  const failure = new CompanyConflictError("raced", "personnel_action_stale")

  expect(await complete({ request, failure, raced: { ...action, id: "raced" } })).toEqual({
    actionId: "raced",
  })
  expect(await complete({ request, failure })).toBe(failure)
  // 冪等キーが同じ文字列でも、別の経路の発令は返さない。
  expect(
    await complete({ request, failure, raced: { ...action, sourceApplicationId: null } }),
  ).toBe(failure)
})
