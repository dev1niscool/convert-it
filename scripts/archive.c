// Browser-only archive transcoder. Nothing is extracted into a filesystem.
// The worker calls repack once and terminates after copying the result.
#include <archive.h>
#include <archive_entry.h>
#include <emscripten/emscripten.h>
#include <locale.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

#define MIB (1024u * 1024u)
#define MAX_EXPANDED (128u * MIB)
#define MAX_PACKED (160u * MIB)
#define MAX_ENTRIES 5000

struct buffer {
    unsigned char *data;
    size_t used, capacity;
};
static struct buffer result;
static char *names[MAX_ENTRIES];

static int append(struct buffer *buf, const void *src, size_t len, size_t limit) {
    if (len > limit - buf->used) return 0;
    if (buf->used + len > buf->capacity) {
        size_t n = buf->capacity ? buf->capacity : 65536;
        while (n < buf->used + len) n *= 2;
        if (n > limit) n = limit;
        void *tmp = realloc(buf->data, n);
        if (!tmp) return 0;
        buf->data = tmp;
        buf->capacity = n;
    }
    if (len) memcpy(buf->data + buf->used, src, len);
    buf->used += len;
    return 1;
}

static la_ssize_t write_block(struct archive *a, void *ctx, const void *src, size_t size) {
    (void)a;
    (void)ctx;
    return append(&result, src, size, MAX_PACKED) ? (la_ssize_t)size : -1;
}

static int safe_path(const char *path) {
    if (!path || !*path || strlen(path) > 1024) return 0;
    const char *start = path;
    for (const char *p = path; ; ++p) {
        if (*p == '/' || *p == '\0') {
            if (p == start || p[-1] == '.' || p[-1] == ' ') return 0;
            if (!*p || !p[1]) return 1;
            start = p + 1;
        } else if (*p == '\\' || *p == ':' || (unsigned char)*p < 32) return 0;
    }
}

static void enable_filters(struct archive *a) {
    // Opt in to compiled-in formats only. No disk, programs, links or playlists.
    archive_read_support_filter_none(a);
    archive_read_support_filter_gzip(a);
    archive_read_support_filter_bzip2(a);
    archive_read_support_filter_xz(a);
    archive_read_support_filter_lzma(a);
    archive_read_support_filter_lzip(a);
    archive_read_support_filter_lz4(a);
    archive_read_support_filter_zstd(a);
    archive_read_support_filter_compress(a);
    archive_read_support_filter_rpm(a);
    archive_read_support_filter_uu(a);

}

static void enable_readers(struct archive *a) {
    enable_filters(a);
    archive_read_support_format_7zip(a);
    archive_read_support_format_ar(a);
    archive_read_support_format_cab(a);
    archive_read_support_format_cpio(a);
    archive_read_support_format_iso9660(a);
    archive_read_support_format_lha(a);
    archive_read_support_format_rar(a);
    archive_read_support_format_rar5(a);
    archive_read_support_format_tar(a);
    archive_read_support_format_zip(a);
    archive_read_support_format_warc(a);
}

static int writer(struct archive *a, const char *name) {
    if (!strcmp(name, "zip")) return archive_write_set_format_zip(a);
    if (!strcmp(name, "7zip")) return archive_write_set_format_7zip(a);
    if (!strcmp(name, "pax_restricted")) return archive_write_set_format_pax_restricted(a);
    if (!strcmp(name, "cpio_newc")) return archive_write_set_format_cpio_newc(a);
    if (!strcmp(name, "iso9660")) return archive_write_set_format_iso9660(a);
    return ARCHIVE_FATAL;
}

static int compressor(struct archive *a, const char *name) {
    if (!strcmp(name, "gzip")) return archive_write_add_filter_gzip(a);
    if (!strcmp(name, "bzip2")) return archive_write_add_filter_bzip2(a);
    if (!strcmp(name, "xz")) return archive_write_add_filter_xz(a);
    if (!strcmp(name, "zstd")) return archive_write_add_filter_zstd(a);
    if (!strcmp(name, "lz4")) return archive_write_add_filter_lz4(a);
    if (!strcmp(name, "lzip")) return archive_write_add_filter_lzip(a);
    if (!strcmp(name, "lzma")) return archive_write_add_filter_lzma(a);
    if (!strcmp(name, "compress")) return archive_write_add_filter_compress(a);
    return ARCHIVE_FATAL;
}

