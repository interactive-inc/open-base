# 仕訳と帳簿

勘定科目、仕訳、月と年度の締めの版を所有する。記録と税額の照合までにとどめ、計算書類と申告書を作らない。

## 版と導く表

`journal_account_revisions`、`journal_entry_revisions`、`journal_period_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 計上の版を足すと、triggerが `journal_postings`（計上の番号、合計、取消と訂正の結び付き）と `journal_lines`（明細）を導く。どちらも直接は書かず、版の内容と一致しなければ拒否する。
- 貸借の一致、締めた期間への計上、科目の有効期間、元の記録の重複、訂正の結び付き、年度と月の締めの関係は、ドメインとtriggerの両方で確かめる。triggerの拒否は `journal-entry.repository.ts` が、理由を `code` に持つ `ConflictError` に直して返す。
- 多くの行は一つのJSONの値で渡し、`json_each` で展開する。行の数によらず束縛の数は増えない。

## 承認と再認証

計上、締め、解除は、ドメインが申請の本文（`lib/journal-approval-rules.ts`）を作り、Webが取得したSystemの申請と判断で、本文を作った人以外の承認を確かめる。承認を取得する処理と、締めの確定と取消の仕訳の計上に求める再認証は合成側（`apps/web`）が持つ。

## 他のcontextから使う

業務context同士は直接依存しないため、請求、経費、固定資産は合成側から `interface/operations/journal-drafts` を呼ぶ。請求は `apps/web/src/api/http/accounting/invoice-journal-writer.ts` から、交付と入金の記録の版と同じバッチに下書きを並べる。

- `prepare` は元の記録を付けた下書きを検証し、呼び出し側のバッチに並べる文を返す。元の記録の版の追記と同じバッチで実行すれば、どちらか一方だけが残らない。
- `save` は下書きだけを保存する。どちらも計上しない。
- 予算は `interface/queries/read-journal-accounts` で明細の科目の最新の版と、科目が変われば保存のバッチを取り消す文を、`interface/queries/read-posted-account-totals` で計上した明細の科目と月の合計、締めた月、最後の計上の番号を読む。合成側は `apps/web/src/api/http/accounting/budget-integration.ts`。
- 固定資産は `interface/queries/read-journal-date-closure` で日付を含む月か年度を締めてあるかを読み、締めていなければ、保存の時までに締められたら同じバッチを取り消す文を受け取る。仕訳の下書きは締めた期間でも作れるため、締めた期間の償却と除却は固定資産の側で拒む。合成側は `apps/web/src/api/http/accounting/fixed-asset-integration.ts`。
- 消費税は合成側が `accounting/tax` の公開操作で借方と貸方ごとに計算して渡し、`domain/services/reconcile-entry-tax.service.ts` が明細と照合する。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序と同じバッチに並べる文は `application` の型付きの偽物で、保存、権限、承認、triggerは `apps/web/src/routes/accounting.journals.d1.test.ts` でローカルD1に対して確かめる。
