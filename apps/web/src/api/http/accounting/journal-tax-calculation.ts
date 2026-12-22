import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { JournalTaxCalculation } from "@open-base/core/accounting/journal/lib/plan-journal-entry"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"
import { RequireTaxProfileVersion } from "@open-base/core/accounting/tax/interface/queries/require-tax-profile-version"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"

/**
 * 仕訳の課税の行の税額を、消費税の公開操作で計算する。借方と貸方の課税の行を、それぞれ一枚の請求書と
 * 同じく税率ごとに一回だけ端数処理する。端数処理を省いた仕訳は自社の登録情報の端数処理を使い、その版が
 * 保存の時まで変わらないことを確かめる。仕訳を直接記録するときも、請求などから下書きを受けるときも使う。
 */
export function calculateJournalTax(
  c: Context,
  actor: RevisionAccess & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
) {
  return async (entry: EntryChangeValue): Promise<JournalTaxCalculation<D1PreparedStatement>> => {
    const setting = entry.tax
    if (setting === null) {
      return { result: null, guards: [] }
    }
    if (disabled.includes("tax") || !actor.permissionKeys.has("tax:read")) {
      throw new HTTPException(403, { message: "tax_reference_forbidden" })
    }
    const self =
      setting.rounding === null
        ? await new TaxRegistrations(withRevisionAccess(c, actor)).self()
        : null
    const rounding = setting.rounding ?? self?.invoice_rounding ?? null
    if (rounding === null) {
      return new ConflictError("journal_tax_rounding_unset")
    }
    const calculator = new TaxCalculator()
    const calculate = (side: "debit" | "credit") => {
      const indices = entry.lines.flatMap((line, index) =>
        line.side === side && line.tax !== null ? [index] : [],
      )
      if (indices.length === 0) {
        return null
      }
      const result = calculator.invoice({
        currency: "JPY",
        price_basis: setting.price_basis,
        rounding,
        lines: indices.map((index) => {
          const line = entry.lines[index]!
          return { amount_minor: line.amount_minor, ...line.tax }
        }),
      })
      if (result instanceof ApplicationError) {
        return new ConflictError("journal_tax_invalid", undefined, { cause: result })
      }
      const at = (position: number) => indices[position] ?? -1
      return {
        consideration_minor: result.consideration_minor,
        tax_minor: result.tax_minor,
        total_minor: result.total_minor,
        groups: result.groups.map((group) => ({ ...group, lines: group.lines.map(at) })),
        lines: result.lines.map((line) => ({ ...line, index: at(line.index) })),
        rule_versions: [...result.rule_versions],
      }
    }
    const debit = calculate("debit")
    const credit = calculate("credit")
    if (debit instanceof ApplicationError) {
      return debit
    }
    if (credit instanceof ApplicationError) {
      return credit
    }
    return {
      result: {
        price_basis: setting.price_basis,
        rounding,
        rounding_source: self ? "profile" : "entry",
        profile: self?.profile ?? null,
        debit,
        credit,
      },
      guards: self ? [new RequireTaxProfileVersion(c).execute(self.profile)] : [],
    }
  }
}
