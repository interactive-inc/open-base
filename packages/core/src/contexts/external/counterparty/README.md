# 取引先

自社から見た取引の相手という立場と、顧客、仕入先、協力会社の役割の期間を所有する。相手そのものは社外の組織（`external/organization`）か社外の人物（`external/person`）で、取引先は主体（`subject`）としてどちらかを指す。他の業務contextから独立し、Systemの認可と監査、Companyの在籍確認を使う。

## 版と記録

- `counterparty_catalog_revisions` に取引先の版を追記する。名称、別名、任意の区分（`party_type`）、主体、役割の期間、状態を持つ。
- 主体は組織か人物の識別子と種類で、最初の版から変えない。区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。一つの組織か人物を二つの取引先から指さない。
- 主体の組織か人物が記録されていることは、合成側が組織と人物の公開操作（`interface/queries/read-known-*`、`require-known-*`）で読み、同じ条件の文を保存と同じバッチに並べる。主体の種類の機能が無効か、その参照の権限が無ければ書き込ませない。
- `0046_external_affiliations_contacts.sql` が既存の取引先ごとに組織（区分が個人なら人物）を写し、主体を持つ版を一つ足した。それより前の版は主体を持たないので、命令の形として読まない。

## 公開操作

取引先が記録されていることは `interface/queries/read-known-counterparty` で読み、同じ条件の文を `require-known-counterparty` で返す。問い合わせの相手に取引先を指すときに合成側が使う。

契約、購買、請求、消費税、営業目標、拡張は取引先を指したまま変えない。`interface/queries` の `require-active-party`、`require-active-customer`、`require-customer-version`、`current-customer-extensions` を使う。取引先の主体は `interface/queries/read-counterparty-subject` で読む。主体は最初の版から変わらないので、読んだ主体を保存まで確かめ直さない。請求書が送る相手の連絡先を主体のものに限るときに合成側が使う。

## データベースの保護

版の連番と更新の拒否は `0009_customer.sql` と `0025_context_table_names.sql`、新しい版が主体を持つこと、主体の固定、一つの主体を二つの取引先から指さないことは `0046_external_affiliations_contacts.sql` のtriggerでも確かめる。

## 削除

取引先は理由を省いて直せ、どの記録も指していなければ全ての版ごと消せる（`application/delete-customer`）。商談、見積、受注、契約、購買、請求と入金、経費、仕訳、消費税の区分、案件、ライセンス、拡張の記録、問い合わせからの参照は、合成側（`apps/web/src/api/http/external/counterparty-references.ts`）が各所有者の `interface/queries/require-counterparty-unreferenced-by-*` などの文を削除と同じバッチに並べて確かめる（`counterparty_referenced`）。人物と組織を消すときは、`interface/queries/require-subject-unreferenced-by-counterparties` が、取引先のどの版もそれを主体にしていないことを確かめる文を返す。

## 検証

主体の形と区分の対応は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、主体の機能と権限、記録の無い主体、主体の重なり、主体の固定は `apps/web/src/routes/external.counterparties.d1.test.ts`、既存の取引先の移行は `apps/web/src/api/http/external/external-affiliations-contacts-migration.d1.test.ts` でローカルD1に対して確かめる。
