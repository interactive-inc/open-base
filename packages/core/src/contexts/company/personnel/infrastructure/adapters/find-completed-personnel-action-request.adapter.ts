import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ConflictError, UnexpectedError } from "@open-base/core/lib/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import {
  CompanyConflictError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { FingerprintPersonnelActionRequestService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action-request.service"
import { FindPersonnelActionRequest } from "@open-base/core/company/personnel/interface/queries/find-personnel-action-request"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"

type Props = Readonly<{
  session: CompanySessionValue
  idempotencyKey: string
  action: PersonnelActionInputValue["action"]
  requesterId: EmployeeId
  employeeCode: string
  baseCompanyRevision?: number
  baseEmployeeRevision: number
  baseOrganizationRevision: number | null
}>

type CompletedPersonnelActionRequest = Readonly<{
  id: string
  applicationId: number
  targetEmployeeId: EmployeeId | null
  targetEmployeeCode: string
  kind: string
  status: PersonnelActionRequestRecord["status"]
  currentStep: string | null
  createdAt: string
}>

/** 同じ冪等キーで作成済みの人事変更申請を返す。内容が違えば競合、無ければ null を返す。 */
export class FindCompletedPersonnelActionRequestAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<CompletedPersonnelActionRequest | ApplicationError | null> {
    const existing = await new FindPersonnelActionRequest(this.c).execute({
      session: props.session,
      id: props.idempotencyKey,
    })

    if (existing instanceof CompanyConflictError) {
      return new ConflictError(existing.message, existing.code)
    }

    if (existing instanceof CompanyOperationError) {
      return new UnexpectedError("完了済み人事変更申請を検証できません", { cause: existing })
    }

    if (existing === null) {
      return null
    }

    const fingerprint = await new FingerprintPersonnelActionRequestService().fingerprint({
      employeeId: existing.targetEmployeeId ?? `prospective:${props.employeeCode}`,
      action: props.action,
      expectedCompanyRevision: props.baseCompanyRevision ?? null,
    })

    if (
      existing.payloadFingerprint !== fingerprint ||
      existing.requestedByEmployeeId !== props.requesterId ||
      existing.targetEmployeeCode !== props.employeeCode ||
      existing.baseEmployeeRevision !== props.baseEmployeeRevision ||
      existing.baseCompanyRevision !== (props.baseCompanyRevision ?? null) ||
      existing.baseOrganizationRevision !== props.baseOrganizationRevision
    ) {
      return new ConflictError(
        "Idempotency-Key is already used by another personnel action request",
        "idempotency_conflict",
      )
    }

    return {
      id: existing.id,
      applicationId: existing.applicationId,
      targetEmployeeId: existing.targetEmployeeId,
      targetEmployeeCode: existing.targetEmployeeCode,
      kind: existing.kind,
      status: existing.status,
      currentStep: existing.currentStep,
      createdAt: new Date(existing.createdAt * 1_000).toISOString(),
    }
  }
}
