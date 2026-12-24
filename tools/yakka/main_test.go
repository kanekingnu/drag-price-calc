package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kanekingnu/drug-price-calc/tools/yakka/dataset"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/internal/xlsxtest"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/source"
)

// site は厚労省サイトの代わりになる、URL と内容の対応表です。
type site map[string][]byte

func (s site) fetch(url string) ([]byte, error) {
	if b, ok := s[url]; ok {
		return b, nil
	}
	return nil, source.ErrNotFound
}

func (s site) index(applied string) {
	s[source.IndexURL] = fmt.Appendf(nil, `<a href="%s">薬価基準収載品目リスト（%s適用）</a>`, source.PageURL(2026), applied)
}

// lists は 4 区分のファイルを、それぞれ指定した日付の名前で置きます。
func (s site) lists(t *testing.T, price string, dates ...string) {
	var links strings.Builder
	for i, date := range dates {
		p := fmt.Sprintf("/topics/2026/04/xls/tp%s-01_%02d.xlsx", date, i+1)
		fmt.Fprintf(&links, `<a href="%s">Excel</a>`, p)
		s["https://www.mhlw.go.jp"+p] = xlsxtest.Build(t, [][]any{
			{"区分", "薬価基準収載医薬品コード", "成分名", "規格", nil, "品名", "メーカー名", "薬価", "経過措置による使用期限"},
			{dataset.Categories[i], fmt.Sprintf("%07dF1019", i), "成分", "１錠", "局", "薬" + date, nil, xlsxtest.N(price)},
		})
	}
	s[source.PageURL(2026)] = []byte(links.String())
}

func opts(t *testing.T, today string) options {
	d, err := time.ParseInLocation(time.DateOnly, today, source.JST)
	if err != nil {
		t.Fatal(err)
	}
	return options{Today: d, Logf: t.Logf}
}

func TestBuild(t *testing.T) {
	s := site{}
	s.index("令和8年12月15日")
	s.lists(t, "10.1", "20261215", "20261215", "20261204", "20260401")
	ds, err := build(s.fetch, nil, opts(t, "2026-12-24"))
	if err != nil {
		t.Fatal(err)
	}
	if len(ds.Drugs) != 4 || ds.Drugs[0].PriceSen != 1010 || ds.Sources[2].EffectiveDate != "2026-12-04" {
		t.Errorf("got %+v", ds)
	}
}

func TestBuildKeepsPublishedDataUntilEffectiveDate(t *testing.T) {
	s := site{}
	s.index("令和8年12月15日")
	s.lists(t, "10", "20261215", "20261215", "20261204", "20260401")
	prev, err := build(s.fetch, nil, opts(t, "2026-12-24"))
	if err != nil {
		t.Fatal(err)
	}

	// 内用薬だけが、1 月 15 日適用のファイルに差し替わった
	s.lists(t, "12", "20270115", "20261215", "20261204", "20260401")
	before, err := build(s.fetch, &prev, opts(t, "2027-01-14"))
	if err != nil {
		t.Fatal(err)
	}
	if before.Drugs[0].PriceSen != 1000 || before.Sources[0] != prev.Sources[0] {
		t.Errorf("前日までは公開中のデータのままのはず: %+v", before.Drugs[0])
	}
	after, err := build(s.fetch, &prev, opts(t, "2027-01-15"))
	if err != nil {
		t.Fatal(err)
	}
	if after.Drugs[0].PriceSen != 1200 || after.Sources[0].EffectiveDate != "2027-01-15" {
		t.Errorf("当日に切り替わるはず: %+v", after.Drugs[0])
	}

	// ファイル名の日付が過ぎていても、ページの適用日が未来なら待つ
	s.index("令和9年1月20日")
	waiting, err := build(s.fetch, &prev, opts(t, "2027-01-16"))
	if err != nil {
		t.Fatal(err)
	}
	if waiting.Drugs[0].PriceSen != 1000 {
		t.Errorf("ページの適用日まで待つはず: %+v", waiting.Drugs[0])
	}
}

