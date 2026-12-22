import type {
  AttachmentContentScanInput,
  AttachmentContentScanResult,
  AttachmentContentScanner,
} from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"

/**
 * 決めた結果を返すだけの試験用の検査器。内容を検査しないので配布物に含めず、配備の検査器にしない。
 * clean を返すまま配備すると、unscanned と示されないまま取り出せてしまう。
 */
export class StaticAttachmentContentScannerAdapter implements AttachmentContentScanner {
  readonly calls: AttachmentContentScanInput[] = []

  constructor(private readonly result: AttachmentContentScanResult | Error) {}

  async scan(input: AttachmentContentScanInput): Promise<AttachmentContentScanResult | Error> {
    this.calls.push(input)

    return this.result
  }
}
