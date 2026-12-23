import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  CompanyOperationError,
  CompanySnapshotRevisionError,
  CompanyUnexpectedError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"

type Props = Readonly<{
  code: string
  effectiveOn: string
  organizationRevision: number
}>

type PersonnelPosition = Readonly<{
  title: string
  reference: Readonly<{
    organizationId: string
    organizationRevision: number
    resourceId: string
    resourceRevision: number
    code: string
    effectiveOn: string
  }>
}>

/** 発令で指定した役職コードを、確認した会社版と発効日の役職名と参照に解決する。 */
export class ReadPersonnelPosition {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<PersonnelPosition | CompanyOperationError> {
    const snapshot = await new ReadCompanyResources(this.c).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      organizationRevision: props.organizationRevision,
      effectiveOn: CalendarDateValue.restore(props.effectiveOn),
      types: ["position"],
      codes: [props.code],
    })

    if (!snapshot.ok) {
      return snapshot.cause instanceof CompanySnapshotRevisionError
        ? new CompanyValidationError("確認した会社版が見つかりません", "invalid_change")
        : new CompanyUnexpectedError("役職履歴を取得できません", { cause: snapshot.cause })
    }

    if (snapshot.resources.length !== 1) {
      return new CompanyValidationError(
        "指定した会社版と日付の役職コードを一意に解決できません",
        "invalid_change",
      )
    }

    const resource = snapshot.resources[0]
    const title = resource?.readText("officialName")

    if (resource === undefined || title === null || title === undefined) {
      return new CompanyValidationError("役職名が不正です", "invalid_change")
    }

    return {
      title,
      reference: {
        organizationId: resource.organizationId,
        organizationRevision: snapshot.organizationRevision,
        resourceId: resource.id,
        resourceRevision: resource.revision,
        code: props.code,
        effectiveOn: props.effectiveOn,
      },
    }
  }
}
