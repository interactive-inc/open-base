---
name: 給与と税と保険料の計算
slug: payroll-calculation
kind: データ
status: 持たない
basis: 採用した判断
decided: 2026-12-31
keep: 計算
common: はい
truth: 外
stopped_by: 正本はどこか
universal: 3
use: 3
value: 4
replaceable: 4
leak: 4
risk: 重大
audit: 4
upkeep: 4
source: 3
source_doc: decisions/051-receive-payroll-results
---

# 給与と税と保険料の計算

## 理由

計算の材料になる扶養、標準報酬、住民税の額が基盤に無く、正本は給与を計算する側にある。材料を全て写しても、外の計算と二重になる。確定した結果だけを、出所と時点を付けて受け取る。

[[consumption-tax|消費税]]を計算するのは、材料の取引が基盤にあり、交付した請求書に税額を固定するため。代替のしやすさと保守の重さは、外す理由にしない。

## 見直す条件

規則の版を期限までに更新し続ける担当が決まったとき。

## 根拠

- [[decisions/051-receive-payroll-results]]
