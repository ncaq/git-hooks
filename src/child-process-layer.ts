import { NodeChildProcessSpawner, NodeFileSystem, NodePath } from "@effect/platform-node";
import { Layer } from "effect";
import type { ChildProcessSpawner } from "effect/process";

/**
 * 子プロセスを起動する`ChildProcessSpawner`のNode.js実装。
 * 実装が必要とする`FileSystem`と`Path`はここで与える。
 *
 * 全部入りの`NodeServices.layer`を使わないのは、フックの起動を速くするためです。
 * `NodeServices.layer`が含む`Terminal`の実装は対話的な入力のためのモジュールを大量に巻き込み、
 * 使わなくても読み込みに時間がかかる。
 * フックはGitを操作するたびに起動されるので、各フックは使うサービスだけを個別に提供する。
 */
export const childProcessLayer: Layer.Layer<ChildProcessSpawner.ChildProcessSpawner> =
  NodeChildProcessSpawner.layer.pipe(Layer.provide([NodeFileSystem.layer, NodePath.layer]));
