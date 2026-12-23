package dataset

import (
	"errors"
	"fmt"
)

// 前回との比較で異常とみなす基準。
const (
	maxCountChangePercent = 15 // 区分ごとの件数の増減
	minCountTolerance     = 5  // 歯科用薬剤（約 30 件）のように少ない区分で許す増減
	priceJumpFactor       = 3  // この倍率を超えて動いた薬価を「急変」と数える
	maxPriceJumpPercent   = 2  // 急変した品目の割合
)

// CheckIntegrity は、データ単体で成り立つべき条件を検査します。
func (ds Dataset) CheckIntegrity() error {
	var errs []error
	if len(ds.Sources) != len(Categories) {
		return fmt.Errorf("区分が %d 件です（%d 件のはず）", len(ds.Sources), len(Categories))
	}
	counts := make([]int, len(Categories))
	seen := make(map[string]bool, len(ds.Drugs))
	for _, d := range ds.Drugs {
		if d.Category < 0 || d.Category >= len(Categories) {
			return fmt.Errorf("%s: 区分の番号 %d が不正です", d.Code, d.Category)
		}
		counts[d.Category]++
		if seen[d.Code] {
			errs = append(errs, fmt.Errorf("コード %s が重複しています", d.Code))
		}
		seen[d.Code] = true
	}
	for i, s := range ds.Sources {
		if s.Category != Categories[i] || s.Count != counts[i] || s.Count == 0 {
			errs = append(errs, fmt.Errorf("%s: 件数の記録 %d と実際の件数 %d が合いません", Categories[i], s.Count, counts[i]))
		}
	}
	return errors.Join(errs...)
}

// CheckAgainst は公開中のデータと比べ、不自然な変化を検出します。
// 正しい改定で引っかかったときは、内容を確かめてから手動実行で許可します。
func (ds Dataset) CheckAgainst(prev Dataset) error {
	var errs []error
	for i, s := range ds.Sources {
		before := prev.Sources[i]
		if s.EffectiveDate < before.EffectiveDate {
			errs = append(errs, fmt.Errorf("%s: 適用日が %s から %s に戻っています", s.Category, before.EffectiveDate, s.EffectiveDate))
		}
		diff := s.Count - before.Count
		if diff < 0 {
			diff = -diff
		}
		if diff > max(before.Count*maxCountChangePercent/100, minCountTolerance) {
			errs = append(errs, fmt.Errorf("%s: 件数が %d 件から %d 件に変わっています", s.Category, before.Count, s.Count))
		}
	}

	prices := make(map[string]int64, len(prev.Drugs))
	for _, d := range prev.Drugs {
		prices[d.Code] = d.PriceSen
	}
	common, jumped := 0, 0
	for _, d := range ds.Drugs {
		before, ok := prices[d.Code]
		if !ok {
			continue
		}
		common++
		if d.PriceSen > before*priceJumpFactor || before > d.PriceSen*priceJumpFactor {
			jumped++
		}
	}
	if jumped*100 > common*maxPriceJumpPercent {
		errs = append(errs, fmt.Errorf("%d 品目中 %d 品目の薬価が %d 倍を超えて変わっています", common, jumped, priceJumpFactor))
	}
	return errors.Join(errs...)
}
