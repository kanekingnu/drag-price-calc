// Package xlsx は、薬価リストの変換に必要な範囲だけを扱う小さな .xlsx リーダーです。
//
// .xlsx の実体は XML を zip でまとめたものなので、標準ライブラリだけで読めます。
// 対応するのはセルの値だけで、書式・数式の再計算・日付の解釈は行いません。
package xlsx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"
)

// 展開後のサイズの上限。壊れたファイルや zip 爆弾でメモリを使い切らないためのもの。
const maxPartSize = 200 << 20

// Sheet は 1 枚のシート。Rows[行][列] で、空のセルは "" になります。
type Sheet struct {
	Name string
	Rows [][]string
}

type workbookXML struct {
	Sheets []struct {
		Name string `xml:"name,attr"`
		RID  string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
	} `xml:"sheets>sheet"`
}

type relsXML struct {
	Rels []struct {
		ID     string `xml:"Id,attr"`
		Target string `xml:"Target,attr"`
	} `xml:"Relationship"`
}

// richText は文字列要素。ふりがな（rPh）は意図的に読みません。
// 読むと「品名」に読み仮名が混ざってしまいます。
type richText struct {
	T    *string `xml:"t"`
	Runs []struct {
		T string `xml:"t"`
	} `xml:"r"`
}

func (r richText) String() string {
	if r.T != nil {
		return *r.T
	}
	var b strings.Builder
	for _, run := range r.Runs {
		b.WriteString(run.T)
	}
	return b.String()
}

type rowXML struct {
	Index int `xml:"r,attr"`
	Cells []struct {
		Ref    string   `xml:"r,attr"`
		Type   string   `xml:"t,attr"`
		Value  string   `xml:"v"`
		Inline richText `xml:"is"`
	} `xml:"c"`
}

// Read は全シートを、ブックに並んでいる順に返します。
func Read(data []byte) ([]Sheet, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("xlsx として開けません: %w", err)
	}
	files := make(map[string]*zip.File, len(zr.File))
	for _, f := range zr.File {
		files[f.Name] = f
	}

	var wb workbookXML
	if err := decodePart(files, "xl/workbook.xml", &wb); err != nil {
		return nil, err
	}
	var rels relsXML
	if err := decodePart(files, "xl/_rels/workbook.xml.rels", &rels); err != nil {
		return nil, err
	}
	targets := make(map[string]string, len(rels.Rels))
	for _, r := range rels.Rels {
		if strings.HasPrefix(r.Target, "/") {
			targets[r.ID] = strings.TrimPrefix(r.Target, "/")
		} else {
			targets[r.ID] = path.Join("xl", r.Target)
		}
	}

	var shared struct {
		Items []richText `xml:"si"`
	}
	if _, ok := files["xl/sharedStrings.xml"]; ok {
		if err := decodePart(files, "xl/sharedStrings.xml", &shared); err != nil {
			return nil, err
		}
	}
	texts := make([]string, len(shared.Items))
	for i, item := range shared.Items {
		texts[i] = item.String()
	}

	sheets := make([]Sheet, 0, len(wb.Sheets))
	for _, s := range wb.Sheets {
		rows, err := readSheet(files, targets[s.RID], texts)
		if err != nil {
			return nil, fmt.Errorf("シート %q: %w", s.Name, err)
		}
		sheets = append(sheets, Sheet{Name: s.Name, Rows: rows})
	}
	if len(sheets) == 0 {
		return nil, errors.New("シートがありません")
	}
	return sheets, nil
}

func openPart(files map[string]*zip.File, name string) (io.ReadCloser, error) {
	f, ok := files[name]
	if !ok {
		return nil, fmt.Errorf("%s がありません", name)
	}
	if f.UncompressedSize64 > maxPartSize {
		return nil, fmt.Errorf("%s が大きすぎます", name)
	}
	return f.Open()
}

func decodePart(files map[string]*zip.File, name string, v any) error {
	rc, err := openPart(files, name)
	if err != nil {
		return err
	}
	defer rc.Close()
	if err := xml.NewDecoder(io.LimitReader(rc, maxPartSize)).Decode(v); err != nil {
		return fmt.Errorf("%s を読めません: %w", name, err)
	}
	return nil
}

func readSheet(files map[string]*zip.File, name string, texts []string) ([][]string, error) {
	rc, err := openPart(files, name)
	if err != nil {
		return nil, err
	}
	defer rc.Close()

	var rows [][]string
	dec := xml.NewDecoder(io.LimitReader(rc, maxPartSize))
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			return rows, nil
		}
		if err != nil {
			return nil, err
		}
		start, ok := tok.(xml.StartElement)
		if !ok || start.Name.Local != "row" {
			continue
		}
		var raw rowXML
		if err := dec.DecodeElement(&raw, &start); err != nil {
			return nil, err
		}
		// 行番号と列番号は省略できる仕様なので、省略時は直前の続きとみなす。
		index := raw.Index
		if index == 0 {
			index = len(rows) + 1
		}
		if index <= len(rows) || index > 1<<20 {
			return nil, fmt.Errorf("行番号 %d が不正です", index)
		}
		for len(rows) < index-1 {
			rows = append(rows, nil)
		}
		var cells []string
		for _, c := range raw.Cells {
			col := len(cells)
			if c.Ref != "" {
				if col, err = columnIndex(c.Ref); err != nil {
					return nil, err
				}
			}
			for len(cells) <= col {
				cells = append(cells, "")
			}
			switch c.Type {
			case "s":
				i, err := strconv.Atoi(c.Value)
				if err != nil || i < 0 || i >= len(texts) {
					return nil, fmt.Errorf("セル %s の文字列番号 %q が不正です", c.Ref, c.Value)
				}
				cells[col] = texts[i]
			case "inlineStr":
				cells[col] = c.Inline.String()
			case "e":
				return nil, fmt.Errorf("セル %s がエラー値 %s です", c.Ref, c.Value)
			default:
				cells[col] = c.Value
			}
		}
		rows = append(rows, cells)
	}
}

// columnIndex は "AB12" のような参照から、0 始まりの列番号を求めます。
func columnIndex(ref string) (int, error) {
	n := 0
	for _, r := range ref {
		if r < 'A' || r > 'Z' {
			break
		}
		n = n*26 + int(r-'A') + 1
	}
	if n == 0 || n > 16384 {
		return 0, fmt.Errorf("セル参照 %q が不正です", ref)
	}
	return n - 1, nil
}
