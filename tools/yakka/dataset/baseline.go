package dataset

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// Baseline は、薬価改定の前後を比べるための、前年度末の薬価です。
type Baseline struct {
	Version int      `json:"version"`
	AsOf    string   `json:"asOf"` // いつ時点の薬価か（前年度の 3 月 31 日）
	Sources []Source `json:"sources"`
	Prices  []Price  `json:"prices"`
}

// Price は 1 品目の薬価（銭）です。
type Price struct {
	Code string
	Sen  int64
}

// MarshalJSON は [コード, 薬価] の配列で書き出します。
func (p Price) MarshalJSON() ([]byte, error) { return encode([]any{p.Code, p.Sen}) }

// UnmarshalJSON は MarshalJSON の逆です。
func (p *Price) UnmarshalJSON(b []byte) error {
	fields := []any{&p.Code, &p.Sen}
	return json.Unmarshal(b, &fields)
}

// 前年度末と今の両方に載っている品目が、今の品目に占める割合の下限。
const minBaselinePercent = 70

// NewBaseline は前年度末のデータから、今のデータと比べられる品目だけを取り出します。
//
// 規格単位が変わった品目は、薬価の意味（何 mL あたりか）が違うので除きます。
func NewBaseline(asOf string, old, current Dataset) (Baseline, error) {
	specs := make(map[string]string, len(current.Drugs))
	for _, d := range current.Drugs {
		specs[d.Code] = d.Spec
	}
	b := Baseline{Version: SchemaVersion, AsOf: asOf, Sources: old.Sources}
	for _, d := range old.Drugs {
		if spec, ok := specs[d.Code]; ok && spec == d.Spec {
			b.Prices = append(b.Prices, Price{Code: d.Code, Sen: d.PriceSen})
		}
	}
	if len(b.Prices)*100 < len(current.Drugs)*minBaselinePercent {
		return Baseline{}, fmt.Errorf("改定前と比べられる品目が %d 件しかありません（今の品目は %d 件）", len(b.Prices), len(current.Drugs))
	}
	return b, nil
}

// Encode は 1 品目 1 行の JSON にします。
func (b Baseline) Encode() ([]byte, error) {
	var buf bytes.Buffer
	fmt.Fprintf(&buf, "{\"version\":%d,\"asOf\":%q,\n\"sources\":[\n", b.Version, b.AsOf)
	if err := writeLines(&buf, b.Sources); err != nil {
		return nil, err
	}
	buf.WriteString("],\n\"prices\":[\n")
	if err := writeLines(&buf, b.Prices); err != nil {
		return nil, err
	}
	buf.WriteString("]}\n")
	return buf.Bytes(), nil
}

// DecodeBaseline は公開中の JSON を読みます。
func DecodeBaseline(data []byte) (Baseline, error) {
	var b Baseline
	if err := json.Unmarshal(data, &b); err != nil {
		return Baseline{}, err
	}
	if b.Version != SchemaVersion {
		return Baseline{}, fmt.Errorf("データ形式の版が %d です（%d のはず）", b.Version, SchemaVersion)
	}
	return b, nil
}