EMSCRIPTEN_KEEPALIVE uintptr_t output_pointer(void) { return (uintptr_t)result.data; }
EMSCRIPTEN_KEEPALIVE size_t output_size(void) { return result.used; }

#define STOP(reason) do { error = reason; goto done; } while (0)
EMSCRIPTEN_KEEPALIVE const char *repack(const void *bytes, size_t length, const char *format,
                                         const char *filter, const char *raw_name) {
    setlocale(LC_CTYPE, "C.UTF-8");
    const char *error = "";
    struct archive *in = archive_read_new(), *out = archive_write_new();
    struct archive_entry *item, *copy = NULL;
    size_t entries = 0, total = 0;
    struct buffer file = {0};
    unsigned char chunk[65536];
    int status;
    if (!in || !out) STOP("Not enough memory for this archive.");
    enable_readers(in);
    if (*raw_name) archive_read_support_format_raw(in);
    if (archive_read_open_memory(in, bytes, length) != ARCHIVE_OK)
        STOP("Could not open the archive. Check its format and compression.");
    if (writer(out, format) != ARCHIVE_OK ||
        (*filter && compressor(out, filter) != ARCHIVE_OK))
        STOP("This archive output is unavailable.");
    archive_write_set_bytes_in_last_block(out, 1);
    if (archive_write_open(out, NULL, NULL, write_block, NULL) != ARCHIVE_OK)
        STOP("Could not start the archive writer.");

    while ((status = archive_read_next_header(in, &item)) == ARCHIVE_OK) {
        if (entries == MAX_ENTRIES) STOP("Use an archive with at most 5,000 entries.");
        int dir = archive_entry_filetype(item) == AE_IFDIR;
        if ((!dir && archive_entry_filetype(item) != AE_IFREG) ||
            archive_entry_hardlink(item) || archive_entry_symlink(item) ||
            archive_entry_is_encrypted(item) > 0)
            STOP("Encrypted, linked and special archive entries are unsupported.");

        const char *path = archive_entry_pathname_utf8(item);
        if (!path) path = archive_entry_pathname(item);
        if (archive_format(in) == ARCHIVE_FORMAT_RAW) {
            if (archive_filter_code(in, 0) == ARCHIVE_FILTER_NONE)
                STOP("This file is not a supported compressed stream.");
            path = raw_name;
        }
        if (dir && path && (!strcmp(path, ".") || !strcmp(path, "./"))) continue;
        while (path && path[0] == '.' && path[1] == '/') path += 2;
        if (!safe_path(path)) STOP("This archive contains an unsafe or unsupported path.");
        for (size_t i = 0; i < entries; ++i)
            if (!strcasecmp(names[i], path)) STOP("This archive contains duplicate paths.");
        names[entries] = strdup(path);
        if (!names[entries++]) STOP("Not enough memory for entry names.");

        file.used = 0;
        if (archive_entry_size_is_set(item) &&
            (uint64_t)archive_entry_size(item) > MAX_EXPANDED - total)
            STOP("Expanded archives must be 128 MiB or smaller.");
        if (!dir) {
            la_ssize_t count;
            while ((count = archive_read_data(in, chunk, sizeof chunk)) > 0) {
                if ((size_t)count > MAX_EXPANDED - total ||
                    !append(&file, chunk, (size_t)count, MAX_EXPANDED))
                    STOP("Expanded archives must be 128 MiB or smaller.");
                total += (size_t)count;
            }
            if (count < 0 || (archive_entry_size_is_set(item) &&
                file.used != (size_t)archive_entry_size(item)))
                STOP("A member is damaged, encrypted or uses an unsupported codec.");
        }
        copy = archive_entry_new();
        if (!copy) STOP("Not enough memory for this archive.");
        archive_entry_set_pathname(copy, names[entries - 1]);
        archive_entry_set_filetype(copy, dir ? AE_IFDIR : AE_IFREG);
        archive_entry_set_perm(copy, dir ? 0755 : 0644);
        archive_entry_set_size(copy, file.used);
        if (archive_entry_mtime_is_set(item))
            archive_entry_set_mtime(copy, archive_entry_mtime(item), 0);
        if (archive_write_header(out, copy) != ARCHIVE_OK ||
            (file.used && archive_write_data(out, file.data, file.used) != (la_ssize_t)file.used) ||
            archive_write_finish_entry(out) != ARCHIVE_OK)
            STOP("A file could not be stored in this format. Try ZIP or TAR.");
        archive_entry_free(copy);
        copy = NULL;
    }
    if (status != ARCHIVE_EOF || archive_read_close(in) != ARCHIVE_OK)
        STOP("This archive is damaged, encrypted or unsupported.");
    if (!entries) STOP("This archive is empty.");
    if (archive_write_close(out) != ARCHIVE_OK || !result.used)
        STOP("Could not finish the archive. Try a smaller file.");
done:
    if (out && *error) archive_write_fail(out);
    if (copy) archive_entry_free(copy);
    if (out) archive_write_free(out);
    if (in) archive_read_free(in);
    free(file.data);
    for (size_t i = 0; i < entries; ++i) free(names[i]);
    return error;
}

