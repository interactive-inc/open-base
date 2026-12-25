import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { StepAuthoritySubjectService } from "@open-base/core/company/procedure/domain/services/step-authority-subject.service"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { describe, expect, test } from "vitest"

const applicant = WorkforceIdValue.restore("employee", "00000000-0000-4000-8000-000000000001")
const target = WorkforceIdValue.restore("employee", "00000000-0000-4000-8000-000000000002")
const prior = WorkforceIdValue.restore("employee", "00000000-0000-4000-8000-000000000003")

const stepWith = (settings: Readonly<{ exclude_prior_deciders?: boolean }> = {}) => {
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        { key: "review", name: "Review", approvers: [{ type: "direct_manager" }], ...settings },
      ],
    },
  })
  const step = policy instanceof Error ? undefined : policy.workflow?.steps[0]
  if (step === undefined) {
    throw new Error("procedure step is missing")
  }
  return step
}

const resolve = (props: Partial<Parameters<StepAuthoritySubjectService["resolve"]>[0]>) =>
  new StepAuthoritySubjectService().resolve({
    step: stepWith(),
    applicantId: applicant,
    authoritySubject: null,
    priorDeciderIds: [],
    ...props,
  })

describe("段階の資格を誰に対して見るか", () => {
  test("業務が決めていなければ、申請者に対して見て、申請者を外す", () => {
    expect(resolve({})).toEqual({
      employeeId: applicant,
      departmentCode: null,
      excludedEmployeeIds: new Set([applicant]),
    })
  })

  test("業務が決めた相手に対して見て、申請者も必ず外す", () => {
    expect(
      resolve({
        authoritySubject: {
          employeeId: target,
          departmentCode: "SALES",
          excludedEmployeeIds: new Set([target]),
        },
      }),
    ).toEqual({
      employeeId: target,
      departmentCode: "SALES",
      excludedEmployeeIds: new Set([applicant, target]),
    })
  })

  test("対象がまだ従業員でない申請を、申請者に対して見る申請に読み替えない", () => {
    expect(
      resolve({
        authoritySubject: {
          employeeId: null,
          departmentCode: "SALES",
          excludedEmployeeIds: new Set(),
        },
      }),
    ).toEqual({
      employeeId: null,
      departmentCode: "SALES",
      excludedEmployeeIds: new Set([applicant]),
    })
  })

  test("申請者が退職していれば、業務が決めた相手と外す人だけが残る", () => {
    expect(resolve({ applicantId: null })).toEqual({
      employeeId: null,
      departmentCode: null,
      excludedEmployeeIds: new Set(),
    })
  })

  test("前の段階で判断した人は、段階の設定が求めるときだけ外す", () => {
    expect(resolve({ priorDeciderIds: [prior] }).excludedEmployeeIds).toEqual(new Set([applicant]))
    expect(
      resolve({
        step: stepWith({ exclude_prior_deciders: true }),
        priorDeciderIds: [prior],
      }).excludedEmployeeIds,
    ).toEqual(new Set([applicant, prior]))
  })
})
