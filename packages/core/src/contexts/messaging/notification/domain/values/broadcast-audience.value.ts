type Props = Readonly<{
  audience: "all" | "humans" | "agents"
}>

/** 一斉通知は対象の人と、その人が現在所有する AI に限る。所有者以外のアカウントを起点にたどらない。 */
export class BroadcastAudienceValue {
  readonly audience

  constructor(props: Props) {
    this.audience = props.audience
    Object.freeze(this)
  }

  recipients(
    directory: Readonly<{
      eligibleHumanIds: ReadonlySet<string | null>
      activeAccounts: readonly Readonly<{ id: string; kind: string; owner: string | null }>[]
    }>,
  ) {
    const humans = new Set<string>()

    for (const account of directory.activeAccounts) {
      if (account.kind === "human" && directory.eligibleHumanIds.has(account.id)) {
        humans.add(account.id)
      }
    }

    const recipients = new Set<string>()

    if (this.audience === "humans" || this.audience === "all") {
      for (const id of humans) {
        recipients.add(id)
      }
    }

    if (this.audience === "agents" || this.audience === "all") {
      for (const account of directory.activeAccounts) {
        if (account.kind === "ai" && account.owner !== null && humans.has(account.owner)) {
          recipients.add(account.id)
        }
      }
    }

    return [...recipients]
  }
}