// Raw compression stores one unmodified byte stream, without a TAR archive.
EMSCRIPTEN_KEEPALIVE const char *wrap(const void *bytes, size_t length, const char *filter) {
    const char *error = "";
    struct archive *out = archive_write_new();
    struct archive_entry *entry = archive_entry_new();
    if (!out || !entry || length > MAX_EXPANDED)
        STOP("Single-file compression supports files up to 128 MiB.");
    if (archive_write_set_format_raw(out) != ARCHIVE_OK ||
        compressor(out, filter) != ARCHIVE_OK)
        STOP("Unsupported compression.");
    archive_write_set_bytes_in_last_block(out, 1);
    archive_entry_set_filetype(entry, AE_IFREG);
    archive_entry_set_pathname(entry, "data");
    archive_entry_set_size(entry, length);
    if (archive_write_open(out, NULL, NULL, write_block, NULL) != ARCHIVE_OK ||
        archive_write_header(out, entry) != ARCHIVE_OK ||
        archive_write_data(out, bytes, length) != (la_ssize_t)length ||
        archive_write_finish_entry(out) != ARCHIVE_OK ||
        archive_write_close(out) != ARCHIVE_OK)
        STOP("Unable to compress this file.");
done:
    if (out && *error) archive_write_fail(out);
    if (entry) archive_entry_free(entry);
    if (out) archive_write_free(out);
    return error;
}

EMSCRIPTEN_KEEPALIVE const char *unwrap(const void *bytes, size_t length) {
    const char *error = "";
    struct archive *in = archive_read_new();
    struct archive_entry *entry = NULL;
    unsigned char chunk[65536];
    la_ssize_t count;
    if (!in) STOP("Not enough memory.");
    enable_filters(in);
    archive_read_support_format_raw(in);
    if (archive_read_open_memory(in, bytes, length) != ARCHIVE_OK ||
        archive_read_next_header(in, &entry) != ARCHIVE_OK ||
        archive_filter_code(in, 0) == ARCHIVE_FILTER_NONE)
        STOP("This file is not a compressed stream.");
    while ((count = archive_read_data(in, chunk, sizeof chunk)) > 0)
        if (!append(&result, chunk, (size_t)count, MAX_EXPANDED))
            STOP("Expanded files must be 128 MiB or smaller.");
    if (count < 0 || archive_read_close(in) != ARCHIVE_OK)
        STOP("Cannot read the complete compressed stream.");
done:
    if (in) archive_read_free(in);
    return error;
}
