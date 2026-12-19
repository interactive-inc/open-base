import {
  openCompanyRevisions,
  type CompanyRevisionStorage,
} from "@/contexts/company/organization/interface/operations/open-company-revisions"
import { openCompanyResources } from "@/contexts/company/revision/interface/operations/open-company-resources"

/** 実際の保存と照会を使って、ローカルDBに試験データを準備する。 */
export class RevisionFixture {
  readonly findMany
  readonly write
  constructor(context: CompanyRevisionStorage) {
    this.findMany = openCompanyResources(context).findMany
    this.write = openCompanyRevisions(context)
  }
}
