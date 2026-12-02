import { describe, expect, it } from "vitest";
import { extractLines, formatLines } from "#commitlint-rules/body-punctuation/extract-markdown";

describe("extractLines", () => {
  it("マスク対象を含まない行は原典の表記と判定用の表記が一致します。", () => {
    const body = `1行目です、
2行目です。`;
    expect(extractLines(body)).toStrictEqual([
      { source: "1行目です、", masked: "1行目です、" },
      { source: "2行目です。", masked: "2行目です。" },
    ]);
  });

  it("インラインコードは判定用の表記だけマスクします。", () => {
    expect(extractLines("`fn(a, b)`を呼び出す。")).toStrictEqual([
      { source: "`fn(a, b)`を呼び出す。", masked: "`xxxxxxxx`を呼び出す。" },
    ]);
  });

  it("Markdownリンク記法は原典の表記にURLまで残します。", () => {
    expect(extractLines("[Hello, world](https://example.com/)を参照。")).toStrictEqual([
      {
        source: "[Hello, world](https://example.com/)を参照。",
        masked: "`xxxxxxxxxxxx`を参照。",
      },
    ]);
  });

  it("参照リンク記法は原典の表記に参照ラベルまで残します。", () => {
    const body = `[Hello, world][ref]を参照。

[ref]: https://example.com/`;
    expect(extractLines(body)).toStrictEqual([
      { source: "[Hello, world][ref]を参照。", masked: "`xxxxxxxxxxxx`を参照。" },
    ]);
  });

  it("素のURLは原典の表記にそのまま残します。", () => {
    const url = "https://example.com/a,b";
    expect(extractLines(`${url} を参照。`)).toStrictEqual([
      { source: `${url} を参照。`, masked: `\`${"x".repeat(url.length)}\` を参照。` },
    ]);
  });

  it("画像は原典の表記に記法をそのまま残します。", () => {
    expect(extractLines("![代替, テキスト](https://example.com/a.png)を貼る。")).toStrictEqual([
      {
        source: "![代替, テキスト](https://example.com/a.png)を貼る。",
        masked: "`xxxxxxxx`を貼る。",
      },
    ]);
  });

  it("サロゲートペアの後ろにあるインラインコードも正しい位置で切り出します。", () => {
    expect(extractLines("🎉を祝う`a, b`です。")).toStrictEqual([
      { source: "🎉を祝う`a, b`です。", masked: "🎉を祝う`xxxx`です。" },
    ]);
  });

  it("段落ではないブロックの後ろにある段落も正しい位置で切り出します。", () => {
    const body = `\`\`\`
code, block.
\`\`\`

- リスト、項目。

二段落目の\`x.y\`です。`;
    expect(extractLines(body)).toStrictEqual([
      { source: "二段落目の`x.y`です。", masked: "二段落目の`xxx`です。" },
    ]);
  });

  it("複数行にまたがるインラインコードは改行を空白にして1行にまとめます。", () => {
    const body = `\`foo
bar\`を使う。
次の行です。`;
    expect(extractLines(body)).toStrictEqual([
      { source: "`foo bar`を使う。", masked: "`xxxxxxx`を使う。" },
      { source: "次の行です。", masked: "次の行です。" },
    ]);
  });

  it("強調の中にあるインラインコードも原典の表記を残します。", () => {
    expect(extractLines("**`a, b`を使う**。")).toStrictEqual([
      { source: "`a, b`を使う。", masked: "`xxxx`を使う。" },
    ]);
  });
});

describe("formatLines", () => {
  it("原典の表記を` / `で結合します。", () => {
    expect(
      formatLines([
        { source: "`a, b`です", masked: "`xxxx`です" },
        { source: "次の行", masked: "次の行" },
      ]),
    ).toBe("`a, b`です / 次の行");
  });
});
