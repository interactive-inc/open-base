import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import type { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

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
