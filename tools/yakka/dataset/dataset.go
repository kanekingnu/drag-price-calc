// Package dataset は、薬価リストの表を検査し、Web アプリが読む JSON に変換します。
package dataset

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

// SchemaVersion は JSON の形式の版。形式を変えたら TypeScript 側と一緒に上げます。
const SchemaVersion = 1

// Categories は区分の一覧。並び順はファイル番号（1〜4）と一致します。
var Categories = [...]string{"内用薬", "注射薬", "外用薬", "歯科用薬剤"}

// Source は区分ごとの出典です。
type Source struct {
	Category      string `json:"category"`
	EffectiveDate string `json:"effectiveDate"`
	PageURL       string `json:"pageUrl"`
	FileURL       string `json:"fileUrl"`
	SHA256        string `json:"sha256"`
	Count         int    `json:"count"`
}

// Drug は 1 品目です。
type Drug struct {
	Code       string
	Category   int // Categories の添字
	Name       string
	Spec       string // 規格単位。薬価はこの単位あたりの金額
	Ingredient string
	Maker      string
	PriceSen   int64  // 薬価（銭 = 1/100 円）
	Until      string // 経過措置による使用期限（原文のまま）
}

// Dataset は公開する薬価データの全体です。
type Dataset struct {
	Version int      `json:"version"`
	Sources []Source `json:"sources"`
	Drugs   []Drug   `json:"drugs"`
}

// MarshalJSON は品目を配列で書き出します。
// 約 1.3 万件でキー名を繰り返すと、容量の半分近くがキー名になるためです。
func (d Drug) MarshalJSON() ([]byte, error) {
	return encode([]any{d.Code, d.Category, d.Name, d.Spec, d.Ingredient, d.Maker, d.PriceSen, d.Until})
}

// UnmarshalJSON は MarshalJSON の逆です。
func (d *Drug) UnmarshalJSON(b []byte) error {
	fields := []any{&d.Code, &d.Category, &d.Name, &d.Spec, &d.Ingredient, &d.Maker, &d.PriceSen, &d.Until}
	want := len(fields)
	if err := json.Unmarshal(b, &fields); err != nil {
		return err
	}
	if len(fields) != want {
		return fmt.Errorf("品目の項目数が %d です（%d のはず）", len(fields), want)
	}
	return nil
}

func encode(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimSpace(buf.Bytes()), nil
}

// Encode は 1 品目 1 行の JSON にします。
// Git の差分が「どの薬の薬価が変わったか」としてそのまま読めます。
func (ds Dataset) Encode() ([]byte, error) {
	var buf bytes.Buffer
	fmt.Fprintf(&buf, "{\"version\":%d,\n\"sources\":[\n", ds.Version)
	if err := writeLines(&buf, ds.Sources); err != nil {
		return nil, err
	}
	buf.WriteString("],\n\"drugs\":[\n")
	if err := writeLines(&buf, ds.Drugs); err != nil {
		return nil, err
	}
	buf.WriteString("]}\n")
	return buf.Bytes(), nil
}

func writeLines[T any](buf *bytes.Buffer, items []T) error {
	for i, item := range items {
		b, err := encode(item)
		if err != nil {
			return err
		}
		buf.Write(b)
		if i < len(items)-1 {
			buf.WriteByte(',')
		}
		buf.WriteByte('\n')
	}
	return nil
}

// Decode は公開中の JSON を読みます。
func Decode(b []byte) (Dataset, error) {
	var ds Dataset
	if err := json.Unmarshal(b, &ds); err != nil {
		return Dataset{}, err
	}
	if ds.Version != SchemaVersion {
		return Dataset{}, fmt.Errorf("データ形式の版が %d です（%d のはず）", ds.Version, SchemaVersion)
	}
	return ds, nil
}

// 使う列の見出し。位置ではなく、この名前で列を探します。
const (
	colCategory   = "区分"
	colCode       = "薬価基準収載医薬品コード"
	colIngredient = "成分名"
	colSpec       = "規格"
	colName       = "品名"
	colMaker      = "メーカー名"
	colPrice      = "薬価"
	colUntil      = "経過措置による使用期限"
)

