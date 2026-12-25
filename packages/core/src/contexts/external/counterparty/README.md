# 取引先

自社から見た取引の相手という立場と、顧客、仕入先、協力会社の役割の期間を所有する。相手そのものは社外の組織（`external/organization`）か社外の人物（`external/person`）で、取引先は主体（`subject`）としてどちらかを指す。他の業務contextから独立し、Systemの認可と監査、Companyの在籍確認を使う。

## 版と記録

- `counterparty_catalog_revisions` に取引先の版を追記する。名称、別名、任意の区分（`party_type`）、主体、役割の期間、状態、任意の担当の従業員（`owner_employee_id`）、会社が付ける任意の番号（`code`）を持つ。
- 会社の番号は、別の取引先の最新の版と重ならない。`CustomerRepository.isCodeTaken` で保存の前に読み、`counterparty_code_taken` で断る。帳票から引いた相手を取り違えると実害になるので、triggerでも同時の二つの片方を断る。省いた版は担当と同じく前の版から引き継ぎ、`null` で外す。利用を止めた取引先も持ち続ける。
- 担当の在籍は、入口のrouteがCompanyの従業員の公開操作で読み、真偽をユースケースに渡す。決めるときと替えるときだけ確かめ、違えば `counterparty_owner_unavailable` で断る。担当を省いた版は `CustomerChangeValue.carriedFrom` が前の版の担当を引き継ぎ、`null` で外す。
- 一覧は `owner_employee_id` を渡すと、最新の版の担当がその従業員の取引先だけを、索引 `counterparty_owner` で引いて返す。`code` を渡すと、番号の全体が一致する取引先を、索引 `counterparty_code` で引く。
- 主体は組織か人物の識別子と種類で、最初の版から変えない。区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。一つの組織か人物を二つの取引先から指さない。
- 主体の組織か人物が記録されていることは、最初の版で組織と人物の公開の照会（`interface/queries/read-known-*`）を呼んで確かめ、無ければ `counterparty_subject_not_found` で断る。主体の種類の機能が無効か、その参照の権限が無ければ、入口のrouteが先に `counterparty_subject_forbidden` で断る。
- `0046_external_affiliations_contacts.sql` が既存の取引先ごとに組織（区分が個人なら人物）を写し、主体を持つ版を一つ足した。それより前の版は主体を持たないので、命令の形として読まない。

## 公開操作

取引先が記録されていることは `interface/queries/read-known-counterparty` で読む。問い合わせの相手に取引先を指すときに `support/inquiry` が、口座を取引先に付けるときに `external/bank-account` の入口が使う。

契約、購買、請求、消費税、営業目標、拡張、与信の限度額、請求の予定、売上の計上、支払依頼は取引先を指したまま変えない。`interface/queries` の `is-party-active`、`is-customer-version-current`、`current-customer-extensions` を使う。`is-customer-version-current` は、指した版の後に担当、会社の番号、理由だけを替えた版が足されても最新とみなす。取引先の主体は `interface/queries/read-counterparty-subject` で読む。主体は最初の版から変わらないので、読んだ主体を保存まで確かめ直さない。請求書が送る相手の連絡先を主体のものに限るときに使う。逆に、組織か人物を主体とする取引先は `interface/queries/read-counterparty-of-subject` で読む。利用を止めた取引先も返す。リードの取引開始が、もう取引先になっている相手を二つ目の取引先にしないために使う。

`interface/queries/counterparty-organization-ids-sql` は、取引先が主体として指す組織の識別子を選ぶ副問い合わせを返す。役割と状態は問わない。取引先でない組織に絞るときに、組織の一覧の入口が使う。主体の識別子は索引 `counterparty_subject` で引く。

## データベースの保護

版の連番と更新の拒否は `0009_customer.sql` と `0025_context_table_names.sql`、新しい版が主体を持つこと、主体の固定、一つの主体を二つの取引先から指さないことは `0046_external_affiliations_contacts.sql`、会社の番号の重なりは名前が `_counterparty_code.sql` で終わるmigrationのtriggerでも確かめる。

## 削除

取引先は理由を省いて直せ、どの記録も指していなければ全ての版ごと消せる（`application/delete-customer`）。商談、見積、受注、契約、購買、請求と入金、経費、仕訳、消費税の区分、案件、ライセンス、拡張の記録、問い合わせ、口座、与信の限度額、請求の予定、売上の計上、支払依頼からの参照は、入口のroute（`apps/web/src/routes/external.counterparties.$counterparty.ts`）が各所有者の `interface/queries/is-counterparty-referenced-by-*` などで読み、真偽をユースケースに渡す（`counterparty_referenced`）。人物と組織を消すときは、`interface/queries/is-subject-referenced-by-counterparties` が、取引先のどれかの版がそれを主体にしているかを答える。

## 検証

主体の形と区分の対応は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、主体の機能と権限、記録の無い主体、主体の重なり、主体の固定は `apps/web/src/routes/external.counterparties.d1.test.ts`、担当の在籍、引き継ぎ、絞り込みも同じ試験で、索引を使うことと、担当と会社の番号の無い前の版が残ることは `infrastructure/repositories/customer.repository.d1.test.ts` で、既存の取引先の移行は `apps/web/src/api/http/external/external-affiliations-contacts-migration.d1.test.ts` でローカルD1に対して確かめる。
