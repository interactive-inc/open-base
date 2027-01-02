import type { Context } from "@open-base/core/lib/database/execution-context"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/access/authorization/interface/queries/list-system-permission-holder-accounts"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { sql } from "drizzle-orm"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { UnavailableError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  reporter: string
  feedbackId: string
  change: "replied" | "closed" | "reopened"
  version: string | number
}>

/** 差出人や報告の題、返信の中身を通知に持ち出さない。自分の操作と停止済みの宛先には送らない。 */
export class FeedbackNotificationAdapter {
  constructor(private readonly c: Context) {}
  async prepare(props: Props) {
    if (props.reporter === this.c.var.revisions.access.accountId) {
      return []
    }

    const accountId = new AccountIdValue({ value: props.reporter }).value
    const holders = new ListSystemPermissionHolderAccounts(this.c)
    const permission = { permissionKey: "feedback:read", resource: null }
    const active = await holders.list(permission)

    if (active instanceof Error) {
      return new UnavailableError("feedback_recipient_unavailable", undefined, { cause: active })
    }

    if (!active.includes(accountId)) {
      return []
    }

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      employeeCodes: [],
      accountIds: [accountId],
    })

    if (guard instanceof Error) {
      return new UnavailableError("feedback_recipient_unavailable", undefined, { cause: guard })
    }

    const people = await new CompanyEmployeeDirectory(this.c).findForAccountIds([accountId])

    if (people instanceof Error) {
      return new UnavailableError("feedback_recipient_unavailable", undefined, { cause: people })
    }

    if (people.length !== 1 || people[0]?.employee.employment?.status !== "ACTIVE") {
      return []
    }

    const title = {
      replied: "報告に返信がありました",
      closed: "報告が終了しました",
      reopened: "報告が再開しました",
    }

    const statements = new PrepareSystemNotification(this.c).execute({
      recipientAccountIds: [props.reporter],
      kind: "feedback:" + props.change,
      title: title[props.change],
      source: { type: "support:feedback", id: props.feedbackId },
      publicationKey: `feedback:${props.feedbackId}:${props.change}:${props.version}:${props.reporter}`,
      createdAt: this.c.var.revisions.access.now,
    })

    return statements instanceof Error
      ? statements
      : [
          guard,
          batchGuard(
            this.c.env.DB,
            sql`EXISTS(SELECT 1 FROM (${holders.select(permission)}) WHERE account_id=${accountId})`,
          ),
          ...statements.map((statement) => toD1Statement(this.c.env.DB, statement)),
        ]
  }
}
