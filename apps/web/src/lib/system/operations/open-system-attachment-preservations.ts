import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

/** 添付の保全を、現在の操作資格と監査の検査を含むtransactionで扱う保存口を開く。 */
export function openSystemAttachmentPreservations(
  context: Parameters<AttachmentPreservationRepository["withAuthorization"]>[0] & SystemD1Context,
): ReturnType<AttachmentPreservationRepository["withAuthorization"]> {
  return new AttachmentPreservationRepository(createContext(context)).withAuthorization(context)
}
