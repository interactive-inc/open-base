# キャンペーン

多くの相手にまとめて声を掛ける企画と、その名簿を所有する。相手そのものは `marketing/lead` と `external/person` が持ち、名簿は種類と識別子だけで指す。

## 版と親

- `campaign_revisions` に版を追記する。登録、訂正、状態の変更、親の付け替えを、どれも次の版で表す。監査は残さない。
- 数が少ないので、最新の版の表は持たず、版の最大と比べる。
- 親は `parent_id` で一つだけ指す。段数は限らない。親をたどって自分に戻らないことは、保存の前に確かめたうえで、保存と同じバッチでも確かめる。二つの付け替えが同時に来ると、どちらの確かめも通るため。
- 下のキャンペーンは、索引 `campaign_parent` で親から引く。索引の式と条件の式は同じ形で書く。
- 担当者は、前の版と違う人を指すときだけ、入口がCompanyの名簿で在籍を確かめて真偽を渡す。

## 名簿

- `campaign_members` に、相手とキャンペーンの組ごとに一行を持つ。版は足さず、今の行だけを書き換える（`.docs/decisions/030-keep-only-the-current-row.md`）。監査は残さない。主キーは相手から始まるので、相手がどのキャンペーンに居るかも主キーで引く。
- まとめて足すときは、相手の並びをJSONの一つの値で渡し、一文で1万人までを足す。もう居る相手は `ON CONFLICT DO NOTHING` で飛ばし、足した数はその文が書いた行の数で数える。再送かは見分けず、送られた中身の通りに足す。キャンペーンがまだあるかは同じバッチで読み、消えていれば `campaign_not_found` で断る。
- 足さない相手は `domain/values/campaign-channel.value` が決める。入口が `marketing/lead`、`external/person`、`external/contact` の公開の照会で、対象外（取引を始めたリードと、利用を止めた人物を含む）と、電話とFAXの拒否と、メールを受け取れないこと（断ったか、届かなかったか）を読んで渡す。名簿には、断られたことも理由も写さない。
- 一人を直すときと外すときは、読んだ番号が今も同じことを、書き込みと同じバッチの `batchGuard` で確かめる。
- 人数は、親からたどった全ての下のキャンペーンを合わせて、索引 `campaign_members_campaign` だけで数える。同じ相手が下の二つに居れば二回数える。
- キャンペーンを消すと、名簿の行を同じバッチで消す。活動と、商談の最新の版が指しているかと、ファイルが付いているかは、入口が `commerce/activity`、`commerce/opportunity`、`knowledge/file` の公開の照会で読んで真偽を渡す。リードか人物を消す入口は、`interface/queries/is-campaign-member` で名簿に居るかを確かめる。

## 他のcontextへの公開

`interface/queries/are-known-campaigns` は、渡したキャンペーンが全て記録されているかを答える。キャンペーンを指す活動と商談の入口が使う。`interface/queries/is-campaign-member` は、リードか人物がどれかの名簿に居るかを答える。`interface/queries/read-campaign-summaries` は、キャンペーンごとの人数を返す。

`interface/queries/campaign-branches-sql` は、キャンペーンと、その集計に含める下のキャンペーンの組を選ぶ副問い合わせを返す。人数と、商談の数と、キャンペーンで絞る商談の一覧が、これで同じ範囲を数える。

## 検証

命令の形と手段ごとの決まりは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、輪の拒否、1万人を超える追加、同時の訂正、索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、再送、断られた相手、削除は `apps/web/src/routes/marketing.campaigns.d1.test.ts` と `marketing.campaigns.members.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/marketing/campaign-migration.d1.test.ts` で確かめる。
