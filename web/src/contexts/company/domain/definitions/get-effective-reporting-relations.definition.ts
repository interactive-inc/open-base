import type {
  CompanyResourceEntity,
  CompanyResourceProps,
} from "@/contexts/company/domain/entities/company-resource.entity"
import type { CompanyReportingRelationRevision } from "@/contexts/company/domain/values/company-reporting-relation-timeline.value"
import { CompanyResourceEffectiveHistoryValue } from "@/contexts/company/domain/values/company-resource-effective-history.value"
import type { CompanyResourceValidationError } from "@/contexts/company/domain/errors"

/** 採番用の全履歴への参照を保ちながら、期間生成の基準から訂正済みの版を外す。 */
export function getEffectiveReportingRelations(
  history: ReadonlyArray<CompanyResourceEntity>,
  revisions: ReadonlyArray<CompanyReportingRelationRevision>,
): ReadonlyArray<CompanyResourceEntity> | CompanyResourceValidationError {
  const key = (resource: CompanyResourceProps) =>
    JSON.stringify([resource.organizationId, resource.type, resource.id, resource.revision])
  const requested = new Set(history.map(key))
  const effective = CompanyResourceEffectiveHistoryValue.create(
    revisions.filter((revision) => requested.has(key(revision))),
  )
  if (effective instanceof Error) return effective

  const retained = new Set(effective.resources.map(key))
  return Object.freeze(history.filter((resource) => retained.has(key(resource))))
}
