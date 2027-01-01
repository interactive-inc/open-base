# 署名の記録

外の署名の製品か紙で行った署名の、準備、送付、締結、取り消しと、送った原本と返ってきた書類を所有する。署名、送信、結果の受け取り、証明書の検証は持たない。

## 版と記録

- `signature_revisions` に版を追記する。準備（prepared）、送付（sent）、締結（completed）、取り消し（cancelled）を、どれも次の版で表す。
- 状態ごとに持つ項目は `SignatureChangeValue.isConsistent` が確かめ、入口のスキーマも同じ関数を使う。
- 進み方、送った後に変えない項目、同じ中身の書類の重なりは `SignatureEntity` が確かめる。結果は順番が入れ替わって届き、二度届くので、進めない版は、いまの状態ごとの符号で断る。
- 準備の後の版は、その版で決める項目（送付なら外の書類と送った日、締結なら締結の日と署名した日と返ってきた書類）だけを前の版と違えられる。
- 外の書類の ID を一つの記録だけが持つことは、`SignatureRepository.isExternalDocumentTaken` で保存の前に読んで断り、同時に届いたものはtriggerが断る。ずれると、同じ書類の結果をどちらの記録に付けるかが決まらなくなる。
- 指す先の版と、宛先が指す連絡先の版が記録されていることは、入口が `has-opportunity-revision`、`has-quotation-revision`、`has-contract-revision`、`has-purchase-revision` と `external/contact` の `are-known-contacts` で読んで真偽を渡す。指す先が取り消した商談かは `read-cancelled-opportunity-ids` で読む。
- 期限は、省いた版に前の版のものを `SignatureChangeValue.carriedFrom` で引き継いでから保存する。期限の項目が無い古い版は、読むときに `null` で補う。
- 送った日と締結の日は、記録する日より後にしない。会社の今日は、入口が値で渡す。

## 取引の検索

`transaction` に、書類の取引日、取引先名、金額と通貨を残す。宛先や指す先から推定しない。金額の記載が無ければ金額と通貨が共に `null`、旧版などの未入力なら `transaction` 自体が `null`。検索項目を省いた版は前の値を引き継ぐ。締結と取り消しの後も、`SignatureChangeValue.reindexes` が検索項目と理由以外の中身に変更がないと確かめた場合は追記できる。

`SignatureRepository.list` が日付、通貨ごとの金額、取引先名を同じ版で照合する。`signature_transaction_date`、`signature_transaction_amount`、`signature_transaction_party` の三つの索引を使う。標準では最新版だけを対象とし、履歴では旧版にある取引もその版で探せる。

## 書類

足した書類は、`SignatureDocumentAdapter` がSystemの添付として確かめ、版の追記と同じバッチで結ぶ。一つの添付は一つの記録だけに結ぶので、契約に結んだ原本は指せない。取り出しは `interface/queries/read-signature-document` が、版が指すものだけを、監査に残してから開く。

## 閲覧と監査

保存、閲覧、書類の取り出しを、対象 `signature` の監査に識別子と版で残す。題、宛先、理由、取引の検索項目を監査に入れない。

## データベースの保護

版の連番、更新と削除の拒否、外の書類の ID の重なりの拒否は、名前が `_signatures.sql` で終わるmigrationのtriggerで確かめる。索引 `signature_external_document` は外の書類の ID、`signature_subject` は指す先から記録を引く。`signature_expiry` は、準備と送付の版だけを期限の順に持ち、期限で絞る一覧は、頁が埋まるまで期限の順に読む。その日までの期限を持つ、締結か取り消しの済んだ記録の前の版は、読んで飛ばす。状態と名前だけで探す一覧は全ての版を読むが、2万件の版で0.1秒に収まるので、索引を持たない。

## 他のcontextへの公開

- `interface/queries/is-signature-completed` は、見積か契約のある版への署名が済んでいるかを真偽だけで答える。取引を進める前に確かめる利用側の入口が使う。
- `interface/queries/is-opportunity-referenced-by-signatures` と `interface/queries/is-contact-referenced-by-signatures` は、どれかの版が指しているかを答える。商談と連絡先を消す入口が使う。

## 検証

版の形と状態の移り変わりは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、絞り込みと索引の使い方、署名が済んだかの答えは `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、取引の範囲と組合せ、訂正前後の検索、二重と逆順の結果、同時の書き込み、添付、監査は `apps/web/src/routes/commerce.signatures.d1.test.ts`、書類の取り出しは隣の `documents.$attachmentId` の試験、行のあるDBへの移行は `apps/web/src/api/http/commerce` の `signature-migration` と `signature-expiry-migration` の試験で確かめる。
