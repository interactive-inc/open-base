import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { requireActiveEmployee } from "@/api/http/auth/require-active-employee"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { AuthorizeSubmissionDecider } from "@open-base/core/system/workflow/interface/queries/authorize-submission-decider"

type Props = Readonly<{
  kind: "invoice" | "journal_entry"
  id: string
  revision: number
  applicationNumber: number
}>

/** 申請の要約に載らない行だけを、判断する人の資格と閲覧の記録が同時に確かめられたときに返す。 */
export async function readApprovalLines(c: Context<HonoEnv>, props: Props) {
  const actor = await requireActiveEmployee(c, "submission_decider")
  const context = withRevisionAccess(c, actor)
  const invoice = props.kind === "invoice"
  const record = invoice
    ? await new InvoiceRepository(context).find(props.id, props.revision)
    : await new JournalEntryRepository(context).find(props.id, props.revision)
  const payload = record?.approvalPayload
  if (!record || !payload || record.id !== props.id || record.revision !== props.revision) {
    throw new HTTPException(404, { message: "approval_lines_not_found" })
  }

  // 取消を申請する人は下書きの作成者とは限らない。取消の権限がない人の申請を経由して明細を見せない。
  const voiding = record.version.status === "issued"
  const decider = await new AuthorizeSubmissionDecider(context).execute({
    number: props.applicationNumber,
    procedure: invoice ? c.env.INVOICE_APPROVAL_PROCEDURE : c.env.JOURNAL_APPROVAL_PROCEDURE,
    payload,
    author: voiding ? null : record.preparedBy,
    authorPermissions: voiding ? ["invoice:read", "invoice:write"] : [],
  })
  if (decider instanceof Error) {
    throw toHttpException(decider)
  }
  if (!decider) {
    throw new HTTPException(404, { message: "approval_lines_not_found" })
  }

  try {
    await actor.db.batch([
      ...actor.guards,
      decider,
      ...actor.audit({
        targetType: props.kind,
        targetId: props.id,
        revision: props.revision,
        action: props.kind + ".approval_lines.read",
        metadata: { applicationNumber: props.applicationNumber },
      }),
    ])
  } catch (error) {
    throw new HTTPException(503, { message: "approval_lines_unavailable", cause: error })
  }

  const lines =
    "kind" in record.version
      ? record.version.lines.map((line) => ({
          description: line.description,
          quantity: line.quantity,
          unit_minor: line.unit_minor,
          discount_minor: line.discount_minor,
          amount_minor: line.amount_minor,
          tax: { category: line.tax.category },
        }))
      : record.version.lines.map((line) => ({
          side: line.side,
          account_code: line.account_code,
          sub_account_code: line.sub_account_code,
          amount_minor: line.amount_minor,
          memo: line.memo,
        }))
  return {
    id: props.id,
    revision: props.revision,
    application_number: props.applicationNumber,
    lines,
  }
}
