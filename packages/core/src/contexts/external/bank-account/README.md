# 取引先の口座

取引先に払うときの振込先を所有する。取引先は識別子だけで指し、名前の写しは持たない。金融機関へは何も送らない。

## 版と記録

- `bank_account_revisions` に口座の版を追記する。登録、訂正、閉じること、使用中に戻すことを、どれも次の版で表すので、前の番号と名義が理由とともに残る。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。
- 名義の読み（`holder_name_kana`）を省いた版には、`BankAccountChangeValue.carriedFrom` が前の版の読みを引き継ぐ。名義を変えた版には引き継がない。読みを持たない前の版は `null` として読む。
- 番号は `BankAccountChangeValue.plainCode` が書き方をそろえてから、形を確かめる。入口のスキーマも同じ関数を使う。
- 取引先は最初の版から変えない。記録されていることは、最初の版だけ、入口が `external/counterparty` の `read-known-counterparty` で読んで真偽を渡す。
- 同じ取引先の使用中の口座の重なりは、`BankAccountRepository.hasSame` で保存の前に読んで断るだけにする。同時に二つ登録されても、片方を閉じれば済む。

## 閲覧と監査

保存、閲覧、削除を、対象 `bank_account` の監査に識別子と版だけで残す。番号、名義、銀行の名前、検索語を、監査にも、断る文にも入れない。書き込みの入口も参照の権限を求める。

## データベースの保護

版の連番と更新の拒否は、名前が `_bank_accounts.sql` で終わるmigrationのtriggerでも確かめる。索引 `bank_account_counterparty` は取引先から口座を引く。索引の式と条件の式は同じ形で書く。名義とその読みと銀行の名前の検索は全ての版を読むが、4万件の版でも0.1秒あまりで終わるので、索引を持たない。

## 削除

読んだ最新の版を前提に、全ての版ごと消す（`application/delete-bank-account`）。使わなくなっただけの口座は閉じて残す。支払依頼のどれかの版が指す口座は、`bank_account_referenced` で断る。指しているかは、入口が `accounting/payment-request` の `interface/queries/is-bank-account-referenced-by-payment-requests` で読み、真偽をユースケースに渡す。

## 他のcontextへの公開

- `interface/queries/is-counterparty-referenced-by-bank-accounts` は、取引先に口座があるかを答える。取引先を消す入口が使う。
- `interface/queries/is-bank-account-payable` は、指した版が、その取引先の使用中の最新の口座かを答える。支払依頼の入口が使う。
- `interface/queries/read-bank-account-versions` は、指した版の番号と、名義とその読みを返す。口座を指す記録に番号を写させないために置く。人に見せるときは、呼ぶ側が口座を読む権限を確かめ、ここで閲覧を監査に残す。

## 検証

番号の形は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、同じ口座の見分け方、公開する照会、索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、取引先からの漏れ、監査、再送、同時の訂正、削除は `apps/web/src/routes/external.bank-accounts.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/external/bank-account-migration.d1.test.ts` で確かめる。
