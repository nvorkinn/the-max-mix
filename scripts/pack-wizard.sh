#!/usr/bin/env bash
# Packs the built phone wizard (web/dist-wizard, `npm run build:wizard`) as the archive a release publishes as
# wizard-<tag>.tar.gz and countdown-server unpacks under /wizard/<tag>/:
#
#   scripts/pack-wizard.sh <built wizard> <archive.tar.gz>
#
# index.html is at the archive's root, with no folder around it and no "./" before a name, and there is nothing in it
# but files and folders: the server refuses anything else. The same build packs to the same bytes (names in order, no
# owners, every file dated SOURCE_DATE_EPOCH or 1970, no timestamp in the gzip header).
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <built wizard> <archive.tar.gz>" >&2
  exit 1
fi
site=$1
archive=$2

if [[ ! -f $site/index.html ]]; then
  echo "$site has no index.html: run npm run build:wizard first." >&2
  exit 1
fi
other=$(find "$site" -mindepth 1 ! -type f ! -type d -print -quit)
if [[ -n $other ]]; then
  echo "$other is neither a file nor a folder, which countdown-server refuses." >&2
  exit 1
fi

mapfile -t entries < <(find "$site" -mindepth 1 -maxdepth 1 -printf '%P\n' | LC_ALL=C sort)
tar --create --sort=name --owner=0 --group=0 --numeric-owner --mtime="@${SOURCE_DATE_EPOCH:-0}" \
  --directory="$site" "${entries[@]}" | gzip --no-name --best > "$archive"

# What the server will find: index.html first among the names, each as it will be unpacked.
if ! tar --list --gzip --file="$archive" | grep -qx index.html; then
  echo "$archive has no index.html at its root." >&2
  exit 1
fi
echo "Packed $archive ($(wc -c < "$archive") bytes, sha256 $(sha256sum "$archive" | cut -d' ' -f1)):"
tar --list --gzip --file="$archive"
