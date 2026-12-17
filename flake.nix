{
  description = "Git hooks collection with commitlint";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";
    flake-parts.url = "github:hercules-ci/flake-parts";
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    inputs@{
      self,
      flake-parts,
      treefmt-nix,
      ...
    }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      imports = [
        inputs.flake-parts.flakeModules.modules
        treefmt-nix.flakeModule
      ];

      systems = [
        "aarch64-darwin"
        "aarch64-linux"
        "x86_64-linux"
      ];

      flake = {
        modules.homeManager.default = import ./modules/home-manager.nix { inherit self; };
      };

      perSystem =
        {
          pkgs,
          lib,
          ...
        }:
        let
          inherit (pkgs) nodejs;

          npmFileset = lib.fileset.unions [
            ./package.json
            ./package-lock.json
          ];

          npmRoot = lib.fileset.toSource {
            root = ./.;
            fileset = npmFileset;
          };

          nodeModules = pkgs.importNpmLock.buildNodeModules {
            inherit
              nodejs
              npmRoot
              ;
          };

          tsFileset = lib.fileset.unions [
            npmFileset

            ./src
            ./test

            ./.editorconfig
            ./.gitignore
            ./eslint.config.ts
            ./tsconfig.json
            ./vite.config.ts
          ];

          tsRoot = lib.fileset.toSource {
            root = ./.;
            fileset = tsFileset;
          };

          # npm run経由でスクリプト実行を簡単にするためのヘルパー。
          mkNpmCheck =
            name: script:
            pkgs.runCommand name
              {
                nativeBuildInputs = with pkgs; [
                  git # testで必要。
                  importNpmLock.hooks.linkNodeModulesHook # node_modulesの配置に必要。
                  nodejs # 全体の実行に必要。
                ];
                npmDeps = nodeModules;
              }
              ''
                cp -r ${tsRoot}/. .
                # vitestはnode_modules/.vitest-cacheなどに書き込むため、
                # node_modules自体をストアへのリンクにするのではなく、
                # devShellと同じく書き込み可能なディレクトリを作って中身をリンクする。
                linkNodeModulesHook
                npm run ${script}
                touch $out
              '';

          git-hooks = pkgs.buildNpmPackage {
            pname = "git-hooks";
            version = "0.1.0";

            src = tsRoot;

            npmDeps = pkgs.importNpmLock { inherit npmRoot; };
            inherit (pkgs.importNpmLock) npmConfigHook;

            nativeBuildInputs = [ pkgs.makeWrapper ];

            installPhase = ''
              runHook preInstall

              mkdir -p $out/lib/git-hooks

              cp -r dist $out/lib/git-hooks/dist
              # `"type": "module"`の宣言をフックから辿れる位置に置く。
              # 宣言が無いとNode.jsは拡張子の無いフックの形式を推測するために、
              # CommonJSとして読もうとして失敗してからES Modulesとして読み直す。
              cp package.json $out/lib/git-hooks/package.json

              runHook postInstall
            '';

            # フックはGitを操作するたびに起動されるので、起動時間を縮めるためにV8のコンパイルキャッシュを使う。
            # キャッシュが無いとNode.jsは起動のたびにバンドル全体をパースし直す。
            # ストアには書き込めないので、利用者ごとのキャッシュディレクトリへ保存させる。
            # 保存できない環境ではNode.jsがキャッシュを黙って無効にするだけで、フックの動作は変わらない。
            postFixup = ''
              for exec in $out/lib/git-hooks/dist/hooks/commit-msg \
                          $out/lib/git-hooks/dist/hooks/post-checkout \
                          $out/lib/git-hooks/dist/hooks/post-commit \
                          $out/lib/git-hooks/dist/hooks/post-merge \
                          $out/lib/git-hooks/dist/hooks/pre-push; do
                wrapProgram "$exec" \
                  --prefix PATH : ${
                    lib.makeBinPath (
                      with pkgs;
                      [
                        git
                        git-lfs
                        nodejs
                      ]
                    )
                  } \
                  --run 'export NODE_COMPILE_CACHE="''${XDG_CACHE_HOME:-$HOME/.cache}/git-hooks"'
              done
            '';

            meta = {
              description = "Git hooks collection with commitlint";
              homepage = "https://github.com/ncaq/git-hooks";
              license = pkgs.lib.licenses.asl20;
              maintainers = [ ];
            };
          };
        in
        {
          treefmt.config = {
            projectRootFile = "flake.nix";
            programs = {
              actionlint.enable = true;
              deadnix.enable = true;
              nixfmt.enable = true;
              prettier.enable = true;
              shellcheck.enable = true;
              shfmt.enable = true;
              statix.enable = true;
              typos = {
                enable = true;
                # 綴りの誤りは報告するだけにして、書き換えさせない。
                # 固有名詞や識別子が別の語へ黙って書き換わると、
                # コーディングエージェントなどが変更に気付かず混乱する。
                # 報告を見て、本当の誤りなら手で直し、正しい表記なら_typos.tomlへ登録する。
                autoFix = false;
              };
              zizmor.enable = true;
            };
            settings.formatter = {
              editorconfig-checker = {
                command = pkgs.editorconfig-checker;
                includes = [ "*" ];
              };
              zizmor.options = [ "--pedantic" ];
            };
          };

          checks = {
            inherit git-hooks;
            lint-eslint = mkNpmCheck "lint-eslint" "lint:eslint";
            lint-prettier = mkNpmCheck "lint-prettier" "lint:prettier";
            lint-tsc = mkNpmCheck "lint-tsc" "lint:tsc";
            test = mkNpmCheck "test" "test";
          };

          packages = {
            # flake.lockの管理バージョンをre-exportすることで安定した利用を促進。
            inherit (pkgs)
              nix-fast-build
              ;
            default = git-hooks;
          };

          devShells.default = pkgs.mkShell {
            buildInputs = with pkgs; [
              # treefmtで指定したプログラムの単体版。
              actionlint
              deadnix
              editorconfig-checker
              nixfmt
              prettier
              shellcheck
              shfmt
              statix
              typos
              zizmor

              # nixの関連ツール。
              nix-fast-build

              # GitHub関連ツール。
              gh

              # Node.js
              nodejs
            ];
            packages = [ pkgs.importNpmLock.hooks.linkNodeModulesHook ];
            npmDeps = nodeModules;
          };
        };
    };

  nixConfig = {
    extra-substituters = [
      "https://cache.nixos.org/"
      "https://niks3-public.ncaq.net/"
      "https://ncaq.cachix.org/"
      "https://nix-community.cachix.org/"
    ];
    extra-trusted-public-keys = [
      "cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY="
      "niks3-public.ncaq.net-1:e/B9GomqDchMBmx3IW/TMQDF8sjUCQzEofKhpehXl04="
      "ncaq.cachix.org-1:XF346GXI2n77SB5Yzqwhdfo7r0nFcZBaHsiiMOEljiE="
      "nix-community.cachix.org-1:mB9FSh9qf2dCimDSUo8Zy7bkq5CX+/rkCWyvRCYg3Fs="
    ];
  };
}
