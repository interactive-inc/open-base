type Props = Readonly<
  | { machineKind: "agent" | "service" | "connector" | null }
  | { accountKind: "human" | "ai" | null; delegated: boolean }
>

/** 認証済みの操作の主体。資格情報そのものは受け取らず、代理実行を人の判断と区別する。 */
export class OperationPrincipalValue {
  readonly kind: "anonymous" | "human" | "delegated_agent" | "autonomous_agent" | "service"

  constructor(props: Props) {
    if ("machineKind" in props) {
      this.kind =
        props.machineKind === "service" || props.machineKind === "connector"
          ? "service"
          : "autonomous_agent"
    } else if (props.accountKind === null) {
      this.kind = "anonymous"
    } else if (props.accountKind === "human") {
      this.kind = props.delegated === false ? "human" : "delegated_agent"
    } else {
      this.kind = "autonomous_agent"
    }

    Object.freeze(this)
  }
}
