/**
 * コミットメッセージの全文`raw`の中で、`body`が何行目から始まるかを0始まりで返す。
 * `body`の中での1始まりの行番号にこの値を足すと、コミットメッセージ全体での1始まりの行番号になる。
 *
 * commitlintのパーサは、ヘッダ(最初の空でない行)より後ろの行を順に連結して`body`を作る。
 * そのため`raw`の行の並びから、ヘッダより後ろで`body`の全行と一致する最初の位置を探す。
 * ヘッダより前を探さないのは、ヘッダと`body`の先頭が同じ文字列でも取り違えないためです。
 *
 * パーサが`gpg:`で始まる行を取り除いた場合など、
 * `body`が`raw`の連続した行として見つからない場合は`undefined`を返す。
 */
export function findBodyOffset(raw: string, body: string): number | undefined {
  const rawLines = raw.split(/\r?\n/);
  const bodyLines = body.split("\n");
  const headerIndex = rawLines.findIndex((line) => line !== "");
  const bodyIndex = rawLines.findIndex(
    (_, start) =>
      headerIndex < start && bodyLines.every((line, index) => rawLines[start + index] === line),
  );
  return bodyIndex === -1 ? undefined : bodyIndex;
}
