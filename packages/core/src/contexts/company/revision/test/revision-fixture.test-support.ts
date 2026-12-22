import { createContext } from "@open-base/core/lib/database/execution-context"
import {
  OpenCompanyRevisions,
  type CompanyRevisionStorage,
} from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"

/** 実際の保存と照会を使って、ローカルDBに試験データを準備する。 */
export class RevisionFixture {
  readonly findMany
  readonly write
  constructor(context: CompanyRevisionStorage & { database: D1Database }) {
    const c = createContext(context.database)
    const resources = new ReadCompanyResources(c)
    this.findMany = resources.findMany.bind(resources)
    this.write = new OpenCompanyRevisions(c, context).append
  }
}
