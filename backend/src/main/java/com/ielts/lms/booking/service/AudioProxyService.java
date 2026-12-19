package com.ielts.lms.booking.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@Slf4j
public class AudioProxyService {

    private static final Pattern DRIVE_FILE_PATTERN = Pattern.compile("/file/d/([a-zA-Z0-9_-]+)");
    private static final Pattern DRIVE_ID_PARAM_PATTERN = Pattern.compile("[?&]id=([a-zA-Z0-9_-]+)");
    private static final Pattern VALID_RANGE_PATTERN = Pattern.compile("^bytes=\\d*-\\d*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern DRIVE_CONFIRM_ACTION_PATTERN = Pattern.compile("action=\"(https://drive\\.usercontent\\.google\\.com/download[^\"]*)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern DRIVE_HIDDEN_INPUT_PATTERN = Pattern.compile("<input[^>]+name=\"(id|export|confirm|uuid)\"[^>]+value=\"([^\"]*)\"", Pattern.CASE_INSENSITIVE);

    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_CONFIRM_HTML_BYTES = 128 * 1024;
    private static final String USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) IELTS-LMS-Platform/1.0";

    /**
     * Chuẩn hóa URL audio (chuyển đổi link Google Drive sang link tải trực tiếp).
     */
    public String resolveAudioUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return null;
        }
        String clean = rawUrl.trim();
        String driveFileId = extractGoogleDriveFileId(clean);
        if (driveFileId != null) {
            return "https://drive.google.com/uc?export=download&confirm=t&id=" + driveFileId;
        }
        return clean;
    }

    private String extractGoogleDriveFileId(String url) {
        if (!url.contains("drive.google.com") && !url.contains("docs.google.com")) {
            return null;
        }
        Matcher matcher1 = DRIVE_FILE_PATTERN.matcher(url);
        if (matcher1.find()) {
            return matcher1.group(1);
        }
        Matcher matcher2 = DRIVE_ID_PARAM_PATTERN.matcher(url);
        if (matcher2.find()) {
            return matcher2.group(1);
        }
        return null;
    }

    /**
     * Kiểm tra URL có phải HTTP/HTTPS công khai an toàn (chống SSRF vào localhost, mạng nội bộ, metadata cloud).
     */
    public boolean isSafePublicHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return false;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            String scheme = uri.getScheme();
            if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
                return false;
            }
            String host = uri.getHost();
            if (host == null || host.trim().isEmpty()) {
                return false;
            }

            String normalizedHost = host.trim().toLowerCase(Locale.ROOT);
            while (normalizedHost.endsWith(".")) {
                normalizedHost = normalizedHost.substring(0, normalizedHost.length() - 1);
            }
            if (normalizedHost.isEmpty()) {
                return false;
            }

            // Loại trừ trực tiếp các host nội bộ / cloud metadata phổ biến
            if ("localhost".equals(normalizedHost)
                    || normalizedHost.endsWith(".localhost")
                    || normalizedHost.endsWith(".local")
                    || "metadata.google.internal".equals(normalizedHost)
                    || "169.254.169.254".equals(normalizedHost)) {
                return false;
            }

            InetAddress[] addresses = InetAddress.getAllByName(normalizedHost);
            if (addresses == null || addresses.length == 0) {
                return false;
            }
            for (InetAddress addr : addresses) {
                if (addr.isAnyLocalAddress()
                        || addr.isLoopbackAddress()
                        || addr.isSiteLocalAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isMulticastAddress()
                        || isDisallowedIpRange(addr.getAddress())) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isDisallowedIpRange(byte[] b) {
        if (b == null) {
            return true;
        }
        if (b.length == 4) {
            int b0 = b[0] & 0xFF;
            int b1 = b[1] & 0xFF;
            // 0.0.0.0/8 ("this network")
            if (b0 == 0) {
                return true;
            }
            // 100.64.0.0/10 (Carrier-grade NAT / Shared Address Space)
            if (b0 == 100 && (b1 & 0xC0) == 64) {
                return true;
            }
            // 198.18.0.0/15 (Benchmarking)
            if (b0 == 198 && (b1 == 18 || b1 == 19)) {
                return true;
            }
            return false;
        }
        if (b.length == 16) {
            // fc00::/7 (IPv6 Unique Local Addresses: fc00:: - fdff::)
            if ((b[0] & 0xFE) == 0xFC) {
                return true;
            }
        }
        return false;
    }

    /**
     * Proxy stream audio kèm hỗ trợ HTTP Range (206 Partial Content) và kiểm tra SSRF trên mọi bước redirect.
     */
    public ResponseEntity<Resource> proxyAudioStream(String targetUrl, String rangeHeader) {
        return proxyAudioStream(targetUrl, rangeHeader, false, null);
    }

    /**
     * Proxy stream audio kèm tùy chọn tải xuống dạng attachment (no-store, filename an toàn kèm phần mở rộng).
     */
    public ResponseEntity<Resource> proxyAudioStream(
            String targetUrl,
            String rangeHeader,
            boolean asAttachment,
            String downloadFilename
    ) {
        HttpURLConnection connection = null;
        try {
            String resolvedUrl = resolveAudioUrl(targetUrl);
            if (resolvedUrl == null || !isSafePublicHttpUrl(resolvedUrl)) {
                return ResponseEntity.badRequest().build();
            }

            String validatedRange = null;
            if (rangeHeader != null && !rangeHeader.trim().isEmpty()) {
                String trimmedRange = rangeHeader.trim();
                if (!VALID_RANGE_PATTERN.matcher(trimmedRange).matches()) {
                    return ResponseEntity.badRequest().build();
                }
                validatedRange = trimmedRange.toLowerCase(Locale.ROOT);
            }

            RedirectResult result = openConnectionFollowingRedirects(resolvedUrl, validatedRange, "");
            if (result.badRequest) {
                return ResponseEntity.badRequest().build();
            }
            connection = result.connection;
            if (connection == null) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
            }

            int status = connection.getResponseCode();
            if (status >= 400 || isRedirectStatus(status)) {
                connection.disconnect();
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
            }

            String remoteContentType = connection.getContentType();
            if (isHtmlContentType(remoteContentType)) {
                // Nếu là trang cảnh báo dung lượng Google Drive, thử tách link xác nhận tải xuống 1 lần
                if (isGoogleDriveHost(result.finalUrl)) {
                    String html;
                    try (InputStream in = connection.getInputStream()) {
                        html = readLimitedBody(in);
                    } finally {
                        connection.disconnect();
                    }
                    connection = null;
                    String confirmUrl = extractDriveConfirmUrl(html);
                    if (confirmUrl != null && isSafePublicHttpUrl(confirmUrl)) {
                        RedirectResult confirmResult = openConnectionFollowingRedirects(confirmUrl, validatedRange, result.cookies);
                        if (confirmResult.badRequest) {
                            return ResponseEntity.badRequest().build();
                        }
                        connection = confirmResult.connection;
                        if (connection != null) {
                            status = connection.getResponseCode();
                            remoteContentType = connection.getContentType();
                            result = confirmResult;
                        }
                    }
                }

                if (connection == null || status >= 400 || isRedirectStatus(status) || isHtmlContentType(remoteContentType)) {
                    if (connection != null) {
                        connection.disconnect();
                    }
                    return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
                }
            }

            MediaType mediaType = inferAudioMediaType(remoteContentType, result.finalUrl);

            HttpHeaders headers = new HttpHeaders();
            applyAudioResponseHeaders(headers, mediaType, asAttachment, downloadFilename);

            long contentLength = connection.getContentLengthLong();
            if (contentLength >= 0) {
                headers.setContentLength(contentLength);
            }

            String contentRange = connection.getHeaderField("Content-Range");
            if (contentRange != null && !contentRange.trim().isEmpty()) {
                headers.set("Content-Range", contentRange.trim());
            }

            HttpStatus responseStatus = (status == HttpURLConnection.HTTP_PARTIAL)
                    ? HttpStatus.PARTIAL_CONTENT
                    : HttpStatus.OK;

            InputStreamResource resource = new InputStreamResource(connection.getInputStream());
            return ResponseEntity.status(responseStatus)
                    .headers(headers)
                    .body(resource);

        } catch (Exception e) {
            if (connection != null) {
                connection.disconnect();
            }
            log.error("Lỗi khi proxy audio từ URL {}: {}", targetUrl, e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
        }
    }

    private RedirectResult openConnectionFollowingRedirects(String startUrl, String rangeHeader, String initialCookies) throws IOException {
        String currentUrl = startUrl;
        String cookies = initialCookies != null ? initialCookies : "";
        HttpURLConnection connection = null;

        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!isSafePublicHttpUrl(currentUrl)) {
                if (connection != null) {
                    connection.disconnect();
                }
                return new RedirectResult(null, currentUrl, cookies, true);
            }

            URL url = URI.create(currentUrl).toURL();
            connection = (HttpURLConnection) url.openConnection();
            try {
                connection.setRequestProperty("User-Agent", USER_AGENT);
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                if (rangeHeader != null) {
                    connection.setRequestProperty("Range", rangeHeader);
                }
                if (!cookies.isEmpty()) {
                    connection.setRequestProperty("Cookie", cookies);
                }

                int status = connection.getResponseCode();
                cookies = mergeCookies(cookies, connection.getHeaderFields().get("Set-Cookie"));

                if (isRedirectStatus(status)) {
                    String location = connection.getHeaderField("Location");
                    if (location == null || location.trim().isEmpty() || hop == MAX_REDIRECTS) {
                        return new RedirectResult(connection, currentUrl, cookies, false);
                    }
                    String nextUrl = URI.create(currentUrl).resolve(location.trim()).toString();
                    connection.disconnect();
                    connection = null;
                    currentUrl = nextUrl;
                } else {
                    return new RedirectResult(connection, currentUrl, cookies, false);
                }
            } catch (Exception ex) {
                connection.disconnect();
                throw ex;
            }
        }
        return new RedirectResult(connection, currentUrl, cookies, false);
    }

    private boolean isRedirectStatus(int status) {
        return status == HttpURLConnection.HTTP_MOVED_TEMP
                || status == HttpURLConnection.HTTP_MOVED_PERM
                || status == HttpURLConnection.HTTP_SEE_OTHER
                || status == 307
                || status == 308;
    }

    private boolean isHtmlContentType(String contentType) {
        return contentType != null && contentType.toLowerCase(Locale.ROOT).trim().startsWith("text/html");
    }

    private boolean isGoogleDriveHost(String url) {
        if (url == null || url.trim().isEmpty()) {
            return false;
        }
        try {
            String host = URI.create(url.trim()).getHost();
            if (host == null) {
                return false;
            }
            String lowerHost = host.trim().toLowerCase(Locale.ROOT);
            while (lowerHost.endsWith(".")) {
                lowerHost = lowerHost.substring(0, lowerHost.length() - 1);
            }
            return "drive.google.com".equals(lowerHost)
                    || "docs.google.com".equals(lowerHost)
                    || "drive.usercontent.google.com".equals(lowerHost)
                    || lowerHost.endsWith(".googleusercontent.com");
        } catch (Exception e) {
            return false;
        }
    }

    private String mergeCookies(String existing, List<String> setCookieHeaders) {
        if (setCookieHeaders == null || setCookieHeaders.isEmpty()) {
            return existing;
        }
        StringBuilder sb = new StringBuilder(existing != null ? existing : "");
        for (String header : setCookieHeaders) {
            if (header == null || header.trim().isEmpty()) continue;
            String cookiePair = header.split(";", 2)[0].trim();
            if (cookiePair.isEmpty()) continue;
            if (sb.length() > 0) {
                sb.append("; ");
            }
            sb.append(cookiePair);
        }
        return sb.toString();
    }

    private String readLimitedBody(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int total = 0;
        int read;
        while (total < MAX_CONFIRM_HTML_BYTES && (read = in.read(buf, 0, Math.min(buf.length, MAX_CONFIRM_HTML_BYTES - total))) != -1) {
            out.write(buf, 0, read);
            total += read;
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    private String extractDriveConfirmUrl(String html) {
        if (html == null || html.isEmpty()) return null;
        Matcher actionMatcher = DRIVE_CONFIRM_ACTION_PATTERN.matcher(html);
        if (!actionMatcher.find()) {
            return null;
        }
        String base = actionMatcher.group(1).replace("&amp;", "&");
        StringBuilder params = new StringBuilder();
        Matcher inputMatcher = DRIVE_HIDDEN_INPUT_PATTERN.matcher(html);
        while (inputMatcher.find()) {
            String key = inputMatcher.group(1);
            String val = inputMatcher.group(2);
            if (params.length() > 0) {
                params.append("&");
            }
            params.append(key).append("=").append(val);
        }
        if (params.length() == 0) {
            return base;
        }
        return base + (base.contains("?") ? "&" : "?") + params;
    }

    public void applyAudioResponseHeaders(
            HttpHeaders headers,
            MediaType mediaType,
            boolean asAttachment,
            String downloadFilename
    ) {
        headers.setContentType(mediaType);
        headers.set("Accept-Ranges", "bytes");
        if (asAttachment) {
            headers.setCacheControl(CacheControl.noStore());
            String finalFilename = resolveAttachmentFilename(downloadFilename, mediaType);
            headers.setContentDisposition(ContentDisposition.attachment().filename(finalFilename).build());
        } else {
            headers.setCacheControl(CacheControl.maxAge(3600, TimeUnit.SECONDS).cachePublic());
            headers.setContentDisposition(ContentDisposition.inline().build());
        }
    }

    public String sanitizeAudioFilename(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "Audio_IELTS";
        }
        String replaced = raw.trim().replace('đ', 'd').replace('Đ', 'D');
        String normalized = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String noMarks = normalized.replaceAll("\\p{M}+", "");
        String safe = noMarks.replaceAll("[^a-zA-Z0-9._-]+", "_");
        while (safe.contains("..")) {
            safe = safe.replace("..", "_");
        }
        safe = safe.replaceAll("_+", "_").replaceAll("^[_.]+|[_.]+$", "");
        return safe.isEmpty() ? "Audio_IELTS" : safe;
    }

    public String resolveAttachmentFilename(String downloadFilename, MediaType mediaType) {
        String baseName = sanitizeAudioFilename(downloadFilename);
        String lower = baseName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp3")
                || lower.endsWith(".wav")
                || lower.endsWith(".m4a")
                || lower.endsWith(".ogg")
                || lower.endsWith(".aac")
                || lower.endsWith(".flac")) {
            return baseName;
        }
        String ext = ".mp3";
        if (mediaType != null) {
            String mime = (mediaType.getType() + "/" + mediaType.getSubtype()).toLowerCase(Locale.ROOT);
            switch (mime) {
                case "audio/wav":
                case "audio/x-wav":
                    ext = ".wav";
                    break;
                case "audio/mp4":
                case "audio/x-m4a":
                    ext = ".m4a";
                    break;
                case "audio/ogg":
                    ext = ".ogg";
                    break;
                case "audio/aac":
                    ext = ".aac";
                    break;
                case "audio/flac":
                    ext = ".flac";
                    break;
                case "audio/mpeg":
                default:
                    ext = ".mp3";
                    break;
            }
        }
        return baseName + ext;
    }

    private MediaType inferAudioMediaType(String remoteContentType, String url) {
        String cleanType = "";
        if (remoteContentType != null) {
            cleanType = remoteContentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        }

        if (cleanType.startsWith("audio/")) {
            try {
                return MediaType.parseMediaType(cleanType);
            } catch (Exception ignored) {
                // fall through to extension inference
            }
        }

        if (cleanType.isEmpty()
                || "application/octet-stream".equals(cleanType)
                || "binary/octet-stream".equals(cleanType)) {
            String pathOnly = url != null ? url.split("\\?", 2)[0].toLowerCase(Locale.ROOT) : "";
            if (pathOnly.endsWith(".wav")) {
                return MediaType.parseMediaType("audio/wav");
            }
            if (pathOnly.endsWith(".ogg")) {
                return MediaType.parseMediaType("audio/ogg");
            }
            if (pathOnly.endsWith(".m4a")) {
                return MediaType.parseMediaType("audio/mp4");
            }
            return MediaType.parseMediaType("audio/mpeg");
        }

        try {
            return MediaType.parseMediaType(cleanType);
        } catch (Exception e) {
            return MediaType.parseMediaType("audio/mpeg");
        }
    }

    private static final class RedirectResult {
        final HttpURLConnection connection;
        final String finalUrl;
        final String cookies;
        final boolean badRequest;

        RedirectResult(HttpURLConnection connection, String finalUrl, String cookies, boolean badRequest) {
            this.connection = connection;
            this.finalUrl = finalUrl;
            this.cookies = cookies;
            this.badRequest = badRequest;
        }
    }
}
