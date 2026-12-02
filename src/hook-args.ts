import { Stdio, type Effect } from "effect";

/**
 * Gitがフックへ渡した位置引数。
 * `Stdio`サービス経由で`process.argv`から取得される。
 *
 * Gitが渡す引数はフックごとに決まっていて、ヘルプやオプションの解析は要らない。
 * `effect/cli`は多機能な分だけ読み込みに時間がかかり、フックの起動を遅くするので使わない。
 */
export const hookArgs: Effect.Effect<readonly string[], never, Stdio.Stdio> = Stdio.Stdio.use(
  (stdio) => stdio.args,
);
