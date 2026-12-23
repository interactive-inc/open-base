# 業務の並びとimportの規則

業務は下から上へ一列に並べる。上の業務は、下の業務をそのままimportして使う。下の業務は、上の業務を知らない。

```text
複合   app/collection
  ↑
記録   support、compliance、governance、safety、talent、knowledge、attendance
  ↑
会計   accounting   tax → journal → budget、fixed-asset、expense、invoice
  ↑
資産   asset        equipment → booking、契約 → license、vehicle
  ↑
仕事   work         project → plan
  ↑
商い   commerce     opportunity → activity、quotation → order
  ↑                 contract → purchase、inventory、target
土台   external     organization、person → affiliation → contact、counterparty
       catalog、goal
  ↑
会社   company
  ↑
基盤   system
```

図の中の矢印は、先に書いた業務を後の業務が使うことを表す。使ってよい相手の一覧は `scripts/web/check-domain-boundaries.ts` の表が正本で、分類の全体ではなく業務ごとに登録する。図で下にあっても、登録の無い業務は使えない。

## 下の業務を使う

- 相手が `interface/queries` と `interface/operations` に公開したクラスを、そのままimportする。`Deps` に実体の型で並べ、入口（`apps/web/src/routes`）が作って渡す。
- 相手の Repository、Entity、表は使わない。必要な操作が無ければ、相手の `interface` にクラスを足す。
- 公開する本体は `interface` に置く。別の層のクラスに名前を付け直すだけのファイルは作らない。Repositoryの一部だけを見せるときは、`ReadSystemProcedure` のように用途を名前にしたクラスを書く。SystemとCompanyも同じにする。
- 使う側に `interface` や `ports` を作らない。一つしか実装の無い型を挟むと、読む人が実装を探すことになる。

```ts
type Deps = Readonly<{
  orderRepository: OrderRepository
  approval: VerifyApprovedSubmission
  readSubmittedQuotation: ReadSubmittedQuotation
  isQuotationCurrent: IsQuotationCurrent
}>
```

## 上の業務に使われているかを確かめる

受注を取り消す前に案件への割当を見る、取引先を消す前に受注からの参照を見る、という確認は向きが逆になる。上の業務をimportすると循環する。

入口が上の業務の照会を呼び、答えの真偽を `Props` で渡す。ユースケースは `if` で断る。

```ts
// 入口
isAllocated: await new IsOrderAllocated(context).execute({ id: command.id })

// ユースケース
if (props.isAllocated) {
  return new ConflictError("order_allocated")
}
```

`Props` の項目は必須にする。渡し忘れると型検査で止まる。

## 確認の書き方

- 真偽を返す照会は `Is`、`Are`、`Has` で始める。値を返す照会は `Read` で始める。
- 保存の前に `if` で確かめ、理由ごとのエラーを返す。保存と同時に確かめるものは `.docs/decisions/016-check-with-if-before-save.md` に限る。
- 相手の業務が無効か、読む権限が無いときの403は、入口がユースケースを呼ぶ前に返す。

## 業務を足すとき

使う相手が全て下に来る位置を探し、表に登録する。置ける位置が無ければ、業務の分け方が誤っている。参照の片方を真偽の受け渡しに替えるか、共通の事実を下の業務へ移す。分類ごとの `core` や `shared` は作らない。
