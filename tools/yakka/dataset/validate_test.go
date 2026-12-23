package dataset

import (
	"fmt"
	"strings"
	"testing"
)

// sample は各区分 n 件、薬価 sen の正常なデータを作ります。
func sample(n int, sen int64) Dataset {
	ds := Dataset{Version: SchemaVersion}
	for c, name := range Categories {
		ds.Sources = append(ds.Sources, Source{Category: name, EffectiveDate: "2026-04-01", Count: n})
		for i := range n {
			ds.Drugs = append(ds.Drugs, Drug{Code: fmt.Sprintf("%07dF%04d", c, i), Category: c, Name: "薬", Spec: "1錠", PriceSen: sen})
		}
	}
	return ds
}

func TestCheckIntegrity(t *testing.T) {
	if err := sample(10, 100).CheckIntegrity(); err != nil {
		t.Errorf("正常なデータ: %v", err)
	}
	dup := sample(10, 100)
	dup.Drugs[1].Code = dup.Drugs[0].Code
	if err := dup.CheckIntegrity(); err == nil {
		t.Error("コードの重複はエラーのはず")
	}
	short := sample(10, 100)
	short.Drugs = short.Drugs[1:]
	if err := short.CheckIntegrity(); err == nil {
		t.Error("件数の不一致はエラーのはず")
	}
}

func TestCheckAgainst(t *testing.T) {
	prev := sample(100, 1000)
	older := sample(100, 1000)
	older.Sources[2].EffectiveDate = "2026-03-01"
	fewJumps := sample(100, 1000)
	for i := range 8 { // 400 件中 8 件 = 2%
		fewJumps.Drugs[i].PriceSen = 5000
	}
	manyJumps := sample(100, 1000)
	for i := range 9 {
		manyJumps.Drugs[i].PriceSen = 5000
	}
	cases := map[string]struct {
		next Dataset
		want string // 空なら合格
	}{
		"変化なし":          {sample(100, 1000), ""},
		"通常の改定":         {sample(110, 900), ""},
		"件数の急減":         {sample(80, 1000), "件数が 100 件から 80 件"},
		"件数の急増":         {sample(130, 1000), "件数が 100 件から 130 件"},
		"適用日の逆行":        {older, "戻っています"},
		"一部だけの急変":       {fewJumps, ""},
		"多数の急変（単位の間違い）": {manyJumps, "9 品目の薬価"},
		"全体が 100 倍":     {sample(100, 100000), "400 品目の薬価"},
		"全体が 100 分の 1":  {sample(100, 10), "400 品目の薬価"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			err := c.next.CheckAgainst(prev)
			if c.want == "" && err != nil {
				t.Errorf("合格のはず: %v", err)
			}
			if c.want != "" && (err == nil || !strings.Contains(err.Error(), c.want)) {
				t.Errorf("got %v, want %q を含むエラー", err, c.want)
			}
		})
	}
}
