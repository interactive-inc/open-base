import type { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"
import type { FeedbackLabelChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-label-change.value"
import type { FeedbackReportValue } from "@open-base/core/feedback/feedback/domain/values/feedback-report.value"

type Report = ConstructorParameters<typeof FeedbackReportValue>[0]
type Saved = ConstructorParameters<typeof FeedbackEntity>[0]
type Label = ConstructorParameters<typeof FeedbackLabelChangeValue>[0]

/** 使う人が送る報告。 */
export function reportOf(extra: Partial<Report> = {}): Report {
  return {
    id: crypto.randomUUID(),
    type: "bug",
    title: "Export stops",
    body: "It stops half way.",
    label_ids: [],
    ...extra,
  }
}

/** 保存した報告の最初の版。 */
export function savedOf(report: Report, extra: Partial<Saved> = {}): Saved {
  return {
    id: report.id,
    revision: 1,
    type: report.type,
    title: report.title,
    body: report.body,
    status: "open",
    labelIds: report.label_ids,
    reporterAccountId: crypto.randomUUID(),
    ...extra,
  }
}

/** ラベルの最初の版。 */
export function labelOf(name = "Search", extra: Partial<Label> = {}): Label {
  return { id: crypto.randomUUID(), expected_revision: 0, name, ...extra }
}
