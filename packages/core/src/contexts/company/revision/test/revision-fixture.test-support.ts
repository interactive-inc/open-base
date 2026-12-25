import { createContext } from "@open-base/core/lib/database/create-context"
import { OpenCompanyRevisions } from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"

/** 実際の保存と照会を使って、ローカルDBに試験データを準備する。 */
export class RevisionFixture {
  readonly findMany
  readonly write
  constructor(context: { database: D1Database }) {
    const c = openCompanyAccess(
      createContext({ env: { DB: context.database, COMPANY_TIME_ZONE: "Asia/Tokyo" } }),
    )

    const resources = new ReadCompanyResources(c)
    const revisions = new OpenCompanyRevisions(c)

    this.findMany = resources.findMany.bind(resources)
    this.write = revisions.append.bind(revisions)
  }
}
