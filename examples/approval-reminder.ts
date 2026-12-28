import { SequentialApprovalValue } from "@open-base/core/system/workflow/domain/values/sequential-approval.value"
import { MessageDraftValue } from "@open-base/core/chat/conversations/domain/values/message-draft.value"

// 未処理の申請について次の担当者への通知を準備する。送信や承認は行わない。
const row = { decision: null, consumedAt: null, expiresAt: "2026-05-01T00:00:00Z" }
const status = SequentialApprovalValue.status(row, "2026-04-01T00:00:00Z")
const progress = new SequentialApprovalValue({ approvers: ["reviewer", "manager"], completed: 1 })
if (status === "pending" && progress.principal) {
  const draft = new MessageDraftValue({
    body: "申請を確認してください",
    attachmentIds: [],
    mentionUserIds: [progress.principal],
  })
  const recipients = draft.recipients({
    members: ["sender", "manager"],
    sender: "sender",
    quotedAuthor: null,
  })
  if (
    recipients &&
    draft.acceptsAttachments({ channelId: "review", userId: "sender", attachments: [] })
  ) {
    console.log({ recipients, digest: await draft.digest(), final: progress.finishes("approved") })
  }
}
