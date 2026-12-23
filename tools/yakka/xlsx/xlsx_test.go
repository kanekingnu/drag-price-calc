package xlsx_test

import (
	"reflect"
	"testing"

	"github.com/kanekingnu/drug-price-calc/tools/yakka/internal/xlsxtest"
	"github.com/kanekingnu/drug-price-calc/tools/yakka/xlsx"
)

func book(t *testing.T, sheet, shared string) []byte {
	return xlsxtest.Zip(t, map[string]string{
		"xl/workbook.xml":            `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" r:id="r1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="r1" Target="/xl/worksheets/s.xml"/></Relationships>`,
		"xl/worksheets/s.xml":        `<worksheet><sheetData>` + sheet + `</sheetData></worksheet>`,
		"xl/sharedStrings.xml":       `<sst>` + shared + `</sst>`,
	})
}

func TestRead(t *testing.T) {
	data := book(t,
		`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>10.1</v></c></row>`+
			`<row r="3"><c r="B3" t="s"><v>1</v></c><c t="inlineStr"><is><t>直接</t></is></c></row>`,
		// 1 つ目はふりがな付き、2 つ目は書式で分割された文字列
		`<si><t>薬価</t><rPh sb="0" eb="2"><t>ヤッカ</t></rPh></si><si><r><t>一部</t></r><r><t>太字</t></r></si>`)
	sheets, err := xlsx.Read(data)
	if err != nil {
		t.Fatal(err)
	}
	want := [][]string{{"薬価", "", "10.1"}, nil, {"", "一部太字", "直接"}}
	if len(sheets) != 1 || !reflect.DeepEqual(sheets[0].Rows, want) {
		t.Errorf("got %q, want %q", sheets, want)
	}
}

func TestReadErrors(t *testing.T) {
	cases := map[string][]byte{
		"HTML のエラーページ": []byte("<html>メンテナンス中</html>"),
		"文字列番号が範囲外":    book(t, `<row r="1"><c r="A1" t="s"><v>5</v></c></row>`, ""),
		"エラー値のセル":      book(t, `<row r="1"><c r="A1" t="e"><v>#REF!</v></c></row>`, ""),
		"行番号の逆行":       book(t, `<row r="2"/><row r="1"/>`, ""),
	}
	for name, data := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := xlsx.Read(data); err == nil {
				t.Error("エラーになるはず")
			}
		})
	}
}
