import { createContext } from "@open-base/core/lib/database/execution-context"
import { AttachmentReconciliationAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-reconciliation.adapter"

/** 添付本体の実在を照合し、実行と結果をSystem batch jobへ、欠損と失敗をSystem通知へ記録する。 */
export function reconcileSystemAttachmentObjects(
  ...input: Parameters<AttachmentReconciliationAdapter["run"]>
): ReturnType<AttachmentReconciliationAdapter["run"]> {
  return new AttachmentReconciliationAdapter(createContext(input[0])).run(...input)
}
