import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { AccountEmployeeLinkResolutionError } from "@open-base/core/company/profile/domain/errors"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"

type LinkQuery =
  | Readonly<{ kind: "by_account"; accountId: SystemAccountId; asOf?: CalendarDate }>
  | Readonly<{ kind: "by_employee"; employeeId: EmployeeId; asOf?: CalendarDate }>

type AccountEmployeeLinkRecord = Readonly<{
  link: AccountEmployeeLink
}>

type ReadLinkResult =
  | Readonly<{ ok: true; records: ReadonlyArray<AccountEmployeeLinkRecord> }>
  | Readonly<{ ok: false; cause: unknown }>

type LinkPort = {
  find(query: LinkQuery): Promise<ReadLinkResult>
}

type EligibilityResult =
  | Readonly<{ ok: true; eligible: boolean }>
  | Readonly<{ ok: false; cause: unknown }>

/** System Account の利用可否を Company へ渡すための抽象境界。 */
type EligibilityPort = {
  evaluate(accountId: SystemAccountId): Promise<EligibilityResult>
}

type ResolveAccountEmployeeLinkResult =
  | Readonly<{ kind: "found"; link: AccountEmployeeLink }>
  | Readonly<{ kind: "not_found" }>
  | Readonly<{ kind: "ineligible" }>
  | Readonly<{ kind: "invalid_link"; error: AccountEmployeeLinkResolutionError }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

type Props = Readonly<{
  query: LinkQuery
}>

/**
 * Company が所有する Account と Employee の対応を一意に解決し、System が提供する
 * Account eligibility も同じ読取境界で検査する。評価不能時は対応を推測しない。
 */
export class ResolveAccountEmployeeLink {
  constructor(
    private readonly linkPort: LinkPort,
    private readonly eligibilityPort: EligibilityPort,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ResolveAccountEmployeeLinkResult> {
    let loaded: ReadLinkResult

    try {
      loaded = await this.linkPort.find(props.query)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }

    if (!loaded.ok) {
      return { kind: "unavailable", cause: loaded.cause }
    }

    if (loaded.records.length === 0) {
      return { kind: "not_found" }
    }

    if (loaded.records.length !== 1) {
      return {
        kind: "invalid_link",
        error: new AccountEmployeeLinkResolutionError("account_link_ambiguous"),
      }
    }

    const record = loaded.records[0]!

    if (props.query.kind === "by_account" && record.link.accountId !== props.query.accountId) {
      return {
        kind: "invalid_link",
        error: new AccountEmployeeLinkResolutionError("account_link_account_mismatch"),
      }
    }

    if (props.query.kind === "by_employee" && record.link.employeeId !== props.query.employeeId) {
      return {
        kind: "invalid_link",
        error: new AccountEmployeeLinkResolutionError("account_link_employee_mismatch"),
      }
    }

    let eligibility: EligibilityResult

    try {
      eligibility = await this.eligibilityPort.evaluate(record.link.accountId)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }

    if (!eligibility.ok) {
      return { kind: "unavailable", cause: eligibility.cause }
    }

    if (!eligibility.eligible) {
      return { kind: "ineligible" }
    }

    return { kind: "found", link: record.link }
  }
}
