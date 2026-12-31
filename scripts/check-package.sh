#!/usr/bin/env bash
set -euo pipefail

consumer=$(mktemp -d "${TMPDIR:-/tmp}/event-bus.XXXXXXXX")
trap 'rm -rf "$consumer"' EXIT
echo '{"private":true,"type":"module"}' > "$consumer/package.json"
package="$consumer/node_modules/@codemonument/event-bus-core"
mkdir -p "$package"
archive=$(npm pack ./packages/core --silent --ignore-scripts --pack-destination "$consumer")
tar -xzf "$consumer/$archive" -C "$package" --strip-components=1
cp scripts/consumer.mts "$consumer/"
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --declaration --outDir "$consumer/out" "$consumer/consumer.mts"
node "$consumer/out/consumer.mjs"

# Install the optional adapter only after exercising the core in isolation.
adapter="$consumer/node_modules/@codemonument/event-bus-rxjs"
mkdir -p "$adapter"
archive=$(npm pack ./packages/rxjs --silent --ignore-scripts --pack-destination "$consumer")
tar -xzf "$consumer/$archive" -C "$adapter" --strip-components=1
ln -s "$PWD/node_modules/rxjs" "$consumer/node_modules/rxjs"
cp scripts/consumer-rxjs.mts "$consumer/"
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --outDir "$consumer/out" "$consumer/consumer-rxjs.mts"
node "$consumer/out/consumer-rxjs.mjs"
bun "$consumer/out/consumer-rxjs.mjs"

transport="$consumer/node_modules/@codemonument/event-bus-transport"
mkdir -p "$transport"
archive=$(npm pack ./packages/transport --silent --ignore-scripts --pack-destination "$consumer")
tar -xzf "$consumer/$archive" -C "$transport" --strip-components=1
ln -s "$PWD/packages/transport/node_modules/@standard-schema" "$consumer/node_modules/@standard-schema"
cp scripts/consumer-transport.mts "$consumer/"
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --outDir "$consumer/out" "$consumer/consumer-transport.mts"
node "$consumer/out/consumer-transport.mjs"
node "$transport/examples/node-client.mjs"
for file in client worker service-worker; do test -s "$transport/examples/$file.mjs"; done

ln -s "$PWD/node_modules/zod" "$consumer/node_modules/zod"
ln -s "$PWD/node_modules/@types" "$consumer/node_modules/@types"
bun scripts/check-skills.mjs "$consumer"
tsc --ignoreConfig --strict --types node --module NodeNext --target ES2022 --outDir "$consumer/out" "$consumer"/skill-*.mts
for example in "$consumer"/out/skill-event-bus-transport-*.mjs; do
  node "$example"
done

# Exercise npm's actual peer resolver in a hidden, ignored playground.
mkdir -p playground/.release
matrix=$(mktemp -d "$PWD/playground/.release/npm.XXXXXXXX")
trap 'rm -rf "$consumer" "$matrix"' EXIT
for rxjs in 7.8.1 7.8.2; do
  target="$matrix/$rxjs"
  mkdir "$target"
  echo '{"private":true,"type":"module"}' > "$target/package.json"
  extra=()
  if [[ "$rxjs" == "7.8.1" ]]; then extra+=(typescript@5.4.2); fi
  npm --prefix "$target" install --workspaces=false --strict-peer-deps --ignore-scripts --no-audit --no-fund "$consumer"/*.tgz "rxjs@$rxjs" "${extra[@]}"
  npm --prefix "$target" ls --all --workspaces=false
  cp "$consumer"/consumer*.mts "$target/"
  if [[ "$rxjs" == "7.8.1" ]]; then
    # Keep workspace @types/node (which needs a newer compiler) out of this consumer.
    "$target/node_modules/.bin/tsc" --strict --module NodeNext --target ES2022 --noEmit --typeRoots "$target/node_modules/@types" "$target"/consumer*.mts
  fi
  tsc --ignoreConfig --strict --module NodeNext --target ES2022 --outDir "$target/out" "$target"/consumer*.mts
  for fixture in "$target"/out/consumer*.mjs; do node "$fixture"; done
done
node --expose-gc scripts/check-cancellation.mjs
