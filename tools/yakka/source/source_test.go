package source

import (
	"errors"
	"testing"
	"time"
)

func day(s string) time.Time {
	t, err := time.ParseInLocation(time.DateOnly, s, JST)
	if err != nil {
		panic(err)
	}
	return t
}

const indexHTML = `
<li><a href="https://www.mhlw.go.jp/topics/2027/04/tp20270401-01.html">薬価基準収載品目リストについて（令和９年４月1日適用）</a></li>
<li><a class="x" href="/topics/2026/04/tp20260401-01.html">薬価基準収載品目リストについて（令和８年12月15日適用）</a></li>
<li><a href="https://example.com/topics/2026/04/tp20260402-01.html">別サイト</a></li>
<li><a href="/topics/2026/04/tp20260401-02.html">別のページ</a></li>`

func fakeFetch(pages map[string]string) Fetch {
	return func(url string) ([]byte, error) {
		if b, ok := pages[url]; ok {
			return []byte(b), nil
		}
		return nil, ErrNotFound
	}
}

func TestFindPage(t *testing.T) {
	fetch := fakeFetch(map[string]string{IndexURL: indexHTML})
	cases := []struct{ today, url, applied string }{
		{"2026-12-24", PageURL(2026), "2026-12-15"},
		// 3 月中に新年度のページが載っても、当日までは使わない
		{"2027-03-31", PageURL(2026), "2026-12-15"},
		{"2027-04-01", PageURL(2027), "2027-04-01"},
	}
	for _, c := range cases {
		p, err := FindPage(fetch, day(c.today))
		if err != nil {
			t.Fatal(err)
		}
		if p.URL != c.url || !p.Applied.Equal(day(c.applied)) {
			t.Errorf("%s: got %+v", c.today, p)
		}
	}
}

func TestFindPageNewFiscalYear(t *testing.T) {
	old := `<a href="/topics/2026/04/tp20260401-01.html">薬価基準収載品目リスト</a>`

	t.Run("一覧に未掲載でも推測した URL で見つける", func(t *testing.T) {
		fetch := fakeFetch(map[string]string{IndexURL: old, PageURL(2027): "ok"})
		p, err := FindPage(fetch, day("2027-04-01"))
		if err != nil || p.URL != PageURL(2027) {
			t.Errorf("got %+v, %v", p, err)
		}
	})
	t.Run("前年度のページには黙って戻らない", func(t *testing.T) {
		_, err := FindPage(fakeFetch(map[string]string{IndexURL: old}), day("2027-04-01"))
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("got %v", err)
		}
	})
}

func TestParseFilesAndSelect(t *testing.T) {
	body := []byte("\x96\xf2<a href=\"/topics/2026/04/xls/tp20261215-01_01.xlsx\">Excel</a>" +
		`<a href="xls/tp20261204-01_01.xlsx">Excel</a>
		<a href='/topics/2026/04/xls/tp20270115-01_02.xlsx'>Excel</a>
		<a href="/topics/2026/04/dl/tp20261215-01_01.pdf">PDF</a>
		<a href="/topics/2026/04/xls/tp20261215-01_05.xlsx">その他</a>`)
	files := ParseFiles(PageURL(2026), body)
	if len(files) != 3 {
		t.Fatalf("got %d files: %+v", len(files), files)
	}

	f, found, ok := Select(files, 1, day("2026-12-24"))
	if !found || !ok || f.URL != "https://www.mhlw.go.jp/topics/2026/04/xls/tp20261215-01_01.xlsx" {
		t.Errorf("最新のファイルを選ぶはず: %+v", f)
	}
	if f, _, _ := Select(files, 1, day("2026-12-14")); !f.Date.Equal(day("2026-12-04")) {
		t.Errorf("適用日前は 1 つ前のファイルを選ぶはず: %+v", f)
	}
	if _, found, ok := Select(files, 2, day("2027-01-14")); !found || ok {
		t.Error("適用日が未来のファイルしかなければ ok=false のはず")
	}
	if _, _, ok := Select(files, 2, day("2027-01-15")); !ok {
		t.Error("適用日当日から使えるはず")
	}
	if _, found, _ := Select(files, 4, day("2026-12-24")); found {
		t.Error("リンクがない区分は found=false のはず")
	}
}

func TestParseApplied(t *testing.T) {
	for in, want := range map[string]string{
		"（令和８年12月15日適用）": "2026-12-15",
		"（令和8年3月18日適用）":  "2026-03-18",
		"（令和元年10月1日適用）":  "2019-10-01",
	} {
		if got := parseApplied(in); !got.Equal(day(want)) {
			t.Errorf("%s: got %v", in, got)
		}
	}
	if got := parseApplied("（令和８年３月31日まで）"); !got.IsZero() {
		t.Errorf("got %v", got)
	}
}
