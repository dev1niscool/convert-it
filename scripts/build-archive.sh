#!/usr/bin/env bash
# Rebuild the browser-only archive engine on Linux using Emscripten 3.1.74.
# Requires CMake 3.31, Ninja, make, pkg-config, curl, tar and sha256sum.
set -euo pipefail
project="$(cd "$(dirname "$0")/.." && pwd)"
dest="$project/src/vendor/archive"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$project/scripts/archive.c" "$work/"
cd "$work"

fetch_source(){
  local file=${1##*/}
  if ! test -f "$file"; then
    curl --fail --silent --show-error --retry 2 -L --proto '=https' "$1" -o "$file"
  fi
  printf '%s  %s\n' "$2" "$file"|sha256sum --check -
  tar -xf "$file"
}
fetch_source https://github.com/libarchive/libarchive/releases/download/v3.8.12/libarchive-3.8.12.tar.gz 6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454
fetch_source https://github.com/tukaani-project/xz/releases/download/v5.8.5/xz-5.8.5.tar.gz 7393bd41ebac79c9817547f27b599a55db5574978f5902453f5a9e6665fec789
fetch_source https://github.com/facebook/zstd/releases/download/v1.6.0/zstd-1.6.0.tar.gz 2ba599ae2a257976278e7e71e998433a387bfd18aa7b78678229fd5d84f5e9b8
fetch_source https://github.com/lz4/lz4/releases/download/v1.12.0/lz4-1.12.0.tar.gz 90da509d3f0e5d4c6457ab1046a32c986a8e0785ab899086df1cffbcc2220954
fetch_source https://sourceware.org/pub/bzip2/bzip2-1.0.8.tar.gz ab5a03176ee106d3f0fa90e381da478ddae405918153cca248e682cd0c4a2269
fetch_source https://codeload.github.com/madler/zlib/tar.gz/refs/tags/v1.4 4331355048e286908260fdbeaa0b8cf75ceaf2907c75855a093a6487c7032aaa

export CFLAGS="-Oz -fvisibility=hidden"
export CXXFLAGS="$CFLAGS"
prefix="$PWD/local"
mkdir -p "$prefix"/{lib,include}
build_static() {
  local src="$1" label="$2"
  shift 2
  emcmake cmake -S "$src" -B "$label" -G Ninja -DCMAKE_BUILD_TYPE=MinSizeRel -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_FIND_ROOT_PATH="$prefix" -DCMAKE_PREFIX_PATH="$prefix" -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF "$@"
  cmake --build "$label" --parallel 3
  cmake --install "$label"
}
(
  cd zlib-1.4
  emconfigure ./configure --static --prefix="$prefix"
  emmake make -j3 libz.a
  cp zlib.h zconf.h "$prefix/include/"
  cp libz.a "$prefix/lib/"
)
(
  cd bzip2-1.0.8
  emmake make -j3 libbz2.a CC=emcc AR=emar RANLIB=emranlib CFLAGS="$CFLAGS"
  cp bzlib.h "$prefix/include/"
  cp libbz2.a "$prefix/lib/"
)
build_static lz4-1.12.0/build/cmake lz4build -DLZ4_BUILD_CLI=OFF -DLZ4_BUILD_LEGACY_LZ4C=OFF
build_static zstd-1.6.0/build/cmake zstdbuild -DZSTD_BUILD_PROGRAMS=OFF -DZSTD_BUILD_SHARED=OFF -DZSTD_BUILD_STATIC=ON -DZSTD_BUILD_TESTS=OFF -DZSTD_MULTITHREAD_SUPPORT=OFF
build_static xz-5.8.5 xzbuild -DXZ_THREADS=no -DXZ_NLS=OFF -DXZ_DOC=OFF -DXZ_TOOL_XZDEC=OFF -DXZ_TOOL_LZMADEC=OFF -DXZ_TOOL_LZMAINFO=OFF -DXZ_TOOL_XZ=OFF
build_static libarchive-3.8.12 archivebuild -DENABLE_WERROR=OFF -DENABLE_TEST=OFF -DENABLE_TAR=OFF -DENABLE_CAT=OFF -DENABLE_CPIO=OFF -DENABLE_UNZIP=OFF -DENABLE_OPENSSL=OFF -DENABLE_MD=OFF -DENABLE_LIBB2=OFF -DENABLE_LIBXML2=OFF -DENABLE_BSDXML=OFF -DENABLE_EXPAT=OFF -DENABLE_PCREPOSIX=OFF -DENABLE_PCRE2POSIX=OFF -DENABLE_ACL=OFF -DENABLE_XATTR=OFF

emcc archive.c -Ilocal/include -Llocal/lib -larchive -llzma -lzstd -llz4 -lbz2 -lz \
  -Oz -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH=1 \
  -sMAXIMUM_MEMORY=671088640 -sSTACK_SIZE=1048576 -sFILESYSTEM=1 \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=cwrap -o archive.js

mkdir -p "$dest"
sed -i 's/[[:space:]]*$//' archive.js
install -m 644 archive.js archive.wasm "$dest/"
