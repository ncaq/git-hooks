import { NodeRuntime, NodeStdio } from "@effect/platform-node";
import { Console, Effect, type Stdio } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { childProcessLayer } from "../child-process-layer";
import { delegateToGitLfs, type GitLfsHookError } from "../git-lfs";
import { hookArgs } from "../hook-args";

/**
 * post-commitフックの本体。
 * post-commitフックは現状引数を渡してこないが、
 * 将来の変更にも追従できるよう受け取ったものをそのままgit-lfsへ転送する。
 */
const program: Effect.Effect<
  void,
  GitLfsHookError,
  ChildProcessSpawner.ChildProcessSpawner | Stdio.Stdio
> = hookArgs.pipe(
  Effect.flatMap((args) => delegateToGitLfs("post-commit", args)),
  Effect.tapError((err) => Console.error(err.message)),
);

/** フックを起動する。 */
program.pipe(Effect.provide([childProcessLayer, NodeStdio.layer]), NodeRuntime.runMain);
