package dataset

import (
	"fmt"
	"math/big"
	"regexp"
	"strings"
)

var priceRe = regexp.MustCompile(`^\d+(\.\d+)?([eE][+-]?\d{1,2})?$`)

// 薬価の上限（1 兆円）。桁あふれや列の取り違えを止めるためのもの。
var maxPriceSen = big.NewInt(100_000_000_000_000)

// ParsePrice は円の金額を、銭（1/100 円）の整数にします。
//
// 金額は float64 を経由させません。ただし Excel 自体が小数を 2 進浮動小数点で保存するため、
// 10.1 が "10.1" ではなく "10.100000000000001" と書かれていることがあります。
// 銭との差が 100 万分の 1 円未満ならこの誤差とみなして丸め、それ以上なら
// 想定外の細かい薬価としてエラーにします（黙って丸めません）。
func ParsePrice(s string) (int64, error) {
	s = strings.ReplaceAll(s, ",", "")
	if !priceRe.MatchString(s) {
		return 0, fmt.Errorf("薬価「%s」を数値として読めません", s)
	}
	yen, ok := new(big.Rat).SetString(s)
	if !ok {
		return 0, fmt.Errorf("薬価「%s」を数値として読めません", s)
	}
	sen := new(big.Rat).Mul(yen, big.NewRat(100, 1))
	rounded, _ := new(big.Int).SetString(sen.FloatString(0), 10)
	diff := new(big.Rat).Sub(sen, new(big.Rat).SetInt(rounded))
	if diff.Abs(diff).Cmp(big.NewRat(1, 10_000)) >= 0 {
		return 0, fmt.Errorf("薬価「%s」に銭より細かい端数があります", s)
	}
	if rounded.Sign() <= 0 {
		return 0, fmt.Errorf("薬価「%s」が 0 以下です", s)
	}
	if rounded.Cmp(maxPriceSen) > 0 {
		return 0, fmt.Errorf("薬価「%s」が大きすぎます", s)
	}
	return rounded.Int64(), nil
}
