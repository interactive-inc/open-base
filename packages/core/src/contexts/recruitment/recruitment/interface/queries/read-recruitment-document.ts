import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/application.repository"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"

type Props = Readonly<{
  applicationId: string
  revision: number
  attachmentId: string
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  range: string | undefined
}>

/** 応募の選考担当だけが応募書類を開ける。開示の一覧には書類も識別子も含めない。 */
export class ReadRecruitmentDocument {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const document = await new ApplicationRepository(this.c).document(
      props.applicationId,
      props.revision,
      props.attachmentId,
    )

    return new ReadLinkedAttachment(this.c).execute({
      reference: document?.reference,
      guards: document ? [document.guard] : [],
      audit: {
        targetType: "recruitment_application",
        targetId: props.applicationId,
        revision: props.revision,
        action: "recruitment_application.document.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }
}
