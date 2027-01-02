import { ApplicationSubjectValue } from "@open-base/core/company/procedure/domain/values/application-subject.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"

/** 会社の申請の案件だけを読む。評価など、ほかの業務の案件は番号を知っていても見つからない。 */
export function systemProposalQuery(c: Context) {
  return new SystemProposals(c).withVisibility({ visibleSubject: ApplicationSubjectValue.TYPE })
}
