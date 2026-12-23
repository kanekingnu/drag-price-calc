package dataset

import (
	"reflect"
	"strings"
	"testing"
)

func TestParsePrice(t *testing.T) {
	ok := map[string]int64{
		"10.1":               1010,
		"10.100000000000001": 1010, // Excel の 2 進浮動小数点の誤差
		"5.8999999999999995": 590,
		"304972042":          30497204200, // 実在する最高額の桁
		"1,234.5":            123450,
		"2.9552327E6":        295523270,
		"0.05":               5,
	}
	for in, want := range ok {
		if got, err := ParsePrice(in); err != nil || got != want {
			t.Errorf("ParsePrice(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"", "-", "0", "-5", "10.125", "1.005", "abc", "1/3", "0x10", "1e99", "99999999999999999"} {
		if got, err := ParsePrice(in); err == nil {
			t.Errorf("ParsePrice(%q) = %d; エラーになるはず", in, got)
		}
	}
}

var header = []string{"区分", "薬価基準収載医薬品コード", "成分名", "規格", "", "", "", "品名", "メーカー名", "薬価", "経過措置による使用期限"}

func row(code, price string) []string {
	return []string{"内用薬", code, "成分Ａ", "１０ｍｇ１錠", "局", "", "", "テスト錠１０ｍｇ「Ａ」", "テスト製薬", price, "Ｒ９．３．３１まで"}
}

func TestParseTable(t *testing.T) {
	got, err := ParseTable([][]string{header, row("1234567F1019", "10.1"), {"", ""}}, 0)
	if err != nil {
		t.Fatal(err)
	}
	want := []Drug{{Code: "1234567F1019", Name: "テスト錠10mg「A」", Spec: "10mg1錠", Ingredient: "成分A", Maker: "テスト製薬", PriceSen: 1010, Until: "R9.3.31まで"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got  %+v\nwant %+v", got, want)
	}
}

func TestParseTableFindsColumnsByName(t *testing.T) {
	reverse := func(in []string) []string {
		out := make([]string, len(in))
		for i, v := range in {
			out[len(in)-1-i] = v
		}
		return out
	}
	r := row("1234567F1019", "10.1")
	want, err := ParseTable([][]string{header, r}, 0)
	if err != nil {
		t.Fatal(err)
	}
	// 列を逆順にし、上に表題の行を足し、見出しに改行と全角空白を混ぜても結果は同じ
	moved := reverse(header)
	for i, h := range moved {
		if h == "薬価基準収載医薬品コード" {
			moved[i] = "薬価基準収載\n医薬品　コード"
		}
	}
	got, err := ParseTable([][]string{{"薬価基準収載品目リスト"}, moved, reverse(r)}, 0)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

func TestParseTableErrors(t *testing.T) {
	rename := func(from, to string) []string {
		out := append([]string(nil), header...)
		for i, h := range out {
			if h == from {
				out[i] = to
			}
		}
		return out
	}
	wrongCategory := row("1234567F1019", "10")
	wrongCategory[0] = "注射薬"
	good := row("1234567F1019", "10")
	cases := map[string]struct {
		rows [][]string
		want string
	}{
		"見出しなし":   {[][]string{good}, "見出し行"},
		"列名の変更":   {[][]string{rename("薬価", "新薬価"), good}, "列「薬価」が見つかりません"},
		"列名の重複":   {[][]string{rename("メーカー名", "薬価"), good}, "見つかりません"},
		"薬価列が2つ":  {[][]string{append(append([]string(nil), header...), "薬価"), good}, "複数あります"},
		"区分違い":    {[][]string{header, wrongCategory}, "区分が「注射薬」"},
		"コード不正":   {[][]string{header, row("12345", "10")}, "形式が不正"},
		"薬価が空":    {[][]string{header, good, row("1234567F1027", "")}, "3 行目"},
		"品目が 0 件": {[][]string{header}, "1 件もありません"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := ParseTable(c.rows, 0)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("got %v, want %q を含むエラー", err, c.want)
			}
		})
	}
}

func TestEncodeRoundTrip(t *testing.T) {
	ds := sample(3, 1000)
	ds.Drugs[0].Name = `<A&B>"錠"`
	b, err := ds.Encode()
	if err != nil {
		t.Fatal(err)
	}
	got, err := Decode(b)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, ds) {
		t.Errorf("got %+v, want %+v", got, ds)
	}
	if !strings.Contains(string(b), `<A&B>`) {
		t.Error("HTML エスケープはしないはず")
	}
}
