import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  usableContact,
  type ContactSubject,
  type ContactVersion,
} from "@open-base/core/external/contact/interface/queries/utils"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  contact: ContactVersion
  subject: ContactSubject
  on: string
}>

/** 他の業務が相手の連絡先の版を指すときに、保存と同じバッチで、同じ条件を確かめる。 */
export class RequireSubjectContact {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(this.c.env.DB, usableContact(props.contact, props.subject, props.on))
  }
}
