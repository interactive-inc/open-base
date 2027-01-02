# 仕訳と帳簿

勘定科目、仕訳、月と年度の締めの版を所有する。管理用の貸借対照表と損益計算書、損益振替の案を作る。提出用の書類や申告書は作らない。

## 版と導く表

`journal_account_revisions`、`journal_entry_revisions`、`journal_period_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 計上の版を足すと、triggerが `journal_postings`（計上の番号、合計、取消と訂正の結び付き）と `journal_lines`（明細）を導く。どちらも直接は書かず、版の内容と一致しなければ拒否する。
- 貸借の一致、締めた期間への計上、科目の有効期間、元の記録の重複、訂正の結び付き、年度と月の締めの関係は、ドメインとtriggerの両方で確かめる。triggerの拒否は `journal-entry.repository.ts` が、理由を `code` に持つ `ConflictError` に直して返す。
- 多くの行は一つのJSONの値で渡し、`json_each` で展開する。行の数によらず束縛の数は増えない。

試算表の計算書は `JournalBookAdapter` が同じ時点の明細を読み、`FinancialStatementsService` が集計と損益振替の案を作る。振替の確定は通常の仕訳と同じ承認を通す。期末までの計上番号が変わると保存時にも断る。組織別の予算の実績と損益からは振替と逆仕訳の増減を除く。

## 承認と再認証

計上、締め、解除は、`JournalEntryEntity` と `JournalPeriodEntity` が申請の本文（`approvalPayload`）を作り、`application` がSystemの `workflow/domain/values/approved-submission.value` で承認を読む。ドメインは、本文を作った人以外が承認したことを確かめる。締めの確定と取消の仕訳の計上に求める再認証は `apps/web/src/routes` が持つ。

## 他のcontextとの連携

- 消費税は `infrastructure/adapters/journal-tax.adapter` が `accounting/tax` の公開操作で借方と貸方ごとに計算し、`domain/services/reconcile-entry-tax.service.ts` が明細と照合する。
- 行の案件と部門は、入口が `work/project` と `company/organization` の公開操作で確かめて真偽を渡す（`apps/web/src/api/http/accounting/read-cost-allocations.ts`）。部門ごとの貸借は `EntryChangeValue` が確かめ、計上した行の部門は、行に無ければ仕訳の部門をtriggerが `journal_lines` に書く。
- 取引先は `external/counterparty` の `is-customer-version-current` で名称と版が最新かを確かめ、古ければ `journal_counterparty_outdated` で断る。
- 証憑はSystemの添付として確かめ、版の追記と同じバッチで結び付ける。`infrastructure/adapters/journal-evidence.adapter` がSystemの公開操作 `SystemAttachmentEvidence` を直接呼ぶ。開く時は `interface/queries/read-journal-entry-evidence` が、版が指す証憑かを確かめ、Systemの `read-linked-attachment` が監査を残してから返す。

## 他のcontextから使う

請求、経費、購買、固定資産のrepositoryは `interface/operations/journal-drafts` を呼び、自分の版と同じバッチで下書きを保存する。

- `prepareReversal` は元の識別子で未取消の計上済み仕訳を探し、実際に計上した明細で逆仕訳の下書きを同じバッチに加える。
- `prepare` は元の記録を付けた下書きを検証し、呼び出し側のバッチに並べる文を返す。元の記録の版の追記と同じバッチで実行すれば、どちらか一方だけが残らない。
- 予算は `interface/queries/read-journal-accounts` で明細の科目の最新の版を、`interface/queries/read-posted-account-totals` で計上した明細の科目と月の合計、締めた月、最後の計上の番号を読む。読んだ科目は監査に残る。
- 固定資産は `interface/queries/read-journal-date-closure` で日付を含む月か年度を締めてあるかと、保存の時までに締められたら同じバッチを取り消す文を受け取る。仕訳の下書きは締めた期間でも作れるため、締めた期間の償却と除却は固定資産の側で拒む。
- 採算は `interface/queries/read-project-posted-totals` で、案件を指す計上した行の収益と費用の合計を読む。
- 案件を消す入口は `interface/queries/is-project-referenced-by-journals` で、仕訳のどれかの版が案件を指すかを確かめる。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序は `application` の型付きの偽物で、保存、権限、承認、triggerは `apps/web/src/routes/accounting.journals.d1.test.ts` でローカルD1に対して確かめる。
