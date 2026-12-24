// yakka は、厚生労働省の薬価基準収載品目リストを取得し、検査して JSON に変換します。
//
//	go run . -out ../../public/data/yakka.json -baseline ../../public/data/baseline.json
//
// 異常があれば何も書き換えず、終了コード 1 で終わります。
package main

import (
	"bytes"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"time"

	"github.com/kanekingnu/drug-price-calc/tools/yakka/dataset"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/source"
)

const maxDownload = 50 << 20

func main() {
	log.SetFlags(0)
	out := flag.String("out", "", "書き出す JSON のパス（既にあれば、公開中のデータとして比較に使う）")
	baseline := flag.String("baseline", "", "改定前（前年度末）の薬価の JSON のパス。その年度のものが既にあれば作り直さない")
	date := flag.String("date", "", "基準日 YYYY-MM-DD（省略時は日本時間の今日）")
	allow := flag.Bool("allow-large-change", false, "公開中のデータとの差が大きくても止めない")
	dir := flag.String("from-dir", "", "ネットワークの代わりに、保存済みファイルのあるディレクトリから読む")
	flag.Parse()
	if *out == "" {
		log.Fatal("-out を指定してください")
	}
	if err := run(*out, *baseline, *date, *dir, *allow); err != nil {
		log.Fatalf("エラー: %v", err)
	}
}

func run(out, baselineOut, date, dir string, allow bool) error {
	today := time.Now().In(source.JST)
	if date != "" {
		var err error
		if today, err = time.ParseInLocation(time.DateOnly, date, source.JST); err != nil {
			return err
		}
	}

	var prev *dataset.Dataset
	current, err := os.ReadFile(out)
	switch {
	case err == nil:
		ds, err := dataset.Decode(current)
		if err != nil {
			return fmt.Errorf("公開中のデータを読めません: %w", err)
		}
		if err := ds.CheckIntegrity(); err != nil {
			return fmt.Errorf("公開中のデータが壊れています: %w", err)
		}
		prev = &ds
	case !errors.Is(err, fs.ErrNotExist):
		return err
	}

	fetch := httpFetch(&http.Client{Timeout: 60 * time.Second}, 5*time.Second)
	if dir != "" {
		fetch = dirFetch(dir)
	}
	opt := options{Today: today, AllowLargeChange: allow, Logf: log.Printf}
	next, err := build(fetch, prev, opt)
	if err != nil {
		return err
	}
	encoded, err := next.Encode()
	if err != nil {
		return err
	}

	// 両方がそろってから書く。片方だけ新しい年度になると、比較の結果が狂う。
	var encodedBaseline []byte
	if baselineOut != "" && !hasBaseline(baselineOut, today) {
		b, err := buildBaseline(fetch, next, opt)
		if err != nil {
			return err
		}
		if encodedBaseline, err = b.Encode(); err != nil {
			return err
		}
		log.Printf("改定前の薬価: %d 件", len(b.Prices))
	}

	if bytes.Equal(encoded, current) && encodedBaseline == nil {
		log.Print("変更はありません")
		return nil
	}
	if err := writeFile(out, encoded); err != nil {
		return err
	}
	if encodedBaseline != nil {
		if err := writeFile(baselineOut, encodedBaseline); err != nil {
			return err
		}
	}
	log.Printf("更新しました: %d 件", len(next.Drugs))
	return nil
}

// hasBaseline は、today の年度に合う改定前の薬価が既にあるかを返します。
// 読めないものは作り直せばよいので、ないものとして扱います。
func hasBaseline(name string, today time.Time) bool {
	data, err := os.ReadFile(name)
	if err != nil {
		return false
	}
	b, err := dataset.DecodeBaseline(data)
	return err == nil && b.AsOf == baselineDate(today).Format(time.DateOnly)
}

// writeFile は別名で書いてから置き換えます。途中で落ちても、壊れたファイルを残しません。
func writeFile(name string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(name), 0o755); err != nil {
		return err
	}
	tmp := name + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, name)
}

// httpFetch は一時的な失敗に限り 3 回まで試します。404 はすぐに ErrNotFound を返します。
func httpFetch(client *http.Client, wait time.Duration) source.Fetch {
	return func(url string) ([]byte, error) {
		var last error
		for attempt := range 3 {
			if attempt > 0 {
				time.Sleep(wait * time.Duration(attempt))
			}
			body, status, err := get(client, url)
			switch {
			case err != nil:
				last = err
			case status == http.StatusOK:
				return body, nil
			case status == http.StatusNotFound:
				return nil, source.ErrNotFound
			case status >= 500 || status == http.StatusTooManyRequests:
				last = fmt.Errorf("%s: HTTP %d", url, status)
			default:
				return nil, fmt.Errorf("%s: HTTP %d", url, status)
			}
		}
		return nil, last
	}
}

func get(client *http.Client, url string) ([]byte, int, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", "drug-price-calc (+https://github.com/kanekingnu)")
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, maxDownload+1))
	if err != nil {
		return nil, 0, err
	}
	if len(body) > maxDownload {
		return nil, 0, fmt.Errorf("%s: 大きすぎます", url)
	}
	return body, res.StatusCode, nil
}

// dirFetch は URL の末尾のファイル名で、手元に保存したファイルを読みます。
func dirFetch(dir string) source.Fetch {
	return func(raw string) ([]byte, error) {
		u, err := url.Parse(raw)
		if err != nil {
			return nil, err
		}
		b, err := os.ReadFile(filepath.Join(dir, path.Base(u.Path)))
		if errors.Is(err, fs.ErrNotExist) {
			return nil, source.ErrNotFound
		}
		return b, err
	}
}
