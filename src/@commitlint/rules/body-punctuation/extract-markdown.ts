import type { SyncRule } from "@commitlint/types";
import { Array as Arr, Match } from "effect";
import type { Paragraph, PhrasingContent, Root, Text } from "mdast";
import { fromMarkdown, type Options as FromMarkdownOptions } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { findBodyOffset } from "./body-offset";

/** commitlintがルールに渡す、パース済みのコミット。 */
type Commit = Parameters<SyncRule>[0];

/**
 * コミットメッセージで受け付けるマークダウンの設定。
 * `readonly`を受け付けないので`as const`は使えない。
 */
const fromMarkdownOptions: FromMarkdownOptions = {
  extensions: [gfm()],
  mdastExtensions: [gfmFromMarkdown()],
};

/**
 * 検査対象となる段落の論理行。
 * 判定には`masked`を使い、人間に見せるときは`source`と`lineNumber`を使う。
 */
export interface Line {
  /** 原典の表記。エラーメッセージで違反行を示すために使う。 */
  readonly source: string;
  /** インラインコードやリンクなどをマスクした表記。句読点の判定に使う。 */
  readonly masked: string;
  /**
   * 行が始まる位置の、コミットメッセージ全体での1始まりの行番号。
   * エディタでコミットメッセージを開いたときの行番号と一致する。
   * 特定できない場合は`undefined`。
   */
  readonly lineNumber: number | undefined;
}

/** 論理行を構成する断片。 */
interface Fragment {
  readonly type: "fragment";
  /** 原典の表記。 */
  readonly source: string;
  /** 判定用の表記。 */
  readonly masked: string;
  /**
   * 断片が始まる位置の、`body`の中での1始まりの行番号。
   * 位置情報を持たないノードから作った断片では`undefined`。
   */
  readonly bodyLine: number | undefined;
}

/** 論理行の区切り。段落内のsoftbreakとhardbreakが該当する。 */
interface LineBreak {
  readonly type: "lineBreak";
}

/** 段落を平坦に並べたときの要素。 */
type Token = Fragment | LineBreak;

const lineBreak: LineBreak = { type: "lineBreak" };

/**
 * 中間句読点判定の対象外とする可視テキストを、無害な英字列で囲んでマスクする。
 * 外側のバッククオートはそのまま残し、行末terminatorとしての扱いを維持する。
 * `inlineCode`、リンク、画像など原典のテキストをそのまま使う要素で共通利用する。
 */
function maskAsInlineCode(value: string): string {
  return `\`${"x".repeat(value.length)}\``;
}

/**
 * ノードに対応する原典の記述を`body`から切り出す。
 * 原典で複数行にまたがる記述は、1つの論理行として表示できるように改行を空白に置き換える。
 * 位置情報を持たないノードでは切り出せないので`undefined`を返す。
 */
function sliceSource(body: string, node: PhrasingContent): string | undefined {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start == null || end == null) {
    return undefined;
  }
  return body.slice(start, end).replaceAll(/\r\n|\r|\n/g, " ");
}

/**
 * `text`ノードを、softbreakを区切りにした断片の並びにする。
 * mdastの段落内では`text`ノード中の`\n`がsoftbreakを表し、原典の改行と1対1で対応するので、
 * 何番目の断片かをノードの開始行に足せば、その断片が書かれた行が分かる。
 */
function textToTokens(node: Text): readonly Token[] {
  const startLine = node.position?.start.line;
  const toFragment = (piece: string, index: number): Token => ({
    type: "fragment",
    source: piece,
    masked: piece,
    bodyLine: startLine == null ? undefined : startLine + index,
  });
  return Arr.intersperse(node.value.split("\n").map(toFragment), lineBreak);
}

/**
 * マスク対象の可視テキストを得るために、断片の並びを判定用の表記で連結する。
 * 論理行の区切りは改行1文字として数える。
 */
function tokensToMasked(tokens: readonly Token[]): string {
  return tokens.map((token) => (token.type === "lineBreak" ? "\n" : token.masked)).join("");
}

const matchType = Match.discriminator("type");

/**
 * `paragraph`配下の`PhrasingContent`を断片の並びとして再構築する関数を作る。
 * `inlineCode`、リンク(URLおよびリンクテキスト)、画像(altテキスト)は、
 * 判定用の表記ではマスクし、原典の表記では`body`に書かれた記述をそのまま使う。
 * `break`は論理行の区切りに、入れ子(`emphasis`等)は子要素を再帰的に展開する。
 *
 * リンクをマスクするのは、URL自体は当然句読点を含み得るし、
 * Markdownリンク記法`[title](url)`のtitleも原典のものを使うため句読点が入り得るためです。
 * 拡張Markdownのオートリンク記法(`<URL>`)やGFM autolink-literalで認識される素のURLも、
 * mdast上は`link`ノードとなるため同じ扱いになります。
 */
