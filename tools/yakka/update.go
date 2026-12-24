package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/kanekingnu/drug-price-calc/tools/yakka/dataset"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/source"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/xlsx"
)

type options struct {
	Today            time.Time
	AllowLargeChange bool
	Logf             func(format string, args ...any)
}

// build は最新の薬価データを組み立てます。prev は公開中のデータで、初回は nil です。
//
// 区分ごとに「適用済みの最新ファイル」を選び、適用日前のものしかなければ
// 公開中のデータをその区分だけ引き継ぎます。
func build(fetch source.Fetch, prev *dataset.Dataset, opt options) (dataset.Dataset, error) {
	page, err := source.FindPage(fetch, opt.Today)
	if err != nil {
		return dataset.Dataset{}, err
	}
	opt.Logf("ページ: %s", page.URL)
	body, err := fetch(page.URL)
	if err != nil {
		return dataset.Dataset{}, fmt.Errorf("年度ページを取得できません: %w", err)
	}
	files := source.ParseFiles(page.URL, body)

	next := dataset.Dataset{Version: dataset.SchemaVersion}
	var errs []error
	for i, category := range dataset.Categories {
		file, found, ok := source.Select(files, i+1, opt.Today)
		if !found {
			errs = append(errs, fmt.Errorf("%s: Excel へのリンクが見つかりません", category))
			continue
		}
		if ok && prev != nil && page.Applied.After(opt.Today) && file.URL != prev.Sources[i].FileURL {
			// ファイル名の日付は過ぎているが、ページには未来の適用日が書かれている。
			ok = false
		}
		if !ok {
			if prev == nil {
				errs = append(errs, fmt.Errorf("%s: 適用済みのファイルがありません", category))
				continue
			}
			opt.Logf("%s: 適用日前のため、公開中のデータを引き継ぎます", category)
			next.Sources = append(next.Sources, prev.Sources[i])
			for _, d := range prev.Drugs {
				if d.Category == i {
					next.Drugs = append(next.Drugs, d)
				}
			}
			continue
		}

		data, err := fetch(file.URL)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s: 取得できません: %w", category, err))
			continue
		}
		drugs, err := parseWorkbook(data, i)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s (%s): %w", category, file.URL, err))
			continue
		}
		sum := sha256.Sum256(data)
		next.Sources = append(next.Sources, dataset.Source{
			Category:      category,
			EffectiveDate: file.Date.Format(time.DateOnly),
			PageURL:       page.URL,
			FileURL:       file.URL,
			SHA256:        hex.EncodeToString(sum[:]),
			Count:         len(drugs),
		})
		next.Drugs = append(next.Drugs, drugs...)
		opt.Logf("%s: %d 件（%s）", category, len(drugs), file.Date.Format(time.DateOnly))
	}
	if len(errs) > 0 {
		return dataset.Dataset{}, errors.Join(errs...)
	}

	if err := next.CheckIntegrity(); err != nil {
		return dataset.Dataset{}, err
	}
	if prev != nil {
		if err := next.CheckAgainst(*prev); err != nil {
			if !opt.AllowLargeChange {
				return dataset.Dataset{}, fmt.Errorf("公開中のデータとの差が大きすぎます:\n%w", err)
			}
			opt.Logf("警告（許可済み）: %v", err)
		}
	}
	return next, nil
}

func parseWorkbook(data []byte, category int) ([]dataset.Drug, error) {
	sheets, err := xlsx.Read(data)
	if err != nil {
		return nil, err
	}
	// 空のシートが付いていることがあるので除く。中身のあるシートが複数なら、
	// どれが正しいか判断できないため止める。
	sheets = slices.DeleteFunc(sheets, func(s xlsx.Sheet) bool { return len(s.Rows) == 0 })
	if len(sheets) != 1 {
		return nil, fmt.Errorf("中身のあるシートが %d 枚あります（1 枚のはず）", len(sheets))
	}
	return dataset.ParseTable(sheets[0].Rows, category)
}

// baselineDate は、today の年度の改定直前の日（前年度の 3 月 31 日）を返します。
func baselineDate(today time.Time) time.Time {
	return time.Date(source.FiscalYear(today), time.March, 31, 0, 0, 0, 0, source.JST)
}

// buildBaseline は前年度末の薬価データを作ります。
// 「3 月 31 日に実行したのと同じ結果」を作ればよいので、build を日付だけ変えて使います。
func buildBaseline(fetch source.Fetch, current dataset.Dataset, opt options) (dataset.Baseline, error) {
	opt.Today = baselineDate(opt.Today)
	opt.Logf("改定前の薬価（%s 時点）を作ります", opt.Today.Format(time.DateOnly))
	old, err := build(fetch, nil, opt)
	if err != nil {
		return dataset.Baseline{}, fmt.Errorf("改定前の薬価: %w", err)
	}
	return dataset.NewBaseline(opt.Today.Format(time.DateOnly), old, current)
}
