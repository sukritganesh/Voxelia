#!/usr/bin/env bash
# Build the Linux launchers from the same web files used by the local game.
set -euo pipefail
umask 022
export LC_ALL=C TZ=UTC

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
if (( $# > 1 )); then
  echo "Usage: $0 [output-directory]" >&2
  exit 2
fi
mkdir -p -- "${1:-$root/dist}"
output=$(cd -- "${1:-$root/dist}" && pwd)
version=$(cd -- "$root" && node -p "require('./package.json').version")
epoch=${SOURCE_DATE_EPOCH:-0}
if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+([+-][a-zA-Z0-9.+-]+)?$ || ! $epoch =~ ^[0-9]+$ ]]; then
  echo 'Expected a release version in package.json and an integer SOURCE_DATE_EPOCH.' >&2
  exit 1
fi

# Compile in isolation. Archive only after both targets have built successfully.
work=$(mktemp -d -- "$output/.voxelia-build.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/build/web" "$work/archives"
cp -- "$root/packaging/linux/"*.go "$work/build/"
cp -R -- "$root/index.html" "$root/style.css" "$root/src" "$root/assets" "$work/build/web/"

export CGO_ENABLED=0 GOTOOLCHAIN=local GOWORK=off GO111MODULE=off
cd -- "$work/build"
go test -trimpath main.go main_test.go
link_flags="-s -w -buildid= -X main.version=$version"
go_license="$(go env GOROOT)/LICENSE"
archives=()
for arch in amd64 arm64; do
  name="voxelia-$version-linux-$arch"
  bundle="$work/$name"
  mkdir -p "$bundle/licenses"
  GOOS=linux GOARCH="$arch" GOAMD64=v1 GOARM64=v8.0 go build \
    -trimpath -buildvcs=false -ldflags "$link_flags" -o "$bundle/voxelia" main.go
  install -m 0644 "$root/packaging/linux/README.txt" "$bundle/README.txt"
  install -m 0644 "$root/assets/fonts/"*-LICENSE.txt "$bundle/licenses/"
  install -m 0644 "$go_license" "$bundle/licenses/Go-LICENSE.txt"
  install -m 0644 "$root/assets/tahoe/CREDITS.txt" "$bundle/licenses/Tahoe-credits.txt"
  archive="$name.tar.gz"
  tar --sort=name --format=gnu --mtime="@$epoch" --owner=0 --group=0 --numeric-owner \
    -C "$work" -cf - "$name" | gzip -n -9 > "$work/archives/$archive"
  archives+=("$archive")
done

cd -- "$work/archives"
sha256sum "${archives[@]}" > SHA256SUMS
mv -- "${archives[@]}" SHA256SUMS "$output/"
printf 'Linux release files are in %s\n' "$output"
