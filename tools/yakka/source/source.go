// Package source は、厚生労働省のページから薬価リストの Excel を探します。
//
// ファイル名は更新のたびに、ページの URL は年度ごとに変わるため、
// どちらも固定せず「医療保険が適用される医薬品について」のページからたどります。
package source

import (
	"errors"
	"fmt"
	"html"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// IndexURL は、各年度の薬価リストへのリンクが載っているページです。
const IndexURL = "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000078916.html"

// JST は日本時間。適用日は日本の日付で判断します。
var JST = time.FixedZone("JST", 9*60*60)

// ErrNotFound は、ページが存在しない（404）ことを表します。
var ErrNotFound = errors.New("ページがありません")

// Fetch は URL の内容を取得します。存在しない場合は ErrNotFound を返します。
type Fetch func(url string) ([]byte, error)

// Page は 1 年度分の薬価リストのページです。
type Page struct {
	URL   string
	Start time.Time // URL に含まれる日付（その年度の改定日）
	// Applied は一覧ページに書かれた「令和○年○月○日適用」の日付。読めなければゼロ値。
	Applied time.Time
}

// File は Excel ファイルへのリンクです。
type File struct {
	Number int // 1:内用薬 2:注射薬 3:外用薬 4:歯科用薬剤
	URL    string
	Date   time.Time // ファイル名に含まれる日付
}

var (
	anchorRe  = regexp.MustCompile(`(?is)<a\s[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>`)
	hrefRe    = regexp.MustCompile(`(?i)href\s*=\s*["']([^"']+)["']`)
	tagRe     = regexp.MustCompile(`(?s)<[^>]*>`)
	pagePath  = regexp.MustCompile(`^/topics/\d{4}/\d{2}/tp(\d{8})-01\.html$`)
	filePath  = regexp.MustCompile(`/tp(\d{8})-01_0([1-4])\.xlsx$`)
	appliedRe = regexp.MustCompile(`令和(\d+|元)年(\d+)月(\d+)日適用`)
)

// PageURL は、これまでの命名規則から推測した年度ページの URL です。
func PageURL(fiscalYear int) string {
	return fmt.Sprintf("https://www.mhlw.go.jp/topics/%[1]d/04/tp%[1]d0401-01.html", fiscalYear)
}

// FiscalYear は t の属する年度を返します（4 月始まり）。
func FiscalYear(t time.Time) int {
	if t.Month() < time.April {
		return t.Year() - 1
	}
	return t.Year()
}

// FindPage は、today の時点で使うべき年度のページを返します。
//
// 一覧ページのリンクを優先し、まだ載っていなければ命名規則から推測した URL も試します。
// 今年度のページがどちらでも見つからなければエラーです。古い年度のデータを
// 最新として出し続けないよう、黙って前年度のページには戻りません。
func FindPage(fetch Fetch, today time.Time) (Page, error) {
	body, err := fetch(IndexURL)
	if err != nil {
		return Page{}, fmt.Errorf("一覧ページを取得できません: %w", err)
	}
	yearStart := time.Date(FiscalYear(today), time.April, 1, 0, 0, 0, 0, JST)

	var best Page
	for _, p := range ParseIndex(string(body)) {
		if !p.Start.After(today) && !p.Start.Before(yearStart) && p.Start.After(best.Start) {
			best = p
		}
	}
	if best.URL != "" {
		return best, nil
	}

	guess := PageURL(yearStart.Year())
	if _, err := fetch(guess); err != nil {
		return Page{}, fmt.Errorf("%d年度の薬価リストのページが見つかりません（一覧に記載なし、%s: %w）", yearStart.Year(), guess, err)
	}
	return Page{URL: guess, Start: yearStart}, nil
}

// ParseIndex は一覧ページから、薬価リストのページへのリンクをすべて取り出します。
func ParseIndex(body string) []Page {
	var pages []Page
	for _, m := range anchorRe.FindAllStringSubmatch(body, -1) {
		u, ok := resolve(IndexURL, m[1])
		if !ok {
			continue
		}
		pm := pagePath.FindStringSubmatch(u.Path)
		if pm == nil {
			continue
		}
		start, err := time.ParseInLocation("20060102", pm[1], JST)
		if err != nil {
			continue
		}
		text := tagRe.ReplaceAllString(m[2], "")
		pages = append(pages, Page{URL: u.String(), Start: start, Applied: parseApplied(text)})
	}
	return pages
}

// ParseFiles は年度ページから、1〜4 の Excel へのリンクを取り出します。
//
// ページは Shift_JIS ですが、見るのは href の中の ASCII 文字だけなので変換は不要です。
func ParseFiles(pageURL string, body []byte) []File {
	var files []File
	for _, m := range hrefRe.FindAllSubmatch(body, -1) {
		u, ok := resolve(pageURL, string(m[1]))
		if !ok {
			continue
		}
		fm := filePath.FindStringSubmatch(u.Path)
		if fm == nil {
			continue
		}
		date, err := time.ParseInLocation("20060102", fm[1], JST)
		if err != nil {
			continue
		}
		number, _ := strconv.Atoi(fm[2])
		f := File{Number: number, URL: u.String(), Date: date}
		if !slices.Contains(files, f) {
			files = append(files, f)
		}
	}
	return files
}

// Select は、区分 number のファイルのうち today までに適用済みの最新のものを返します。
//
// found は区分のリンクが 1 つでもあったか、ok は使えるものがあったかを表します。
// 適用日が未来のものしかなければ found=true, ok=false です。
func Select(files []File, number int, today time.Time) (f File, found, ok bool) {
	for _, c := range files {
		if c.Number != number {
			continue
		}
		found = true
		if !c.Date.After(today) && (!ok || c.Date.After(f.Date)) {
			f, ok = c, true
		}
	}
	return f, found, ok
}

// resolve はリンクを絶対 URL にし、厚労省サイトの https だけを通します。
func resolve(base, href string) (*url.URL, bool) {
	b, err := url.Parse(base)
	if err != nil {
		return nil, false
	}
	u, err := b.Parse(html.UnescapeString(strings.TrimSpace(href)))
	if err != nil {
		return nil, false
	}
	if u.Scheme == "http" {
		u.Scheme = "https"
	}
	u.Fragment = ""
	return u, u.Scheme == "https" && u.Host == "www.mhlw.go.jp"
}

func parseApplied(text string) time.Time {
	text = strings.Map(func(r rune) rune {
		if r >= '０' && r <= '９' {
			return r - '０' + '0'
		}
		return r
	}, text)
	m := appliedRe.FindStringSubmatch(text)
	if m == nil {
		return time.Time{}
	}
	year := 1
	if m[1] != "元" {
		year, _ = strconv.Atoi(m[1])
	}
	month, _ := strconv.Atoi(m[2])
	day, _ := strconv.Atoi(m[3])
	return time.Date(2018+year, time.Month(month), day, 0, 0, 0, 0, JST)
}
