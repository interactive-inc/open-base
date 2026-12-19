import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CompanyResourceType } from "@open-base/core/company/revision/domain/catalogs/company-resource-type.catalog"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

export type CompanyResourceQuery = Readonly<{
  organizationId: string
  types: ReadonlyArray<CompanyResourceType>
  ids?: ReadonlyArray<string>
  codes?: ReadonlyArray<string>
  /** 雇用の版を確定した後、その版の従業員で絞る。 */
  employmentEmployeeIds?: ReadonlyArray<string>
  /** Account 対応の版を確定した後、その版の従業員で絞る。 */
  accountLinkEmployeeIds?: ReadonlyArray<string>
  /** Account 対応の版を確定した後、その版の Account で絞る。 */
  accountLinkAccountIds?: ReadonlyArray<string>
  effectiveOn?: CalendarDate
  /** 時点までに開始した終了済み資源も、履歴上の参照先として返す。 */
  includeEnded?: boolean
  organizationRevision?: number
}>

export type CompanyResourceReadResult =
  | Readonly<{
      ok: true
      organizationRevision: number
      resources: ReadonlyArray<ResourceRevisionValue>
    }>
  | Readonly<{ ok: false; cause: unknown }>

export type CompanyResourceWriteResult =
  | Readonly<{ kind: "applied"; organizationRevision: number; replayed: boolean }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>
  | Readonly<{ kind: "conflict"; actualRevision: number }>
  | Readonly<{ kind: "command_conflict" }>
  | Readonly<{
      kind: "resource_conflict"
      type: CompanyResourceType
      id: string
      actualRevision: number
    }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

export type CompanyResourceReader = Readonly<{
  findMany: (query: CompanyResourceQuery) => Promise<CompanyResourceReadResult>
}>
