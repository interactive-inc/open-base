# 取引前の確認

取引を始める前に相手を確かめた結果を所有する。外部の名簿への照会と、取引してよいかの判断は持たない。

## 版と記録

- `screening_revisions` に版を追記する。依頼（requested）、結果（completed）、取り消し（cancelled）を、どれも次の版で表すので、直す前の結果が理由とともに残る。
- 相手（`subject`）は社外の組織か人物で、最初の版から変えない。記録されていることは、最初の版だけ、入口が `external/organization` の `read-known-organization` か `external/person` の `read-known-person` で読んで真偽を渡す。
- 結果の項目を持つのは結果の版だけ。形は `ScreeningChangeValue.isConsistent` が確かめ、入口のスキーマも同じ関数を使う。
- 確認した日は、記録する日より後にしない。会社の今日は、入口が値で渡す。
- 同じ相手の結果を待つ依頼は、`ScreeningRepository.hasPending` で保存の前に読んで断るだけにする。同時に二つ登録されても、片方を取り消せば済む。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。

## 閲覧と監査

保存、閲覧、削除を、対象 `screening` の監査に識別子と版だけで残す。相手、結果、方法、覚え書きを、監査にも、断る文にも入れない。依頼の権限だけで受けるのは、最初の依頼の版だけにする。ほかの書き込みの入口は、参照の権限も求める。

## データベースの保護

版の連番、更新の拒否、結果を付けた記録の削除の拒否は、名前が `_screenings.sql` で終わるmigrationのtriggerでも確かめる。索引 `screening_subject` は相手から確認を引く。状態だけで絞る一覧は全ての版を読むが、4万件の版で0.1秒に収まるので、索引を持たない。

## 削除

結果を一度も付けていない依頼だけを、読んだ最新の版を前提に、全ての版ごと消す（`application/delete-screening`）。ファイルが付いているかは、入口が `knowledge/file` の公開の照会で読んで真偽を渡し、付いていれば断る。

## 他のcontextへの公開

- `interface/queries/is-party-cleared` は、ある日に相手の確認が済んでいるかを真偽だけで答える。同じ日の結果が食い違えば、済んだことにしない。取引を進める前に確かめる利用側の入口が使う。一覧では `IsPartyCleared.condition` に相手の種類と識別子の式を渡すと、行ごとに問い合わせず同じ条件で判定できる。内側の表には `party_screening` という別名を使う。
- `interface/queries/is-party-referenced-by-screenings` は、組織か人物に確認があるかを答える。組織と人物を消す入口が使う。

## 検証

版の形と状態の移り変わりは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、確認が済んだ日の見分け方と索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、組織と人物と取引先からの漏れ、監査、再送、同時の訂正、削除は `apps/web/src/routes/external.screenings.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/external/screening-migration.d1.test.ts` で確かめる。
