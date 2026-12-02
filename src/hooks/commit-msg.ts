import { stderr } from "node:process";
import format from "@commitlint/format";
import lintFn from "@commitlint/lint";
import { NodeFileSystem, NodeRuntime, NodeStdio } from "@effect/platform-node";
import { Console, Data, Effect, FileSystem, Match, type Stdio } from "effect";
import { hookArgs } from "../hook-args";
import { lintOptions, rules } from "#commitlint/config";

/** ユーザーへ表示すべきメッセージ付きで失敗する場合のエラー。 */
class CommitMsgFailure extends Data.TaggedError("CommitMsgFailure")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** lint結果のerror件数が0より多いことを示す。整形出力済みなので追加のメッセージは持たない。 */
class LintReportedErrors extends Data.TaggedError("LintReportedErrors") {}

/** lintの戻り値型。直接利用できる型エクスポートが無いため`Awaited`で取り出す。 */
type LintOutcome = Awaited<ReturnType<typeof lintFn>>;

/**
 * コミットメッセージファイルへのパス。
 * Gitがcommit-msgフックへ渡す唯一の位置引数から取得する。
 * ファイルの存在は読み込むときに検証されるので、ここでは引数の有無だけを検査する。
 */
const editmsgFile: Effect.Effect<string, CommitMsgFailure, Stdio.Stdio> = hookArgs.pipe(
  Effect.flatMap(([file]) =>
    file == null
      ? new CommitMsgFailure({ message: "commit message file argument is required" })
      : Effect.succeed(file),
  ),
);

/** commitlintを呼び出し、構造化したエラーで投げ直す。 */
const runLint = (message: string): Effect.Effect<LintOutcome, CommitMsgFailure> =>
  Effect.tryPromise({
    try: () => lintFn(message, rules, lintOptions),
    catch: (cause) =>
      new CommitMsgFailure({
        message: `${cause instanceof Error ? cause.message : String(cause)}`,
        cause,
      }),
  });

/**
 * lint結果に違反があれば整形して標準エラー出力へ書く。
 * errorが1件以上あれば`LintReportedErrors`で失敗する。
 */
const reportOutcome = (outcome: LintOutcome): Effect.Effect<void, LintReportedErrors> =>
  Effect.sync(() => 0 < outcome.errors.length || 0 < outcome.warnings.length).pipe(
    Effect.tap((hasIssue) =>
      hasIssue
        ? Effect.sync(() => stderr.write(`${format({ results: [outcome] })}\n`))
        : Effect.void,
    ),
    Effect.flatMap(() => (0 < outcome.errors.length ? new LintReportedErrors() : Effect.void)),
  );

/** commit-msgフックの本体。 */
const program: Effect.Effect<
  void,
  CommitMsgFailure | LintReportedErrors,
  FileSystem.FileSystem | Stdio.Stdio
> = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* editmsgFile;
  const message = yield* fs
    .readFileString(file, "utf8")
    .pipe(Effect.mapError((cause) => new CommitMsgFailure({ message: `${cause.message}`, cause })));
  const outcome = yield* runLint(message);
  yield* reportOutcome(outcome);
}).pipe(
  Effect.tapError(
    Match.typeTags<CommitMsgFailure | LintReportedErrors>()({
      CommitMsgFailure: (err) => Console.error(err.message),
      LintReportedErrors: () => Effect.void,
    }),
  ),
);

/**
 * フックを起動する。
 * 全部入りの`NodeServices.layer`は使わないサービスの実装まで読み込んで起動を遅くするので、
 * 使うサービスだけを個別に提供する。
 */
program.pipe(Effect.provide([NodeFileSystem.layer, NodeStdio.layer]), NodeRuntime.runMain);
