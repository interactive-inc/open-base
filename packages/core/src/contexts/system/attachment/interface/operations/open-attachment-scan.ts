import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-scan.adapter"

/** 添付の内容の検査の状態を読む。応答で unscanned や検査待ちを示すときに使う。 */
export type AttachmentScanLookupPort = Pick<AttachmentScanAdapter, "find" | "findMany">

export function openAttachmentScan(
  ...args: ConstructorParameters<typeof AttachmentScanAdapter>
): AttachmentScanLookupPort {
  const target = new AttachmentScanAdapter(...args)
  return Object.freeze({
    find: target.find.bind(target),
    findMany: target.findMany.bind(target),
  })
}
