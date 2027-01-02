import { SequentialApprovalValue } from "@open-base/core/approval/workflow/domain/values/sequential-approval.value"

// 未処理の申請について次の担当者への通知を準備する。送信や承認は行わない。
const row = { decision: null, consumedAt: null, expiresAt: "2026-05-01T00:00:00Z" }
const status = SequentialApprovalValue.status(row, "2026-04-01T00:00:00Z")
const progress = new SequentialApprovalValue({ approvers: ["reviewer", "manager"], completed: 1 })

if (status === "pending" && progress.principal) {
  console.log({
    recipient: progress.principal,
    body: "申請を確認してください",
    final: progress.finishes("approved"),
  })
}
