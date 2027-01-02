import type { Json, Member, SimulatedCompany } from "@tests/simulation/simulated-company"
import type { Desk } from "@tests/simulation/company-desk"

const entries = "accounting/journals/entries"
const periods = "accounting/journals/periods"

/** 科目の番号、名前、区分。 */
const CHART = [
  ["100", "預金", "asset"],
  ["130", "売掛金", "asset"],
  ["150", "商品", "asset"],
  ["160", "工具器具備品", "asset"],
  ["169", "減価償却累計額", "liability"],
  ["200", "買掛金", "liability"],
  ["210", "未払金", "liability"],
  ["220", "前受金", "liability"],
  ["240", "仮受消費税", "liability"],
  ["250", "預り金", "liability"],
  ["300", "資本金", "equity"],
  ["310", "繰越利益剰余金", "equity"],
  ["400", "売上高", "revenue"],
  ["500", "売上原価", "expense"],
  ["600", "経費", "expense"],
  ["610", "給料手当", "expense"],
  ["650", "減価償却費", "expense"],
  ["710", "固定資産売却益", "revenue"],
  ["750", "固定資産売却損", "expense"],
] as const

/** 下書きを作る業務が使う科目の設定。 */
export const journalAccounts = {
  INVOICE_JOURNAL_ACCOUNTS: "receivable=130,revenue=400,tax=240,cash=100",
  PURCHASE_JOURNAL_ACCOUNTS: "expense=600,inventory=150,payable=200,cash=100",
  EXPENSE_JOURNAL_ACCOUNTS: "expense=600,payable=210,cash=100",
  FIXED_ASSET_JOURNAL_ACCOUNTS:
    "depreciation=650,accumulated=169,asset=160,proceeds=100,gain=710,loss=750",
}

