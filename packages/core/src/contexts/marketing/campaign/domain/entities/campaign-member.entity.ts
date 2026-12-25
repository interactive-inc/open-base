import { ConflictError } from "@open-base/core/lib/errors"
import type { CampaignMemberChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-member-change.value"

type Props = Readonly<{ version: CampaignMemberChangeValue }>

/** 名簿の一人の今の形。前の形は残さない。もう一度当たることがあるので、状態はどの向きにも直せる。 */
export class CampaignMemberEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  get revision() {
    return this.version.revision
  }

  /** 全ての項目を入れ替えた一人。読んだ番号が今の番号でなければ、ほかの人が先に直している。 */
  change(command: CampaignMemberChangeValue) {
    return command.expected_revision === this.revision
      ? new CampaignMemberEntity({ version: command })
      : new ConflictError("campaign_member_revision_conflict")
  }
}
