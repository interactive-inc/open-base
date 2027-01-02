import type { RegulationEntity } from "@open-base/core/regulation/regulation/domain/entities/regulation.entity"
import { RegulationEventRepository } from "@open-base/core/regulation/regulation/infrastructure/repositories/regulation-event.repository"
import { RegulationRepository } from "@open-base/core/regulation/regulation/infrastructure/repositories/regulation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"

type Props = Readonly<{
  regulationId: string
  revision: number
  attachmentId: string
  /** 全ての版を読めるか。読めない従業員には、確認を記録する版（周知した確定の版）だけを見せる。 */
  readsEveryRevision: boolean
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** 規程の版が指す原本を、取り出しを監査に残してから開く。 */
export class ReadRegulationDocument {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const regulation = (
      await new RegulationRepository(this.c).find(props.regulationId, props.revision)
    ).target

    const isReadable =
      regulation !== null && (props.readsEveryRevision || (await this.isNoticed(regulation)))

    let reference = isReadable
      ? regulation.version.documents.find((item) => item.attachment_id === props.attachmentId)
      : undefined

    // 届出と意見の原本は、周知の対象者にも公開しない。
    if (!reference && regulation && props.readsEveryRevision) {
      const events = await new RegulationEventRepository(this.c).list(props.regulationId)

      reference = events.find(
        (event) =>
          event.revision === props.revision && event.document?.attachment_id === props.attachmentId,
      )?.document
    }

    return new ReadLinkedAttachment(this.c).execute({
      reference,
      audit: {
        targetType: "regulation",
        targetId: props.regulationId,
        revision: props.revision,
        action: "regulation.document.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }

  private async isNoticed(regulation: RegulationEntity) {
    return regulation.isNoticed(await new RegulationEventRepository(this.c).list(regulation.id))
  }
}
