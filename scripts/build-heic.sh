#!/usr/bin/env bash
# Build the HEIC worker on Linux with Emscripten 3.1.74, CMake and Ninja.
# The wrapper can be relinked with other compatible versions of libheif.
set -euo pipefail
project="$(cd "$(dirname "$0")/.." && pwd)"
work=$(mktemp -d)
dest="$project/src/vendor/heic"
trap 'rm -rf "$work"' EXIT
cp "$project/scripts/heic.cpp" "$work/encoder.cpp"
cd "$work"
fetch_source(){
  local file=${1##*/}
  curl --fail --silent --show-error -L --proto '=https' "$1" -o "$file"
  printf '%s  %s\n' "$2" "$file" | sha256sum --check -
  tar -xzf "$file"
}
fetch_source https://github.com/ultravideo/kvazaar/releases/download/v2.3.2/kvazaar-2.3.2.tar.gz b95d2e20f2b0d8d7ed320055740be2e7a730abe28b153b5a788cfca371cc38b2
fetch_source https://github.com/strukturag/libheif/releases/download/v1.23.7/libheif-1.23.7.tar.gz f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475

prefix="$PWD/local"
emcmake cmake -S kvazaar-2.3.2 -B build -G Ninja \
  -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTS=OFF -DUSE_CRYPTO=OFF \
  -DBUILD_KVAZAAR_BINARY=OFF -DGIT_SUBMODULE=OFF
cmake --build build --parallel 3
cmake --install build

prefix="$PWD/local"
export PKG_CONFIG_PATH="$prefix/lib/pkgconfig"
export PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig"
emcmake cmake -S libheif-1.23.7 -B heif-build -G Ninja \
  -DCMAKE_BUILD_TYPE=MinSizeRel -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_FIND_ROOT_PATH="$prefix" \
  -DCMAKE_PREFIX_PATH="$prefix" -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF \
  -DENABLE_PLUGIN_LOADING=OFF -DENABLE_MULTITHREADING_SUPPORT=OFF \
  -DENABLE_PARALLEL_TILE_DECODING=OFF -DBUILD_DOCUMENTATION=OFF -DWITH_GDK_PIXBUF=OFF \
  -DWITH_LIBDE265=OFF -DWITH_X265=OFF -DWITH_X264=OFF -DWITH_OpenH264_DECODER=OFF \
  -DWITH_AOM_DECODER=OFF -DWITH_AOM_ENCODER=OFF -DWITH_LIBSHARPYUV=OFF \
  -DWITH_EXAMPLES=OFF -DWITH_KVAZAAR=ON -DWITH_KVAZAAR_PLUGIN=OFF \
  -DCMAKE_CXX_FLAGS="-fexceptions"
cmake --build heif-build --parallel 3
cmake --install heif-build

em++ encoder.cpp -std=c++20 -Ilocal/include -Llocal/lib -lheif -lkvazaar -lembind -sDYNAMIC_EXECUTION=0 -O3 \
  -fexceptions -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=536870912 -sSTACK_SIZE=2097152 \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=cwrap -o heic.js
mkdir -p "$dest"
sed -i 's/[[:space:]]*$//' heic.js
install -m 644 heic.js heic.wasm "$dest/"
