import { NodeRuntime, NodeStdio } from "@effect/platform-node";
import { Console, Effect, type Stdio } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { childProcessLayer } from "../child-process-layer";
import { deleteMergedBranch, type DeleteMergedBranchError } from "../delete-merged-branch";
import { delegateToGitLfs, type GitLfsHookError } from "../git-lfs";
import { hookArgs } from "../hook-args";

/**
 * post-mergeフックの本体。
 * post-mergeフックは`is_squash_merge`フラグを引数として渡してくる。
 * git-lfsへの委譲ではそのまま転送し、削除処理本体では参照しない。
 */
const program: Effect.Effect<
  void,
  DeleteMergedBranchError | GitLfsHookError,
  ChildProcessSpawner.ChildProcessSpawner | Stdio.Stdio
> = hookArgs.pipe(
  Effect.flatMap((args) => delegateToGitLfs("post-merge", args)),
  Effect.andThen(deleteMergedBranch),
  Effect.tapError((err) => Console.error(err.message)),
);

/** フックを起動する。 */
program.pipe(Effect.provide([childProcessLayer, NodeStdio.layer]), NodeRuntime.runMain);
