import { Array as Arr, Match } from "effect";
import type { Paragraph, PhrasingContent, Root } from "mdast";
import { fromMarkdown, type Options as FromMarkdownOptions } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

/**
 * コミットメッセージで受け付けるマークダウンの設定。
 * `readonly`を受け付けないので`as const`は使えない。
 */
const fromMarkdownOptions: FromMarkdownOptions = {
  extensions: [gfm()],
  mdastExtensions: [gfmFromMarkdown()],
};

/**
 * 同じテキストの、原典の表記と判定用の表記の対。
 * 段落を構成する断片と、それを連結して分割した論理行の両方を表す。
 */
interface Fragment {
  /** 原典の表記。エラーメッセージで違反行を示すために使う。 */
  readonly source: string;
  /** インラインコードやリンクなどをマスクした表記。句読点の判定に使う。 */
  readonly masked: string;
}

/**
 * 検査対象となる段落の論理行。
 * 判定には`masked`を使い、人間に見せるときは`source`を使う。
 */
export type Line = Fragment;

/** 断片を出現順に連結して1つの断片にする。 */
function concatFragments(fragments: readonly Fragment[]): Fragment {
  return {
    source: fragments.map((fragment) => fragment.source).join(""),
    masked: fragments.map((fragment) => fragment.masked).join(""),
  };
}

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
 * 原典で複数行にまたがる記述は、論理行の分割を乱さないように改行を空白に置き換える。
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

const matchType = Match.discriminator("type");

/**
 * `paragraph`配下の`PhrasingContent`を断片として再構築する関数を作る。
 * `inlineCode`、リンク(URLおよびリンクテキスト)、画像(altテキスト)は、
 * 判定用の表記ではマスクし、原典の表記では`body`に書かれた記述をそのまま使う。
 * `break`は改行に、入れ子(`emphasis`等)は子要素を再帰的に展開する。
 *
 * リンクをマスクするのは、URL自体は当然句読点を含み得るし、
 * Markdownリンク記法`[title](url)`のtitleも原典のものを使うため句読点が入り得るためです。
 * 拡張Markdownのオートリンク記法(`<URL>`)やGFM autolink-literalで認識される素のURLも、
 * mdast上は`link`ノードとなるため同じ扱いになります。
 */
function phrasingToFragment(body: string): (node: PhrasingContent) => Fragment {
  /**
   * マスク対象のノードを断片にする。
   * 原典の記述を切り出せない場合は、判定用の表記で代用する。
   */
  const opaque = (node: PhrasingContent, visible: string): Fragment => {
    const masked = maskAsInlineCode(visible);
    return { source: sliceSource(body, node) ?? masked, masked };
  };
  const toFragment: (node: PhrasingContent) => Fragment = Match.type<PhrasingContent>().pipe(
    matchType("text", (node) => ({ source: node.value, masked: node.value })),
    matchType("inlineCode", (node) => opaque(node, node.value)),
    matchType("break", () => ({ source: "\n", masked: "\n" })),
    matchType("link", "linkReference", (node) =>
      opaque(node, concatFragments(node.children.map(toFragment)).masked),
    ),
    matchType("image", "imageReference", (node) => opaque(node, node.alt ?? "")),
    Match.orElse((node) =>
      concatFragments("children" in node ? node.children.map(toFragment) : []),
    ),
  );
  return toFragment;
}

/**
 * `paragraph`をsoftbreak/hardbreakで分割した行の配列に変換する。
 * mdastの段落内では`text`ノード中の`\n`がsoftbreakを表すため、
 * `phrasingToFragment`で連結した結果を`\n`で分割すれば論理行が得られる。
 * マスク対象のノードはどちらの表記でも改行を含まないので、
 * 原典の表記と判定用の表記は同じ位置で分割され、行ごとに対応が取れる。
 */
function paragraphToLines(body: string, paragraph: Paragraph): readonly Line[] {
  const { source, masked } = concatFragments(paragraph.children.map(phrasingToFragment(body)));
  return Arr.zipWith(source.split("\n"), masked.split("\n"), (sourceLine, maskedLine) => ({
    source: sourceLine,
    masked: maskedLine,
  }));
}

/**
 * bodyから検査対象となる段落の各行を、出現順に抽出する。
 * bodyをMarkdown(GFM拡張込み)としてパースし、ルート直下の`paragraph`のみを対象とする。
 * リスト・引用・コードブロック・見出し(ATX/setext)・水平線・テーブルなどは
 * `paragraph`にならず自然に除外される。
 * リスト項目や引用ブロック内部にネストする段落も、ルート直下ではないので対象外。
 */
function parseLines(body: string): readonly Line[] {
  const tree: Root = fromMarkdown(body, fromMarkdownOptions);
  return tree.children.flatMap((child) =>
    child.type === "paragraph" ? paragraphToLines(body, child) : [],
  );
}

/**
 * 違反行をエラーメッセージに埋め込む形に整形する。
 * マスクした表記では何が書かれた行なのか読み取れないので、原典の表記を` / `で結合する。
 */
export function formatLines(lines: readonly Line[]): string {
  return lines.map((line) => line.source).join(" / ");
}

/**
 * 直前に処理した`body`と結果のペアを保持する1エントリキャッシュ。
 * 分割された各ルール、
 * - `body-comma-needs-break`
 * - `body-period-needs-break`
 * - `body-break-needs-punctuation`
 * などが同一の`body`に対して`extractLines`を呼ぶため、
 * Markdownのフルパースが1コミットメッセージあたり複数回繰り返されるのを防ぐ。
 * `body`と`lines`を1つのオブジェクトに束ねて持つことで両者の整合を保つ。
 */
let cache: { readonly body: string; readonly lines: readonly Line[] } | undefined;

/**
 * `parseLines`の結果は`body`のみで決まる純粋な値なので、
 * 直前の呼び出しと同じ`body`であればパースを省略して前回の結果を返す。
 */
export function extractLines(body: string): readonly Line[] {
  if (cache?.body === body) {
    return cache.lines;
  }
  const lines = parseLines(body);
  cache = { body, lines };
  return lines;
}
