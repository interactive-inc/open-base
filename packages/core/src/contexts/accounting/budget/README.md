# 予算と実績

年度と月ごとの予算の版、承認を受けた確定と補正を所有する。実績の正本は仕訳と帳簿にあり、予算の側で実績を入力しない。

## 版と記録

- `budget_revisions` に予算の版を追記する。下書き（drafted）、確定（confirmed）、取消（cancelled）を `change` で区別し、状態（`status`）、最後の下書きを記録した人（`drafted_by`）、明細の合計（`total_yen`）、最後に確定した版（`confirmation`）をドメインが導いて版に持つ。
- 年度は1か月から12か月、組織の単位は会社全体かCompanyの組織の単位で、どちらも最初の版から変えない。同じ組織の単位で年度が重なる、取り消していない予算は一つだけ。明細は科目と月ごとに一行で、月は年度に入る。
- 確定は直前の下書きの版の内容を変えず、承認を受けた申請番号と、組織の単位の予算ではその日の組織の単位の版を `confirmation` に固定する。補正の下書きは `confirmation` を引き継ぐので、確定するまで前の確定の版が有効なまま残る。
- 取消は一度も確定していない下書きだけ。取り消した予算には版を足さない。
- 一度も確定していない予算は全ての版ごと消せる（`application/delete-budget`）。確定の版が一つでもある予算は、`budget_no_delete` のtriggerも削除を拒否する。下書きと取消の理由は省け、確定と補正の下書きの理由は `BudgetEntity` と `budget_reason_kept` のtriggerが求める。
- 明細の月と重複と合計、年度と組織の単位の固定、年度の重なり、下書きからの確定と取消、`confirmation` の引き継ぎは、ドメインとtriggerの両方で確かめる。更新もtriggerが拒否する。明細はtriggerの中で `json_each` で展開する。

## 承認

ドメインが申請の本文（`domain/entities/budget.entity.ts` の `approvalPayload`）を作り、`application/record-budget` がSystemの `workflow/domain/values/approved-submission.value` で承認を読む。ドメインは、下書きの版を記録した人以外が承認したことを確かめる。手続きは `BUDGET_APPROVAL_PROCEDURE` で、`apps/web/src/routes/accounting.budgets.ts` が値として渡す。

## 予実

- `domain/services/compare-budget-actuals.service` がデータベースを使わずに計算する。実績は締めた月の、科目が残高を持つ側の増減で、差は実績から予算を引いた額。締めていない月は null にし、合計に数えない。明細の無い月の予算は0。金額はBigIntで計算し、安全な整数に収まらなければ返さない。
- 結果に予算の版と申請番号、仕訳を読んだ日付の範囲、締めた月、最後に計上した番号、読んだ時刻を残す。保存はしない。
- 組織別の予算は計上した仕訳の `organization_id` と一致する実績だけを比べる。全社の実績で代用しない。

## 他のcontextとの連携

予算の記録と予実の照会は、仕訳と帳簿の公開された照会を直接使う。

- 明細の科目は `accounting/journal` の `interface/queries/read-journal-accounts` で最新の版を読み、使えなければ `budget_account_unavailable` で断ってから保存する。
- 実績は `accounting/journal` の `interface/queries/read-posted-account-totals` で、科目と月の合計、締めた月、最後の計上の番号を一度に読む。
- 組織の単位はCompanyの版をrouteが読み、今日の版を `organizationUnit` として渡す。

## 検証

版の遷移と承認、予実の計算は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、承認、重なり、科目の照合、組織の単位の固定、triggerと、仕訳の公開操作からの予実は `apps/web/src/routes/accounting.budgets.d1.test.ts` でローカルD1に対して確かめる。
