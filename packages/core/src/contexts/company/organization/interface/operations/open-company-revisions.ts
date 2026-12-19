import { openCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import { OrganizationRevisionProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-revision-projection.adapter"

export type CompanyRevisionStorage = Omit<
  Parameters<typeof openCompanyRevisionRepository>[0],
  "prepareProjection"
>

export function openCompanyRevisions(context: CompanyRevisionStorage) {
  const projection = new OrganizationRevisionProjectionAdapter(context)
  return openCompanyRevisionRepository({
    ...context,
    prepareProjection: projection.prepare.bind(projection),
  })
}
