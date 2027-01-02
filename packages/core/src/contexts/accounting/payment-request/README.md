# 支払依頼

届いた請求書を払ってよいかの承認と、その取り消しを所有する。払った事実は、購買の支払の記録（`commerce/purchase`）か仕訳（`accounting/journal`）が持ち、どちらにも何も渡さない。

## 版と記録

- `payment_request_revisions` に版を追記する。下書き、承認、取り消し、取り下げのどれも次の版で表し、購買と証憑は版の中に持つ。
- 依頼した人（`requested_by`）は、最初の版を記録した人から変わらない。下書きを直せるのはその人だけで、ほかの人が直せると、額や口座を決めた人が自分で承認できてしまう。
- 口座は識別子と版だけで指し、番号と名義を写さない。番号を読めない人が、依頼の一覧から読めてしまうため。口座の版は変わらないので、承認した振込先は後からでも一つに決まる。
- 相手の名前と版が最新かは、下書きの版だけで確かめる。口座と購買は、承認を記録する版でも確かめ直す。どれも入口が `external/counterparty`、`external/bank-account`、`commerce/purchase` の公開操作で読み、真偽を渡す。
- 新しい証憑は、`PaymentRequestEvidenceAdapter` がSystemの添付として確かめ、版と同じバッチで結ぶ。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。

分割して払う場合も、一つの購買を指す有効な依頼は一つに限る。`installments` は依頼の版と承認の本文に含める。初回の期日は `due_on`、全ての回を対象とする検索は `due_scope=any` と最後の期日の索引を使う。

## 支払実績との照合

一覧に `reconcile=purchases` を付ける場合は、入口で購買を読む権限と機能を確かめる。承認済みの最新の依頼が指す購買の版を `commerce/purchase` の `ReadPurchasePayments` で一括して読み、`PaymentReconciliationService` が発注ごとの残額、各期日までの予定と実績、現在の残額を返す。実績を読んだ後に対象の依頼が最新版のままかを確かめ、変わっていれば `payment_request_revision_conflict` で断る。依頼に実績を複製しない。分割ではない支払額の不足、発注の取消、金額や通貨の相違などは `review` で示す。

## 承認

`PaymentRequestEntity.approvalPayload` が申請の本文を作り、ユースケースがSystemの `ApprovedSubmission` で、申請した人以外の承認を保存の前に確かめる。手続きは `PAYMENT_REQUEST_APPROVAL_PROCEDURE` で、入口が値として渡す。

本文には、指した版の口座の銀行、番号、名義と、あれば名義の読みを載せる。読みの無い版では項目ごと省き、読みを載せる前に出した申請の本文と一致させる。中身は `external/bank-account` の `interface/queries/read-bank-account-versions` で、本文を作るときと照らすときに読む。一覧は、口座を読む権限の無い人には、口座を指した依頼の本文を返さない。

## 閲覧と監査

保存と閲覧を、対象 `payment_request` の監査に識別子と版だけで残す。一覧が本文のために口座を読んだときは、対象 `bank_account` の閲覧も残す。額、名前、検索語、口座の番号を、監査にも、断る文にも入れない。全てを読む権限の無い人には、入口が `requested_by` にその人自身を渡して自分の依頼だけを返し、ユースケースはほかの人の記録を無いものとして断る。

証憑は `interface/queries/read-payment-request-evidence` で開く。依頼した人でも、全ての依頼を読める人でもなければ、Systemの `authorize-submission-decider` で、その版の承認か取り消しの申請を判断する人かを確かめる。本体は `read-linked-attachment` が、監査を残してから返す。

## データベースの保護

版の連番と、更新と削除の拒否は、名前が `_payment_requests.sql` で終わるmigrationのtriggerでも確かめる。

同じ購買を指す依頼が一つであることは、`PaymentRequestRepository.isPurchaseTaken` で保存の前に断り、同じ条件を版と同じバッチでも確かめる。購買の並びは版の中にあり、一意索引では守れないため。下書きと承認を保存する時点で `ArePurchasesPayable.guard` も同じバッチに加え、支払済みか取り消した購買を指す依頼の保存を防ぐ。購買の相手は変わらないので、同じ取引先の依頼だけを索引で引いて比べる。

索引 `payment_request_due` は期日の範囲と並び、`payment_request_counterparty` は取引先、`payment_request_bank_account` は口座から依頼を引く。購買、依頼した人、状態、請求書の日付、額の絞り込みと名前の検索は全ての版を読むが、4万件の版で約0.06秒なので、索引を持たない。

## 他のcontextへの公開

- `interface/queries/is-counterparty-referenced-by-payment-requests` は、取引先を相手にした依頼があるかを答える。取引先を消す入口が使う。
- `interface/queries/is-bank-account-referenced-by-payment-requests` は、口座を指した依頼があるかを答える。口座を消す入口が使う。

## 検証

版の形と状態の移り変わりは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、絞り込み、本文に載せる口座、同じ購買の重なり、索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、番号の漏れ、本人の承認、取り消し、同時の二つの依頼、購買と口座の変化、会社の日付の境目、監査、再送、取引先と口座の削除は `apps/web/src/routes/accounting.payment-requests.d1.test.ts`、証憑を開ける人は隣の証憑のrouteの試験、行のあるDBへの移行は `apps/web/src/api/http/accounting/payment-requests-migration.d1.test.ts` で確かめる。

購買も読める人が最新の下書きを読むと、一覧は発注の期日ごとの支払予定と不足を `schedule_review` に返す。発注ごとの期日に予定額を重ねて使わず、早い順に累計で判定する。口座を読める人には下書きと承認済みの依頼に `bank_account_review` も返す。口座版と番号は承認本文に固定し、現況は本文に混ぜない。使用中の最新版かを保存時のバッチでも調べ、取消と取り下げにはこの条件を課さない。