/** 帳簿と口座の仕事。下書きを計上し、月と年度を締め、残高を読む。 */
export function openBooks(company: SimulatedCompany, desk: Desk) {
  const { ask, today } = company
  const { uuid } = desk

  const chart = async (member: Member) => {
    for (const [code, name, category] of CHART) {
      await ask(member, "accounting/journals/accounts", {
        id: uuid(),
        expected_revision: 0,
        code,
        name,
        category,
        valid_from: "2020-01-01",
        valid_until: null,
        sub_accounts: [],
        status: "active",
        change: { type: "registered" },
        reason: "科目を決める",
      })
    }
  }

  /** 自社の消費税の登録。請求書の登録番号と端数処理はここから写る。 */
  const taxProfile = (member: Member) =>
    ask(member, "accounting/taxes/profiles", {
      id: uuid(),
      expected_revision: 0,
      name: "自社",
      subject: { type: "self" },
      taxable: "taxable",
      registrations: [{ number: "T1234567890123", effective_on: "2023-10-01", expires_on: null }],
      confirmation: null,
      invoice_rounding: "floor",
      status: "active",
      change: { type: "registered" },
      reason: "登録を写す",
    })

  const line = (side: "debit" | "credit", code: string, amount: number) => ({
    side,
    account_code: code,
    sub_account_code: null,
    amount_minor: amount,
    role: "amount",
    tax: null,
    memo: null,
  })

  /** 手で起こす仕訳の下書き。元の記録から自動で起こせない動きにだけ使う。 */
  const draft = async (
    member: Member,
    description: string,
    lines: readonly (readonly ["debit" | "credit", string, number])[],
    extra: Json = {},
  ) => {
    const id = uuid()
    await ask(member, entries, {
      id,
      expected_revision: 0,
      entry_date: today(),
      description,
      counterparty: null,
      lines: lines.map(([side, code, amount]) => line(side, code, amount)),
      tax: null,
      source: null,
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: description,
      ...extra,
    })

    return id
  }

  const drafts = async (member: Member): Promise<Json[]> =>
    (await ask(member, entries + "?status=draft&limit=100")).data

  const bodyOf = (entry: Json) => ({
    id: entry.id,
    ...(entry.fiscal_transfer ? { fiscal_transfer: entry.fiscal_transfer } : {}),
    ...(entry.organization_id ? { organization_id: entry.organization_id } : {}),
    entry_date: entry.entry_date,
    description: entry.description,
    counterparty: entry.counterparty,
    lines: entry.lines,
    tax: entry.tax,
    source: entry.source,
    corrects: entry.corrects,
    evidence: entry.evidence,
  })

  /** 下書きを一つ、承認を受けて計上する。ほかの人の記録から起きた下書きは、内容を確かめて自分の版にしてから申請する。 */
  const post = async (member: Member, approver: Member, entry: Json) => {
    const own = entry.actor_account_id === member.accountId
    let revision: number = entry.revision
    if (!own) {
      await ask(member, entries, {
        ...bodyOf(entry),
        expected_revision: revision,
        status: "draft",
        change: { type: "revised" },
        reason: "経理が内容を確かめた",
      })
      revision += 1
    }
    const application = await desk.approval(
      member,
      approver,
      "journal_review",
      `${entries}?id=${entry.id}`,
    )
    await ask(
      member,
      entries,
      {
        ...bodyOf(entry),
        expected_revision: revision,
        status: "posted",
        change: { type: "posted", application_number: application },
        reason: "承認された",
      },
      { stepUp: true },
    )
  }

  /** 元の記録が取り消された下書きを捨てる。取り消した記録の下書きは残り、計上だけが断られる。 */
  const discard = async (member: Member, sourceId: string) => {
    const entry = (await drafts(member)).find((draft) => draft.source?.record_id === sourceId)
    if (entry === undefined) {
      throw new Error("捨てる下書きがありません " + sourceId)
    }
    await ask(member, entries, {
      ...bodyOf(entry),
      expected_revision: entry.revision,
      status: "discarded",
      change: { type: "discarded" },
      reason: "元の記録が取り消された",
    })
  }

  /** 溜まった下書きを日付の順に全て計上し、件数を返す。 */
  const postAll = async (member: Member, approver: Member) => {
    const waiting = await drafts(member)
    const ordered = waiting.toSorted((a, b) => a.entry_date.localeCompare(b.entry_date))
    for (const entry of ordered) {
      await post(member, approver, entry)
    }

    return waiting.length
  }

  /** 取り消した記録の逆仕訳の下書きを、日付を今日に直して計上する。元の日の月はもう締めてある。 */
  const postReversalToday = async (member: Member, approver: Member, sourceId: string) => {
    const find = async () =>
      (await drafts(member)).find((draft) => draft.source?.record_id?.startsWith(sourceId))
    const entry = await find()
    if (entry === undefined) {
      throw new Error("逆仕訳の下書きがありません " + sourceId)
    }
    await ask(member, entries, {
      ...bodyOf(entry),
      entry_date: today(),
      expected_revision: entry.revision,
      status: "draft",
      change: { type: "revised" },
      reason: "元の月は締めたので、今日の日付で取り消す",
    })
    await post(member, approver, (await find())!)
  }

  const changePeriod = async (
    member: Member,
    approver: Member,
    period: Json,
    action: "close" | "reopen",
    from?: Json,
  ) => {
    const before = action === "close" ? "open" : "closed"
    const after = action === "close" ? "closed" : "open"
    const request = {
      id: from?.id ?? uuid(),
      expected_revision: from?.revision ?? 0,
      period,
      status: before,
      pending: action,
      change: { type: action + "_requested" },
      reason: "経理が申し出た",
    }
    await ask(member, periods, request)
    const application = await desk.approval(
      member,
      approver,
      "journal_review",
      `${periods}?id=${request.id}`,
    )
    await ask(
      member,
      periods,
      {
        ...request,
        expected_revision: request.expected_revision + 1,
        status: after,
        pending: null,
        change: {
          type: after === "closed" ? "closed" : "reopened",
          application_number: application,
        },
        reason: "承認された",
      },
      { stepUp: true },
    )

    return { id: request.id, revision: request.expected_revision + 2 }
  }

  const closeMonth = (member: Member, approver: Member, month: string, from?: Json) =>
    changePeriod(member, approver, { type: "month", month }, "close", from)

  const reopenMonth = (member: Member, approver: Member, month: string, from: Json) =>
    changePeriod(member, approver, { type: "month", month }, "reopen", from)

  const closeYear = (member: Member, approver: Member, starts_on: string, ends_on: string) =>
    changePeriod(member, approver, { type: "year", starts_on, ends_on }, "close")

  const trial = (member: Member, from: string, to: string, extra = "") =>
    ask(member, `accounting/journals/trial-balances?from=${from}&to=${to}${extra}`)

  /** 科目の番号から残高を引く。動きの無い科目は0。 */
  const balances = async (member: Member, from: string, to: string) => {
    const result = await trial(member, from, to)
    const found = new Map<string, number>(
      (result.accounts as Json[]).map((account) => [account.code, account.closing_minor]),
    )

    return (code: string) => found.get(code) ?? 0
  }

  const cashAccount = async (member: Member) => {
    const id = uuid()
    await ask(member, "accounting/cash/accounts", {
      id,
      expected_revision: 0,
      name: "普通預金",
      kind: "ordinary",
      bank: { name: "Example 銀行", branch_name: null },
      number_last4: "0001",
      currency: "JPY",
      status: "active",
      reason: "口座を登録する",
    })

    return id
  }

  const cashMovement = (
    member: Member,
    accountId: string,
    amount: number,
    description: string,
    paymentRequestId: string | null = null,
  ) =>
    ask(member, "accounting/cash/movements", {
      id: uuid(),
      expected_revision: 0,
      account_id: accountId,
      moved_on: today(),
      amount_minor: amount,
      description,
      payment_request_id: paymentRequestId,
      status: "recorded",
      reason: "明細を写した",
    })

  const cashBalance = (member: Member, accountId: string, amount: number) =>
    ask(member, "accounting/cash/balances", {
      id: uuid(),
      expected_revision: 0,
      account_id: accountId,
      balance_on: today(),
      amount_minor: amount,
      verification: { evidence: "website", checked_on: today() },
      status: "recorded",
      reason: "銀行の画面で確かめた",
    })

  return {
    chart,
    taxProfile,
    draft,
    drafts,
    post,
    discard,
    postAll,
    postReversalToday,
    closeMonth,
    reopenMonth,
    closeYear,
    trial,
    balances,
    cashAccount,
    cashMovement,
    cashBalance,
  }
}

export type Books = ReturnType<typeof openBooks>