func TestBuildBaseline(t *testing.T) {
	if got := baselineDate(opts(t, "2027-03-31").Today).Format(time.DateOnly); got != "2026-03-31" {
		t.Errorf("3 月末はまだ今年度: %s", got)
	}
	if got := baselineDate(opts(t, "2027-04-01").Today).Format(time.DateOnly); got != "2027-03-31" {
		t.Errorf("4 月 1 日から新年度: %s", got)
	}

	// 2027 年度に入ったあと、2026 年度のページから 3 月 31 日時点の薬価を作る
	s := site{}
	s.index("令和9年3月18日")
	s.lists(t, "12", "20270318", "20270318", "20261204", "20260401")
	current, err := build(s.fetch, nil, opts(t, "2027-03-31"))
	if err != nil {
		t.Fatal(err)
	}
	current.Drugs[0].PriceSen = 1000
	b, err := buildBaseline(s.fetch, current, opts(t, "2027-06-01"))
	if err != nil {
		t.Fatal(err)
	}
	if b.AsOf != "2027-03-31" || len(b.Prices) != 4 || b.Prices[0].Sen != 1200 {
		t.Errorf("got %+v", b)
	}
}

func TestBuildStopsOnAnomaly(t *testing.T) {
	s := site{}
	s.index("令和8年12月15日")
	s.lists(t, "10", "20261215", "20261215", "20261204", "20260401")
	prev, err := build(s.fetch, nil, opts(t, "2026-12-24"))
	if err != nil {
		t.Fatal(err)
	}
	s.lists(t, "1000", "20261215", "20261215", "20261204", "20260401")
	o := opts(t, "2026-12-24")
	if _, err := build(s.fetch, &prev, o); err == nil {
		t.Error("全品目が 100 倍ならエラーのはず")
	}
	o.AllowLargeChange = true
	if _, err := build(s.fetch, &prev, o); err != nil {
		t.Errorf("許可すれば通るはず: %v", err)
	}

	s.lists(t, "10", "20261215", "20261215", "20261204") // 歯科用薬剤のリンクが消えた
	if _, err := build(s.fetch, &prev, o); err == nil || !strings.Contains(err.Error(), "歯科用薬剤") {
		t.Errorf("区分が欠けたら、許可していてもエラーのはず: %v", err)
	}
}

func TestRunLeavesFileUntouchedOnError(t *testing.T) {
	out := filepath.Join(t.TempDir(), "yakka.json")
	ds := dataset.Dataset{Version: dataset.SchemaVersion}
	for i, c := range dataset.Categories {
		ds.Sources = append(ds.Sources, dataset.Source{Category: c, Count: 1})
		ds.Drugs = append(ds.Drugs, dataset.Drug{Code: fmt.Sprint(i), Category: i})
	}
	b, err := ds.Encode()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(out, b, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := run(out, "", "2026-12-24", t.TempDir(), false); err == nil {
		t.Fatal("取得元が空ならエラーのはず")
	}
	after, err := os.ReadFile(out)
	if err != nil || string(after) != string(b) {
		t.Errorf("公開中のデータが変わっています: %v", err)
	}
}

func TestHTTPFetch(t *testing.T) {
	calls := map[string]int{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls[r.URL.Path]++
		switch {
		case r.URL.Path == "/flaky" && calls[r.URL.Path] < 3, r.URL.Path == "/down":
			w.WriteHeader(http.StatusServiceUnavailable)
		case r.URL.Path == "/missing":
			w.WriteHeader(http.StatusNotFound)
		default:
			fmt.Fprint(w, "ok")
		}
	}))
	defer srv.Close()
	fetch := httpFetch(srv.Client(), 0)

	if b, err := fetch(srv.URL + "/flaky"); err != nil || string(b) != "ok" {
		t.Errorf("一時的な失敗は再試行するはず: %q, %v", b, err)
	}
	if _, err := fetch(srv.URL + "/down"); err == nil || calls["/down"] != 3 {
		t.Errorf("3 回で諦めるはず: %d 回, %v", calls["/down"], err)
	}
	if _, err := fetch(srv.URL + "/missing"); err != source.ErrNotFound || calls["/missing"] != 1 {
		t.Errorf("404 は再試行しないはず: %d 回, %v", calls["/missing"], err)
	}
}
