import lint from "@commitlint/lint";
import { describe, expect, it } from "vitest";
import { lintOptions, rules } from "#commitlint/config";

/** コミットメッセージをフックと同じ設定で検査し、ルール名とメッセージの対を返す。 */
async function lintErrors(message: string): Promise<Readonly<Record<string, string>>> {
  const outcome = await lint(message, rules, lintOptions);
  return Object.fromEntries(outcome.errors.map((error) => [error.name, error.message]));
}

describe("commitlintの設定", () => {
  it("規則に従ったコミットメッセージはエラーになりません。", async () => {
    const message = `feat: 機能を追加します

理由があるので、
機能を追加します。

close https://github.com/owner/repo/issues/1
`;
    expect(await lintErrors(message)).toStrictEqual({});
  });

  it("句読点ルールはコミットメッセージ全体での行番号を違反行に添えます。", async () => {
    const message = `feat: 機能を追加します

理由があるので、
機能を追加します。

- リストの項目、検査されません

とても長い前置きを書いた後で、続きます。
1行目です。2行目です。
句読点なしの一行

close https://github.com/owner/repo/issues/1
`;
    expect(await lintErrors(message)).toStrictEqual({
      "body-comma-needs-break":
        "body lines [line 8: とても長い前置きを書いた後で、続きます。] must break the line after a comma",
      "body-period-needs-break":
        "body lines [line 9: 1行目です。2行目です。] must break the line after a period",
      "body-break-needs-punctuation":
        "body lines [line 10: 句読点なしの一行] must end with punctuation",
    });
  });
});
