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

bun scripts/check-skills.mjs "$consumer"
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --noEmit "$consumer"/skill-*.mts
