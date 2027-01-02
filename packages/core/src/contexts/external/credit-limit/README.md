# 与信の限度額

取引先に掛けで売ってよい額を、会社が決めた記録として所有する。信用調査と、売掛や受注の残りの計算は持たない。

## 版と記録

- `credit_limit_revisions` に版を追記する。一つの記録が一回の決定で、申請（requested）、承認された決定（approved）、取り下げ（withdrawn）のどれかを `status` に持つ。最初の版は申請で、決まった記録には版を足さない。
- 申請した人（`requested_by`）は最初の版を記録した人から変わらない。申請を直せるのはその人だけで、ほかの人が直せると、額を決めた人が自分で承認できてしまう。
- 取引先は、承認する人が読む名前を固定するため、識別子、版、名前で指す。最新かは、申請の版だけ、入口が `external/counterparty` の `is-customer-version-current` で読んで真偽を渡す。
- 同じ取引先と通貨の決まっていない申請は、`CreditLimitRepository.hasPending` で保存の前に読んで断るだけにする。同時に二つ登録されても、片方を取り下げれば済む。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。

## 承認

`CreditLimitEntity.approvalPayload` が申請の本文を作り、ユースケースがSystemの `ApprovedSubmission` で、申請した人以外の承認を保存の前に確かめる。手続きは `CREDIT_LIMIT_APPROVAL_PROCEDURE` で、入口が値として渡す。

承認の番号の無い決定は、入口が `waivesApproval` に真を渡したときだけ、最初の版で受ける。このリポジトリの入口は、いつも偽を渡す。

## 閲覧と監査

保存と閲覧を、対象 `credit_limit` の監査に識別子と版だけで残す。額、名前、検索語を、監査にも、断る文にも入れない。全てを読む権限の無い人には、入口が `requested_by` にその人自身を渡して自分の申請だけを返し、ユースケースはほかの人の記録を無いものとして断る。

## データベースの保護

版の連番と、更新と削除の拒否は、名前が `_credit_limits.sql` で終わるmigrationのtriggerでも確かめる。索引 `credit_limit_counterparty` は取引先から決定と申請を引く。自分の申請だけの一覧と取引先の名前の検索は全ての版を読むが、4万件の版で0.1秒に収まるので、索引を持たない。

## 他のcontextへの公開

- `interface/queries/read-effective-credit-limits` は、取引先と日から、その日に効いている額を通貨ごとに返す。
- `interface/queries/is-counterparty-referenced-by-credit-limits` は、取引先に限度額か申請があるかを答える。取引先を消す入口が使う。

## 検証

版の形と状態の移り変わりは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、その日の額の選び方と索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、取引先からの漏れ、本人の承認、監査、再送、同時の訂正は `apps/web/src/routes/external.credit-limits.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/external/credit-limit-migration.d1.test.ts` で確かめる。

毎時の定期処理は現決定の見直しが翌日までに来るものを調べる。選ぶ順は有効日、記録日時、識別子の降順。新しい決定が発効していれば前の見直し日を使わない。通知の宛先は現に参照と決定の権限を持つ在籍者で、公開の鍵は決定の識別子ごとに一つ。
