package dataset

import (
	"reflect"
	"testing"
)

func TestNewBaseline(t *testing.T) {
	old, current := sample(10, 1200), sample(10, 1000)
	old.Drugs[0].Spec = "10mL"             // 規格単位が変わった
	current.Drugs[1].Code = "9999999F9999" // 新しく収載された
	b, err := NewBaseline("2026-03-31", old, current)
	if err != nil {
		t.Fatal(err)
	}
	if len(b.Prices) != 38 || b.Prices[0] != (Price{Code: old.Drugs[2].Code, Sen: 1200}) {
		t.Errorf("got %d 件, 先頭 %+v", len(b.Prices), b.Prices[0])
	}

	encoded, err := b.Encode()
	if err != nil {
		t.Fatal(err)
	}
	got, err := DecodeBaseline(encoded)
	if err != nil || !reflect.DeepEqual(got, b) {
		t.Errorf("往復で変わりました: %v", err)
	}
}

func TestNewBaselineRejectsLowOverlap(t *testing.T) {
	old, current := sample(10, 1000), sample(10, 1000)
	old.Drugs = old.Drugs[:27] // 40 件中 27 件 = 67.5%
	if _, err := NewBaseline("2026-03-31", old, current); err == nil {
		t.Error("比べられる品目が少なすぎるときはエラーのはず")
	}
}