var requiredColumns = []string{colCategory, colCode, colIngredient, colSpec, colName, colMaker, colPrice, colUntil}

var codeRe = regexp.MustCompile(`^\d{7}[A-Z]\d{4}$`)

// 1 回の実行で報告する行エラーの上限。
const maxRowErrors = 10

// ParseTable は 1 区分の表を品目に変換します。
//
// 1 行でも解釈できなければ全体をエラーにします。読めない行を飛ばすと、
// 薬が黙って消えたデータを公開することになるためです。
func ParseTable(rows [][]string, category int) ([]Drug, error) {
	headerRow, cols, err := findHeader(rows)
	if err != nil {
		return nil, err
	}
	var drugs []Drug
	var errs []error
	for i := headerRow + 1; i < len(rows); i++ {
		row := rows[i]
		if isBlank(row) {
			continue
		}
		d, err := parseRow(row, cols, category)
		if err != nil {
			errs = append(errs, fmt.Errorf("%d 行目: %w", i+1, err))
			if len(errs) == maxRowErrors {
				break
			}
			continue
		}
		drugs = append(drugs, d)
	}
	if len(errs) > 0 {
		return nil, errors.Join(errs...)
	}
	if len(drugs) == 0 {
		return nil, errors.New("品目が 1 件もありません")
	}
	return drugs, nil
}

// findHeader は先頭 20 行から見出し行を探し、列名と列番号の対応を返します。
func findHeader(rows [][]string) (int, map[string]int, error) {
	for i, row := range rows[:min(len(rows), 20)] {
		cols := make(map[string]int)
		for j, cell := range row {
			name := strings.Join(strings.Fields(Halfwidth(cell)), "")
			if name == "" {
				continue
			}
			if _, dup := cols[name]; dup {
				cols[name] = -1
				continue
			}
			cols[name] = j
		}
		if _, ok := cols[colCode]; !ok {
			continue
		}
		for _, name := range requiredColumns {
			j, ok := cols[name]
			if !ok {
				return 0, nil, fmt.Errorf("列「%s」が見つかりません（見出し: %s）", name, strings.Join(row, " | "))
			}
			if j < 0 {
				return 0, nil, fmt.Errorf("列「%s」が複数あります", name)
			}
		}
		return i, cols, nil
	}
	return 0, nil, fmt.Errorf("列「%s」のある見出し行が見つかりません", colCode)
}

func parseRow(row []string, cols map[string]int, category int) (Drug, error) {
	get := func(name string) string {
		if j := cols[name]; j < len(row) {
			return strings.Join(strings.Fields(Halfwidth(row[j])), " ")
		}
		return ""
	}
	if got := get(colCategory); got != Categories[category] {
		return Drug{}, fmt.Errorf("区分が「%s」です（「%s」のはず）", got, Categories[category])
	}
	d := Drug{
		Code:       get(colCode),
		Category:   category,
		Name:       get(colName),
		Spec:       get(colSpec),
		Ingredient: get(colIngredient),
		Maker:      get(colMaker),
		Until:      get(colUntil),
	}
	if !codeRe.MatchString(d.Code) {
		return Drug{}, fmt.Errorf("コード「%s」の形式が不正です", d.Code)
	}
	if d.Name == "" || d.Spec == "" {
		return Drug{}, fmt.Errorf("%s: 品名または規格が空です", d.Code)
	}
	sen, err := ParsePrice(get(colPrice))
	if err != nil {
		return Drug{}, fmt.Errorf("%s: %w", d.Code, err)
	}
	d.PriceSen = sen
	return d, nil
}

func isBlank(row []string) bool {
	for _, c := range row {
		if strings.TrimSpace(c) != "" {
			return false
		}
	}
	return true
}

// Halfwidth は全角の英数字・記号・空白を半角にします。
// 厚労省のファイルは「１０ｍｇ１錠」のように全角ですが、画面と CSV では半角のほうが
// 読みやすく扱いやすいためです。カタカナは変換しません。
func Halfwidth(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r >= '！' && r <= '～':
			return r - 0xFEE0
		case r == '\u3000':
			return ' '
		}
		return r
	}, s)
}
