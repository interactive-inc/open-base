import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"
import { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

type Props = Readonly<{
  inquiryId: string
  entryId: string
  canReadEscalated: boolean
}>

/** 読む人に見える問い合わせに、訂正の経過が記録されているか。 */
export class HasInquiryCorrection {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    const inquiry = await new InquiryRepository(this.c).readState(props.inquiryId)

    if (!new IsInquiryVisibleService().isInquiryVisible(inquiry, props.canReadEscalated)) {
      return false
    }

    const entry = await new InquiryEntryRepository(this.c).readCorrected(props.entryId)

    return entry.corrected?.inquiry_id === props.inquiryId && entry.corrected.corrects_id !== null
  }
}
