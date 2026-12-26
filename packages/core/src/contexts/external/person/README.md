# 社外の人物

社外の人物と、人物へのメモを所有する。社内の人（`company/workforce`）とは別に持ち、同名やメールアドレスの一致で統合せず、自動で結び付けない。照合に使うのは、明示的に渡された外部リンクの完全一致だけにする。

## 版と記録

- `person_revisions` に人物の版を追記する。氏名、任意の読み（`kana`）、別名（`aliases`）、外部リンク（`links`）、状態（`active`、`inactive`）を持つ。連絡先と所属は持たない。別名と外部リンクを省いた版は前の版の値を引き継ぎ、それらを持たない以前の版は空として読む。
- `person_note_revisions` に人物へのメモの版を追記する。人物は最初の版から変えず、取り下げ（`retracted`）たメモには版を足さない。最初の版では人物が記録されていることを確かめる。
- `person_heads` に人物ごとの最新の版を一行で持つ。`0070_catalog_heads.sql` のtriggerが、版を足すと最新の版の次だけを受け付けて一つ進め、人物を消すと消す。最新の版は戻らない。一覧、版の読み込み、最新の版の確かめ、削除は、版の最大を求めずにこの表と結ぶ（`.docs/decisions/014-catalog-heads.md`）。

## 外部リンクと登録

外部リンクは別のシステムで同じ人物を指す種類と ID の組で、`lib/validation/external-link.value` が種類 `email` の ID だけを小文字にそろえる。

- `person_links` は最新の版の外部リンクの写しで、種類と ID が主キー。`0063_external_links.sql` のtriggerが、版を足すたびに入れ替え、別の人物が持つ外部リンクを持つ版を拒み、最新でない版の外部リンクを置くことと消すことを拒む。保存の前には `findByLinks` で読んで `person_link_taken` を返す。`0070_catalog_heads.sql` から、入れ替えは最新の版を進める同じtriggerが進めた後に行い、最新かどうかは `person_heads` と比べる。`0077_external_link_kinds.sql` が表を作り直し、点と下線で区切った100文字までの種類を許す。
- 一覧は `link_kind` と `link_id` を渡すと、最新の版がその外部リンクを持つ人物だけを返す。検索語は氏名、読み、別名に一致させる。
- `application/register-person` は外部リンクで人物を探し、無ければ作る。氏名、読み、別名では照合しない。メールアドレスは種類 `email` の外部リンクとして明示的に渡されたときだけ照合に使い、`external/contact` の連絡先とは突き合わせない。一人が見つかれば `PersonEntity.absorb` が足りない外部リンクと、渡した氏名を含む別名を足し、氏名、読み、状態は変えない。二人以上なら識別子を持つ `PersonAmbiguousError`（`person_ambiguous`）を返し、何も書かない。方針の経緯は `.docs/decisions/011-external-links.md`。
- `person_registration_receipts` に、依頼の要約と結果を冪等キーごとに残す。受付と再送の扱いと、登録に使った冪等キーで版を足すのを断ることは、組織と同じ。

## 社内の人のメールアドレス

社外の人物は社内の人とは別に持つので、社内の人のメールアドレスを社外の人物の外部リンクにしない。保存（`application/record-person`）と登録（`application/register-person`）は、新しく持たせる種類 `email` の外部リンクが社内の人のものなら `person_internal_email` で拒否し、何も書かない。

- 社内の人は、会社営業日に在籍する従業員（休職を含む）と、閉じていないアカウントの取り消していない本人確認の連絡先で決める。従業員はCompanyの `interface/queries/employee-holds-email-sql`、アカウントはSystemの `interface/queries/account-holds-email-sql` が条件を出し、入口の `apps/web/src/api/http/external/read-internal-emails.ts` が、依頼の外部リンクのうち社内の人のメールアドレスを読み、ユースケースに `internalEmails` で渡す。確かめられなければ `person_email_check_unavailable`（503）で断る。大小は区別しない。退職した従業員、閉じたアカウント、取り消した本人確認のメールアドレスは社外の人物に持たせられる。
- 新しく持たせるメールアドレスが `internalEmails` にあれば、保存の前に `person_internal_email` で断る。前の版が持つメールアドレスは確かめ直さない。
- 確かめるのは新しく持たせるメールアドレスだけで、前の版が持つものは確かめ直さない。後から社内の人のものになっても、人物の訂正、利用停止、外部リンクを外す版は足せる。登録が版を足さないとき（`unchanged`）も確かめない。

## 閲覧と監査

人物とメモは個人情報として扱う。一覧は返す前に閲覧した識別子と版を監査に残し、氏名、読み、別名、検索語、外部リンクは残さない。登録で版を足さずに返した人物と、別々に見つかった人物も閲覧として残す。メモは `person:note:read` を持つ人だけが読め、本文は監査に入れない。保存の監査も識別子と版だけを持つ。

## データベースの保護

版の連番、更新の拒否、メモの人物の固定と取り下げ、記録の無い人物へのメモは、`0045_external_organizations_people.sql` のtriggerとCHECKでも確かめる。人物の版の連番は `0070_catalog_heads.sql` から `person_heads` と比べる。

## 削除

人物とメモは危険度の低い記録として、理由を省いて直せ、全ての版ごと消せる（`application/delete-person`、`application/delete-person-note`、共通の処理は `lib/d1/revision-store`）。`0069_loosen_commerce_external_records.sql`が、メモが指す人物の削除をtriggerで拒否し、消した版の外部リンクの写し（`person_links`）と登録の受付（`person_registration_receipts`）を版と一緒に消すtriggerを足した。受付だけを消すことは、指す版が残る間は拒否する。所属、連絡先、取引先、取引前の確認、問い合わせ、個人データの請求、株主、活動、商談、見積、リード、キャンペーンの名簿からの参照と、ファイルが付いているかは、入口のroute（`apps/web/src/routes/external.people.$person.ts`）がそれぞれの所有者の `interface/queries/is-*-referenced-by-*` で読み、真偽をユースケースに渡す（`person_referenced`）。

## 他の所有者から指すこと

所属は `external/affiliation`、連絡先と宣伝のメールの同意は `external/contact`、個人の取引先の主体は `external/counterparty` が持ち、人物が記録されていることは `interface/queries` の公開操作で渡す。人物のある版が記録されていることは `interface/queries/has-person-revision` が渡し、個人情報の請求（`compliance/privacy`）が人物の操作で訂正した版を参照として残すときに使う。`interface/queries/read-person-statuses` は、渡した人物のうち記録のあるものの今の利用状態を返し、`marketing/campaign` の名簿の入口が、利用停止にした人物を外すときに使う。人物どうしの関係は採用していない提案で、持たない。

## 検証

版の遷移は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、版の競合、冪等な再送、同名の別の人物、メモの監査は `apps/web/src/routes/external.people.d1.test.ts` でローカルD1に対して確かめる。外部リンクの照合とメールの小文字、登録の作成、吸収、版を足さない受付、別々の人物、一意、監査に外部リンクを残さないこと、社内の人のメールアドレスの拒否は `apps/web/src/routes/external.people.registrations.d1.test.ts` で確かめる。最新の版の表の埋め方と、進め方、戻らないこと、削除で消えることは `apps/web/src/api/http/catalog-heads-migration.d1.test.ts` で確かめる。
