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
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --outDir "$consumer/out" "$consumer/consumer.mts"
node "$consumer/out/consumer.mjs"