function phrasingToTokens(body: string): (node: PhrasingContent) => readonly Token[] {
  /**
   * マスク対象のノードを1つの断片にする。
   * 原典で複数行にまたがっていても論理行は区切らない。
   * 原典の記述を切り出せない場合は、判定用の表記で代用する。
   */
  const opaque = (node: PhrasingContent, visible: string): readonly Token[] => {
    const masked = maskAsInlineCode(visible);
    return [
      {
        type: "fragment",
        source: sliceSource(body, node) ?? masked,
        masked,
        bodyLine: node.position?.start.line,
      },
    ];
  };
  const toTokens: (node: PhrasingContent) => readonly Token[] = Match.type<PhrasingContent>().pipe(
    matchType("text", textToTokens),
    matchType("inlineCode", (node) => opaque(node, node.value)),
    matchType("break", () => [lineBreak]),
    matchType("link", "linkReference", (node) =>
      opaque(node, tokensToMasked(node.children.flatMap(toTokens))),
    ),
    matchType("image", "imageReference", (node) => opaque(node, node.alt ?? "")),
    Match.orElse((node) => ("children" in node ? node.children.flatMap(toTokens) : [])),
  );
  return toTokens;
}

/** 断片の並びを、論理行の区切りで分割する。 */
function splitByLineBreak(tokens: readonly Token[]): readonly (readonly Fragment[])[] {
  return tokens.reduce<readonly (readonly Fragment[])[]>(
    (rows, token) =>
      token.type === "lineBreak"
        ? [...rows, []]
        : [...rows.slice(0, -1), [...(rows.at(-1) ?? []), token]],
    [[]],
  );
}

/**
 * `paragraph`をsoftbreak/hardbreakで分割した行の配列に変換する。
 * 行番号は行の先頭の断片から取り、`bodyOffset`を足してコミットメッセージ全体での行番号にする。
 */
function paragraphToLines(
  body: string,
  bodyOffset: number | undefined,
  paragraph: Paragraph,
): readonly Line[] {
  const tokens = paragraph.children.flatMap(phrasingToTokens(body));
  return splitByLineBreak(tokens).map((fragments) => {
    const bodyLine = fragments[0]?.bodyLine;
    return {
      source: fragments.map((fragment) => fragment.source).join(""),
      masked: fragments.map((fragment) => fragment.masked).join(""),
      lineNumber: bodyOffset == null || bodyLine == null ? undefined : bodyOffset + bodyLine,
    };
  });
}

/**
 * bodyから検査対象となる段落の各行を、出現順に抽出する。
 * bodyをMarkdown(GFM拡張込み)としてパースし、ルート直下の`paragraph`のみを対象とする。
 * リスト・引用・コードブロック・見出し(ATX/setext)・水平線・テーブルなどは
 * `paragraph`にならず自然に除外される。
 * リスト項目や引用ブロック内部にネストする段落も、ルート直下ではないので対象外。
 */
function parseLines(body: string, bodyOffset: number | undefined): readonly Line[] {
  const tree: Root = fromMarkdown(body, fromMarkdownOptions);
  return tree.children.flatMap((child) =>
    child.type === "paragraph" ? paragraphToLines(body, bodyOffset, child) : [],
  );
}

/**
 * 違反行をエラーメッセージに埋め込む形に整形して、` / `で結合する。
 * マスクした表記では何が書かれた行なのか読み取れないので、原典の表記を使う。
 * 似た行が複数あっても違反した行を特定できるように、行番号が分かる行には`line 3: `の形で前置する。
 */
export function formatLines(lines: readonly Line[]): string {
  return lines
    .map((line) =>
      line.lineNumber == null ? line.source : `line ${line.lineNumber}: ${line.source}`,
    )
    .join(" / ");
}

/**
 * 直前に処理した入力と結果を保持する1エントリキャッシュ。
 * 分割された各ルール、
 * - `body-comma-needs-break`
 * - `body-period-needs-break`
 * - `body-break-needs-punctuation`
 * などが同一のコミットメッセージに対して`extractLines`を呼ぶため、
 * Markdownのフルパースが1コミットメッセージあたり複数回繰り返されるのを防ぐ。
 * 入力と`lines`を1つのオブジェクトに束ねて持つことで両者の整合を保つ。
 */
let cache:
  | {
      readonly body: string;
      readonly raw: string | undefined;
      readonly lines: readonly Line[];
    }
  | undefined;

/**
 * コミットの`body`から検査対象となる段落の各行を抽出する。
 * `body`が無いコミットでは空の配列を返す。
 *
 * `raw`はcommitlintがパース結果に足すコミットメッセージの全文で、
 * 行番号をコミットメッセージ全体での値にするために使う。
 * `raw`が無い場合や、`raw`の中で`body`の位置を特定できない場合は、行番号が`undefined`になる。
 *
 * 結果は`body`と`raw`のみで決まる純粋な値なので、
 * 直前の呼び出しと同じ入力であればパースを省略して前回の結果を返す。
 */
export function extractLines(commit: Commit): readonly Line[] {
  const body = commit.body;
  if (body == null || body === "") {
    return [];
  }
  // `raw`は型の上ではインデックスシグネチャ経由でしか見えないので、ブラケットでアクセスする。
  const raw = commit["raw"] ?? undefined;
  if (cache?.body === body && cache.raw === raw) {
    return cache.lines;
  }
  const bodyOffset = raw == null ? undefined : findBodyOffset(raw, body);
  const lines = parseLines(body, bodyOffset);
  cache = { body, raw, lines };
  return lines;
}
