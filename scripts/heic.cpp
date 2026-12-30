// SPDX-License-Identifier: MIT
// The browser uses a fresh worker for each file. Each tile is an RGB buffer,
// never a path, a URL, or a command. libheif only writes the result to memory.
#include <libheif/heif.h>
#include <emscripten/emscripten.h>
#include <algorithm>
#include <cstdint>
#include <vector>

namespace {
heif_context *context = nullptr;
heif_encoder *encoder = nullptr;
heif_image_handle *grid = nullptr;
std::vector<uint8_t> result;

heif_error write_bytes(heif_context *, const void *data, size_t size, void *) {
    if (size > 128u * 1024u * 1024u - result.size())
        return {heif_error_Memory_allocation_error, heif_suberror_Unspecified, "Too large"};
    const auto *source = static_cast<const uint8_t *>(data);
    result.insert(result.end(), source, source + size);
    return {heif_error_Ok, heif_suberror_Unspecified, nullptr};
}
}
#define CHECK(fn) do { auto e = (fn); if (e.code != heif_error_Ok) return e.message; } while (0)

extern "C" {
EMSCRIPTEN_KEEPALIVE const char *begin_photo(int w, int h, int columns, int rows) {
    if (context || w < 1 || h < 1 || w > 32768 || h > 32768 ||
        w * h > 64000000 || columns < 1 || rows < 1 || columns > 64 || rows > 64)
        return "Invalid image dimensions.";
    CHECK(heif_init(nullptr));
    context = heif_context_alloc();
    if (!context) return "Memory limit.";
    CHECK(heif_context_get_encoder_for_format(context, heif_compression_HEVC, &encoder));
    CHECK(heif_encoder_set_lossy_quality(encoder, 57));
    if (columns > 1 || rows > 1) {
        CHECK(heif_context_add_grid_image(context, w, h, columns, rows, nullptr, &grid));
        CHECK(heif_context_set_primary_image(context, grid));
    }
    return "";
}

EMSCRIPTEN_KEEPALIVE const char *encode_tile(const uint8_t *rgba, int width, int height, int col, int row) {
    if (!encoder || !rgba || width <= 0 || height <= 0 || width > 1024 || height > 1024)
        return "Invalid image tile.";
    heif_image *image = nullptr;
    CHECK(heif_image_create(width, height, heif_colorspace_RGB, heif_chroma_interleaved_RGB, &image));
    CHECK(heif_image_add_plane(image, heif_channel_interleaved, width, height, 8));
    size_t stride = 0;
    uint8_t *pixels = heif_image_get_plane2(image, heif_channel_interleaved, &stride);
    if (!pixels) return "Memory limit.";
    for (int y = 0; y < height; ++y) {
        uint8_t *dest = pixels + y * stride;
        for (int x = 0; x < width; ++x) {
            *dest++ = *rgba++;
            *dest++ = *rgba++;
            *dest++ = *rgba++;
            ++rgba;
        }
    }
    if (grid) {
        CHECK(heif_context_add_image_tile(context, grid, col, row, image, encoder));
    } else {
        CHECK(heif_context_encode_image(context, image, encoder, nullptr, nullptr));
    }
    heif_image_release(image);
    return "";
}

EMSCRIPTEN_KEEPALIVE const char *finish_photo() {
    heif_writer writer{1, write_bytes};
    CHECK(heif_context_write(context, &writer, nullptr));
    if (grid) heif_image_handle_release(grid);
    heif_encoder_release(encoder);
    heif_context_free(context);
    heif_deinit();
    return "";
}
EMSCRIPTEN_KEEPALIVE const uint8_t *photo_bytes() { return result.data(); }
EMSCRIPTEN_KEEPALIVE size_t photo_length() { return result.size(); }
}
