import { CommitParser, createCommitObject, type Commit } from "conventional-commits-parser";
import { lintOptions } from "#commitlint/config";

/**
 * body部分を指定してテスト用のコミットオブジェクトを生成する。
 * コミットメッセージの全文である`raw`を持たないので、行番号を特定できないコミットになる。
 */
export function buildCommit(body: string | null): Commit {
  return createCommitObject({ header: "feat: x", body });
}

/**
 * コミットメッセージの全文をパースしてテスト用のコミットオブジェクトを生成する。
 * commitlintと同じく、パース結果にコミットメッセージの全文を`raw`として足す。
 */
export function parseCommit(message: string): Commit {
  return Object.assign(new CommitParser(lintOptions.parserOpts).parse(message), { raw: message });
}
