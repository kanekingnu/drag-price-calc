// Package xlsxtest は、テスト用の小さな .xlsx を組み立てます。
// 実物の Excel をリポジトリに置かずに、列の入れ替えや壊れた行を試すためのものです。
package xlsxtest

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"
	"testing"
)

const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

// Build は rows を 1 枚のシートに持つ .xlsx を返します。セルは文字列か数値（そのまま書く N 型）です。
func Build(t testing.TB, rows [][]any) []byte {
	t.Helper()
	var sheet, shared strings.Builder
	count := 0
	for i, row := range rows {
		fmt.Fprintf(&sheet, `<row r="%d">`, i+1)
		for j, cell := range row {
			ref := fmt.Sprintf("%c%d", 'A'+j, i+1)
			switch v := cell.(type) {
			case nil:
			case N:
				fmt.Fprintf(&sheet, `<c r="%s"><v>%s</v></c>`, ref, v)
			case string:
				fmt.Fprintf(&sheet, `<c r="%s" t="s"><v>%d</v></c>`, ref, count)
				shared.WriteString("<si><t>")
				_ = xml.EscapeText(&shared, []byte(v))
				shared.WriteString("</t></si>")
				count++
			default:
				t.Fatalf("未対応のセル %T", cell)
			}
		}
		sheet.WriteString("</row>")
	}
	return Zip(t, map[string]string{
		"xl/workbook.xml":            `<workbook xmlns:r="` + relNS + `"><sheets><sheet name="ＨＰ用" r:id="rId1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
		"xl/worksheets/sheet1.xml":   `<worksheet><sheetData>` + sheet.String() + `</sheetData></worksheet>`,
		"xl/sharedStrings.xml":       `<sst>` + shared.String() + `</sst>`,
	})
}

// N は数値セル。Excel が書いたとおりの文字列を指定します。
type N string

// Zip は名前と中身の組から zip を作ります。
func Zip(t testing.TB, parts map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range parts {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
