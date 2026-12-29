#!/usr/bin/env bash
# Rebuild the browser worker engine on Linux with Emscripten 3.1.74 on PATH.
# Requires cmake 3.31, Ninja, make, pkg-config, curl, tar and sha256sum.
set -euo pipefail
dest="$(cd "$(dirname "$0")/.." && pwd)/src/vendor/qpdf"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

fetch_source() {
  curl --fail --silent --show-error --location --proto '=https' "$1" -o source.tgz
  printf '%s  source.tgz\n' "$2" | sha256sum --check -
  tar -xzf source.tgz
}
fetch_source https://github.com/qpdf/qpdf/releases/download/v12.4.4/qpdf-12.4.4.tar.gz \
  a01a144904e591f075ffb9e9e559efb52996279badd88ac46d662d3bbc5e36ef
fetch_source https://codeload.github.com/madler/zlib/tar.gz/refs/tags/v1.4 \
  4331355048e286908260fdbeaa0b8cf75ceaf2907c75855a093a6487c7032aaa
fetch_source https://codeload.github.com/libjpeg-turbo/libjpeg-turbo/tar.gz/refs/tags/3.2.2 \
  4472c52069c5e42ceb073ecf56cfb88c832227c7e04a6d2b53fe32cd47c7e4d9

export CFLAGS="-Oz -fvisibility=hidden"
export CXXFLAGS="$CFLAGS"
prefix="$PWD/local"
mkdir -p "$prefix"
(
  cd zlib-1.4
  emconfigure ./configure --static --prefix="$prefix"
  emmake make -j4 install
)
emcmake cmake -G Ninja -S libjpeg-turbo-3.2.2 -B jb \
  -DCMAKE_INSTALL_PREFIX="$prefix" -DENABLE_SHARED=OFF -DWITH_SIMD=OFF \
  -DWITH_TURBOJPEG=OFF -DCMAKE_BUILD_TYPE=MinSizeRel
cmake --build jb -j4 --target install
emcmake cmake -G Ninja -S qpdf-12.4.4 -B qb -DCMAKE_INSTALL_PREFIX="$prefix" \
  -DCMAKE_PREFIX_PATH="$prefix" -DCMAKE_CXX_FLAGS="$CXXFLAGS -fexceptions" \
  -DCMAKE_BUILD_TYPE=MinSizeRel -DBUILD_SHARED_LIBS=OFF -DBUILD_STATIC_LIBS=ON \
  -DREQUIRE_CRYPTO_NATIVE=ON
cmake --build qb --target libqpdf -j4
em++ -std=c++20 -fexceptions -Oz -I qpdf-12.4.4/include -I qb/libqpdf \
  qpdf-12.4.4/qpdf/qpdf.cc qb/libqpdf/libqpdf.a "$prefix/lib/libz.a" "$prefix/lib/libjpeg.a" \
  -sWASM_BIGINT -sALLOW_MEMORY_GROWTH -sEXPORTED_RUNTIME_METHODS=callMain,FS \
  -sNO_DISABLE_EXCEPTION_CATCHING -sMODULARIZE -sENVIRONMENT=worker \
  -sINCOMING_MODULE_JS_API=noInitialRun,locateFile,print,printErr -o qpdf.js
sed -i 's/[[:blank:]]*$//' qpdf.js
mkdir -p "$dest"
cp qpdf.js qpdf.wasm qpdf-12.4.4/{LICENSE.txt,NOTICE.md} "$dest/"
cp libjpeg-turbo-3.2.2/{LICENSE.md,README.ijg} "$dest/"
cp zlib-1.4/LICENSE "$dest/zlib-LICENSE.txt"
