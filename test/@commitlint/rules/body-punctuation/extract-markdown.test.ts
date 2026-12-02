import { describe, expect, it } from "vitest";
import { buildCommit, parseCommit } from "../build-commit";
import { extractLines, formatLines } from "#commitlint-rules/body-punctuation/extract-markdown";

describe("extractLines", () => {
  it("bodyがnullなら行を返しません。", () => {
    expect(extractLines(buildCommit(null))).toStrictEqual([]);
  });

  it("bodyが空文字なら行を返しません。", () => {
    expect(extractLines(buildCommit(""))).toStrictEqual([]);
  });

  it("マスク対象を含まない行は原典の表記と判定用の表記が一致します。", () => {
    const body = `1行目です、
2行目です。`;
    expect(extractLines(buildCommit(body))).toStrictEqual([
      { source: "1行目です、", masked: "1行目です、", lineNumber: undefined },
      { source: "2行目です。", masked: "2行目です。", lineNumber: undefined },
    ]);
  });

  it("インラインコードは判定用の表記だけマスクします。", () => {
    expect(extractLines(buildCommit("`fn(a, b)`を呼び出す。"))).toStrictEqual([
      { source: "`fn(a, b)`を呼び出す。", masked: "`xxxxxxxx`を呼び出す。", lineNumber: undefined },
    ]);
  });

  it("Markdownリンク記法は原典の表記にURLまで残します。", () => {
    const body = "[Hello, world](https://example.com/)を参照。";
    expect(extractLines(buildCommit(body))).toStrictEqual([
      { source: body, masked: "`xxxxxxxxxxxx`を参照。", lineNumber: undefined },
    ]);
  });

  it("参照リンク記法は原典の表記に参照ラベルまで残します。", () => {
    const body = `[Hello, world][ref]を参照。

[ref]: https://example.com/`;
    expect(extractLines(buildCommit(body))).toStrictEqual([
      {
        source: "[Hello, world][ref]を参照。",
        masked: "`xxxxxxxxxxxx`を参照。",
        lineNumber: undefined,
      },
    ]);
  });

  it("素のURLは原典の表記にそのまま残します。", () => {
    const url = "https://example.com/a,b";
    expect(extractLines(buildCommit(`${url} を参照。`))).toStrictEqual([
      {
        source: `${url} を参照。`,
        masked: `\`${"x".repeat(url.length)}\` を参照。`,
        lineNumber: undefined,
      },
    ]);
  });

  it("画像は原典の表記に記法をそのまま残します。", () => {
    const body = "![代替, テキスト](https://example.com/a.png)を貼る。";
    expect(extractLines(buildCommit(body))).toStrictEqual([
      { source: body, masked: "`xxxxxxxx`を貼る。", lineNumber: undefined },
    ]);
  });

  it("サロゲートペアの後ろにあるインラインコードも正しい位置で切り出します。", () => {
    expect(extractLines(buildCommit("🎉を祝う`a, b`です。"))).toStrictEqual([
      { source: "🎉を祝う`a, b`です。", masked: "🎉を祝う`xxxx`です。", lineNumber: undefined },
    ]);
  });

  it("段落ではないブロックの後ろにある段落も正しい位置で切り出します。", () => {
    const body = `\`\`\`
code, block.
\`\`\`

- リスト、項目。

二段落目の\`x.y\`です。`;
    expect(extractLines(buildCommit(body))).toStrictEqual([
      { source: "二段落目の`x.y`です。", masked: "二段落目の`xxx`です。", lineNumber: undefined },
    ]);
  });

  it("複数行にまたがるインラインコードは改行を空白にして1行にまとめます。", () => {
    const body = `\`foo
bar\`を使う。
次の行です。`;
    expect(extractLines(buildCommit(body))).toStrictEqual([
      { source: "`foo bar`を使う。", masked: "`xxxxxxx`を使う。", lineNumber: undefined },
      { source: "次の行です。", masked: "次の行です。", lineNumber: undefined },
    ]);
  });

  it("強調の中にあるインラインコードも原典の表記を残します。", () => {
    expect(extractLines(buildCommit("**`a, b`を使う**。"))).toStrictEqual([
      { source: "`a, b`を使う。", masked: "`xxxx`を使う。", lineNumber: undefined },
    ]);
  });
});

describe("extractLinesの行番号", () => {
  /** 抽出した行を、行番号と原典の表記の対にする。 */
  function numbered(message: string): readonly (readonly [number | undefined, string])[] {
    return extractLines(parseCommit(message)).map((line) => [line.lineNumber, line.source]);
  }

  it("コミットメッセージ全体での行番号を返します。", () => {
    const message = `feat: x

1行目です、
2行目です。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "1行目です、"],
      [4, "2行目です。"],
    ]);
  });

  it("段落ではないブロックを挟んでも原典の行番号を返します。", () => {
    const message = `feat: x

最初の段落です。

- リストの項目です。
- 2つ目の項目です。

\`\`\`
code
\`\`\`

最後の段落です、
続きです。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "最初の段落です。"],
      [12, "最後の段落です、"],
      [13, "続きです。"],
    ]);
  });

  it("同じ文字列の行が複数あっても行番号で区別できます。", () => {
    const message = `feat: x

同じ行です。

同じ行です。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "同じ行です。"],
      [5, "同じ行です。"],
    ]);
  });

  it("ヘッダの前後に余分な空行があっても原典の行番号を返します。", () => {
    const message = `
feat: x


本文です。
`;
    expect(numbered(message)).toStrictEqual([[5, "本文です。"]]);
  });

  it("改行コードがCRLFでも原典の行番号を返します。", () => {
    expect(numbered("feat: x\r\n\r\n1行目です、\r\n2行目です。\r\n")).toStrictEqual([
      [3, "1行目です、"],
      [4, "2行目です。"],
    ]);
  });

  it("hardbreakで区切った行もそれぞれの行番号を返します。", () => {
    const message = `feat: x

1行目です、\\
2行目です。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "1行目です、"],
      [4, "2行目です。"],
    ]);
  });

  it("複数行にまたがるインラインコードの後ろの行も原典の行番号を返します。", () => {
    const message = `feat: x

\`foo
bar\`を使う、
次の行です。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "`foo bar`を使う、"],
      [5, "次の行です。"],
    ]);
  });

  it("強調やインラインコードで始まる行も原典の行番号を返します。", () => {
    const message = `feat: x

前置きです、
**強調**で始まる行です、
\`code\`で始まる行です。
`;
    expect(numbered(message)).toStrictEqual([
      [3, "前置きです、"],
      [4, "強調で始まる行です、"],
      [5, "`code`で始まる行です。"],
    ]);
  });

  it("フッタがあってもbodyの行番号は変わりません。", () => {
    const message = `feat: x

本文です。

Reviewed-by: Z
`;
    expect(numbered(message)).toStrictEqual([[3, "本文です。"]]);
  });
});

describe("formatLines", () => {
  it("行番号が分かる行は行番号を前置して` / `で結合します。", () => {
    expect(
      formatLines([
        { source: "`a, b`です", masked: "`xxxx`です", lineNumber: 3 },
        { source: "次の行", masked: "次の行", lineNumber: 10 },
      ]),
    ).toBe("line 3: `a, b`です / line 10: 次の行");
  });

  it("行番号が分からない行は原典の表記だけを載せます。", () => {
    expect(
      formatLines([
        { source: "`a, b`です", masked: "`xxxx`です", lineNumber: undefined },
        { source: "次の行", masked: "次の行", lineNumber: undefined },
      ]),
    ).toBe("`a, b`です / 次の行");
  });
});
