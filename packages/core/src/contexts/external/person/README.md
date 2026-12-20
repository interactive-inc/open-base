# 社外の人物

社外の人物と、人物へのメモを所有する。社内の人（`company/workforce`）とは別に持ち、同名やメールアドレスの一致で統合せず、自動で結び付けない。

## 版と記録

- `person_revisions` に人物の版を追記する。氏名、任意の読み（`kana`）、状態（`active`、`inactive`）を持つ。連絡先と所属は持たない。
- `person_note_revisions` に人物へのメモの版を追記する。人物は最初の版から変えず、取り下げ（`retracted`）たメモには版を足さない。最初の版では人物が記録されていることを確かめる。

## 閲覧と監査

人物とメモは個人情報として扱う。一覧は返す前に閲覧した識別子と版を監査に残し、氏名、読み、検索語は残さない。メモは `person:note:read` を持つ人だけが読め、本文は監査に入れない。保存の監査も識別子と版だけを持つ。

## データベースの保護

版の連番、更新と削除の拒否、メモの人物の固定と取り下げ、記録の無い人物へのメモは、`0045_external_organizations_people.sql` のtriggerとCHECKでも確かめる。

## 他の所有者から指すこと

所属は `external/affiliation`、連絡先と宣伝のメールの同意は `external/contact`、個人の取引先の主体は `external/counterparty` が持ち、人物が記録されていることは `interface/queries` の公開操作で渡す。人物のある版が記録されていることは `interface/queries/read-person-revision` が渡し、個人情報の請求（`compliance/privacy`）が人物の操作で訂正した版を参照として残すときに使う。人物どうしの関係は採用していない提案で、持たない。

## 検証

版の遷移は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、版の競合、冪等な再送、同名の別の人物、メモの監査は `apps/web/src/routes/external.people.d1.test.ts` でローカルD1に対して確かめる。
