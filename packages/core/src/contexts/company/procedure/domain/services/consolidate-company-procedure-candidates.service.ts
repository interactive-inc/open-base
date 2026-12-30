import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/procedure/domain/values/workflow-step-candidate-snapshot.value"

type Props<Person extends string, Account extends string> = Readonly<{
  step: Readonly<{
    approvers: ReadonlyArray<unknown>
    approval_mode: "all" | "minimum" | "any"
    minimum_approvals?: number | undefined
  }>
  matches: ReadonlyArray<
    Readonly<{
      employeeId: Person
      accountId: Account
      provenance: Readonly<{
        selector_index: number
        selector: unknown
        evidence: Readonly<Record<string, unknown>>
      }>
    }>
  >
  excludedEmployeeIds?: ReadonlySet<Person> | undefined
  resolvedAt: string
  dueAt: string | null
}>

export class ConsolidateCompanyProcedureCandidatesService {
  /** 通常候補だけで決定できる段に限り、期限後の候補も含めた一覧を返す。 */
  resolve<Person extends string, Account extends string>(props: Props<Person, Account>) {
    const primary = this.consolidate(this.rows(props, "primary"))
    const count = new Set(primary.map((candidate) => candidate.employeeId)).size
    const requiredApprovals = this.requiredApprovals(props.step, count)

    if (count === 0 || requiredApprovals > count) {
      return null
    }

    const escalation = this.rows(props, "escalation")

    return {
      requiredApprovals,
      candidates: escalation.length === 0 ? primary : this.consolidate([...primary, ...escalation]),
    }
  }

  private requiredApprovals(step: Props<string, string>["step"], count: number): number {
    if (step.approval_mode === "all") {
      return count
    }

    if (step.approval_mode === "minimum") {
      return step.minimum_approvals ?? 1
    }

    return 1
  }

  /** 従業員、次にアカウントの出現順を保つ。期限後の条件番号はその一覧の先頭から数える。 */
  private rows<Person extends string, Account extends string>(
    props: Props<Person, Account>,
    source: "primary" | "escalation",
  ): ReadonlyArray<WorkflowStepCandidateSnapshot<Person, Account>> {
    type Evidence = Props<Person, Account>["matches"][number]["provenance"]

    const byEmployee = new Map<Person, Map<Account, Evidence[]>>()
    const offset = props.step.approvers.length

    for (const match of props.matches) {
      const primary = match.provenance.selector_index < offset

      if (primary !== (source === "primary") || props.excludedEmployeeIds?.has(match.employeeId)) {
        continue
      }

      const byAccount = byEmployee.get(match.employeeId) ?? new Map<Account, Evidence[]>()
      const evidence = byAccount.get(match.accountId) ?? []

      evidence.push(
        primary
          ? match.provenance
          : {
              ...match.provenance,
              selector_index: match.provenance.selector_index - offset,
            },
      )

      byAccount.set(match.accountId, evidence)
      byEmployee.set(match.employeeId, byAccount)
    }

    return [...byEmployee.entries()].flatMap((employee) =>
      [...employee[1].entries()].map((account) => ({
        employeeId: employee[0],
        accountId: account[0],
        source,
        selectorsJson: JSON.stringify(account[1]),
        eligibleFrom: source === "primary" ? null : props.dueAt,
        resolvedAt: props.resolvedAt,
      })),
    )
  }

  /** Accountごとに通常候補を優先し、双方の資格根拠を保持する。 */
  consolidate<Person extends string, Account extends string>(
    candidates: ReadonlyArray<WorkflowStepCandidateSnapshot<Person, Account>>,
  ): ReadonlyArray<WorkflowStepCandidateSnapshot<Person, Account>> {
    const byAccount = new Map<Account, WorkflowStepCandidateSnapshot<Person, Account>>()

    for (const candidate of candidates) {
      const previous = byAccount.get(candidate.accountId)

      if (previous === undefined) {
        byAccount.set(candidate.accountId, candidate)

        continue
      }

      const preferred = previous.source === "primary" ? previous : candidate

      byAccount.set(candidate.accountId, {
        ...preferred,
        selectorsJson: JSON.stringify([
          ...JSON.parse(previous.selectorsJson),
          ...JSON.parse(candidate.selectorsJson),
        ]),
      })
    }

    return [...byAccount.values()]
  }
}
