import type { AttachmentContentScanner } from "@open-base/core/attachment/attachment/domain/services/attachment-content-scanner.service"

type Input = Parameters<AttachmentContentScanner["scan"]>[0]

type Result = Awaited<ReturnType<AttachmentContentScanner["scan"]>>

/**
 * 決めた結果を返すだけの試験用の検査器。内容を検査しないので配布物に含めず、配備の検査器にしない。
 * clean を返すまま配備すると、unscanned と示されないまま取り出せてしまう。
 */
export class StaticAttachmentContentScannerAdapter implements AttachmentContentScanner {
  readonly calls: Input[] = []

  constructor(private readonly result: Result) {}

  async scan(input: Input): Promise<Result> {
    this.calls.push(input)

    return this.result
  }
}
