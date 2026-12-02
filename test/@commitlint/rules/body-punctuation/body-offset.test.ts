import { describe, expect, it } from "vitest";
import { findBodyOffset } from "#commitlint-rules/body-punctuation/body-offset";

describe("findBodyOffset", () => {
  it("ヘッダと空行の後ろから始まるbodyの位置を返します。", () => {
    expect(findBodyOffset("feat: x\n\n本文です。\n", "本文です。")).toBe(2);
  });

  it("複数行のbodyは全行が一致する位置を返します。", () => {
    const raw = "feat: x\n\n1行目です、\n\n3行目です。\n";
    expect(findBodyOffset(raw, "1行目です、\n\n3行目です。")).toBe(2);
  });

  it("ヘッダとbodyの先頭が同じ文字列でもヘッダより後ろを返します。", () => {
    expect(findBodyOffset("feat: x\n\nfeat: x\n", "feat: x")).toBe(2);
  });

  it("ヘッダの前に空行があってもヘッダより後ろを返します。", () => {
    expect(findBodyOffset("\n\nfeat: x\n\nfeat: x\n", "feat: x")).toBe(4);
  });

  it("改行コードがCRLFでも位置を返します。", () => {
    expect(
      findBodyOffset("feat: x\r\n\r\n1行目です、\r\n2行目です。\r\n", "1行目です、\n2行目です。"),
    ).toBe(2);
  });

  it("bodyが連続した行として見つからなければundefinedを返します。", () => {
    const raw = "feat: x\n\n1行目です、\ngpg: Signature made\n2行目です。\n";
    expect(findBodyOffset(raw, "1行目です、\n2行目です。")).toBeUndefined();
  });
});
