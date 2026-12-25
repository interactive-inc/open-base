import { ConflictError } from "@open-base/core/lib/errors"
import type { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"

type Props = Readonly<{ version: CampaignChangeValue }>

/** キャンペーンの版。終わったものをまた始めることがあるので、状態はどの向きにも直せる。 */
export class CampaignEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: CampaignChangeValue) {
    return command.expected_revision === 0
      ? new CampaignEntity({ version: command })
      : new ConflictError("campaign_revision_conflict")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: CampaignChangeValue) {
    return command.expected_revision === this.revision
      ? new CampaignEntity({ version: command })
      : new ConflictError("campaign_revision_conflict")
  }
}
