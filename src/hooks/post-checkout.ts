import { NodeRuntime, NodeStdio } from "@effect/platform-node";
import { Console, Effect, type Stdio } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { childProcessLayer } from "../child-process-layer";
import { delegateToGitLfs, type GitLfsHookError } from "../git-lfs";
import { hookArgs } from "../hook-args";

/**
 * post-checkoutフックの本体。
 * post-checkoutフックは移動前後のrefとブランチ切り替えフラグを引数として渡してくるので、
 * そのままgit-lfsへ転送する。
 */
const program: Effect.Effect<
  void,
  GitLfsHookError,
  ChildProcessSpawner.ChildProcessSpawner | Stdio.Stdio
> = hookArgs.pipe(
  Effect.flatMap((args) => delegateToGitLfs("post-checkout", args)),
  Effect.tapError((err) => Console.error(err.message)),
);

/** フックを起動する。 */
program.pipe(Effect.provide([childProcessLayer, NodeStdio.layer]), NodeRuntime.runMain);
