#!/usr/bin/env bash
set -euo pipefail

# Keep the consumer outside the package's self-reference scope, with access
# to the dependencies already installed from bun.lock.
consumer=$(mktemp -d "$PWD/.consumer.XXXXXXXX")
trap 'rm -rf "$consumer"' EXIT
echo '{"private":true,"type":"module"}' > "$consumer/package.json"
package="$consumer/node_modules/@codemonument/event-bus-core"
mkdir -p "$package"
archive=$(npm pack --silent --ignore-scripts --pack-destination "$consumer")
tar -xzf "$consumer/$archive" -C "$package" --strip-components=1
cp scripts/consumer.mts "$consumer/"
tsc --ignoreConfig --strict --module NodeNext --target ES2022 --outDir "$consumer/out" "$consumer/consumer.mts"
node "$consumer/out/consumer.mjs"
