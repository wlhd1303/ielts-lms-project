package com.ielts.lms.booking.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class PdfProxyService {

    private static final Pattern DRIVE_FILE_PATTERN = Pattern.compile("/file/d/([a-zA-Z0-9_-]+)");
    private static final Pattern DRIVE_ID_PARAM_PATTERN = Pattern.compile("[?&]id=([a-zA-Z0-9_-]+)");
    private static final Pattern DRIVE_CONFIRM_ACTION_PATTERN = Pattern.compile("action=\"(https://drive\\.usercontent\\.google\\.com/download[^\"]*)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern DRIVE_HIDDEN_INPUT_PATTERN = Pattern.compile("<input[^>]+name=\"(id|export|confirm|uuid)\"[^>]+value=\"([^\"]*)\"", Pattern.CASE_INSENSITIVE);

    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_CONFIRM_HTML_BYTES = 128 * 1024;
    private static final String USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) IELTS-LMS-Platform/1.0";

    private final AudioProxyService audioProxyService;

    /**
     * Chuẩn hóa URL PDF (đặc biệt giải quyết link Google Drive)
     */
    public String resolvePdfUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return null;
        }
        String clean = rawUrl.trim();

        // 1. Kiểm tra nếu là link Google Drive
        String driveFileId = extractGoogleDriveFileId(clean);
        if (driveFileId != null) {
            // Chuyển thành link export download trực tiếp kèm tham số confirm=t để vượt cảnh báo dung lượng
            return "https://drive.google.com/uc?export=download&confirm=t&id=" + driveFileId;
        }

        return clean;
    }

    /**
     * Trích xuất file ID từ link Google Drive
     */
    public String extractGoogleDriveFileId(String url) {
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
     * Tải và stream nội dung PDF inline (tương thích ngược với endpoint proxy viewer).
     */
    public ResponseEntity<Resource> proxyPdfStream(String targetUrl) {
        return proxyPdfStream(targetUrl, false, "exam-material.pdf");
    }

    /**
     * Tải và stream nội dung PDF kèm kiểm tra SSRF trên mọi bước redirect và hỗ trợ attachment/inline.
     */
    public ResponseEntity<Resource> proxyPdfStream(String targetUrl, boolean asAttachment, String downloadFilename) {
        HttpURLConnection connection = null;
        try {
            String resolvedUrl = resolvePdfUrl(targetUrl);
            if (resolvedUrl == null || !audioProxyService.isSafePublicHttpUrl(resolvedUrl)) {
                return ResponseEntity.badRequest().build();
            }

            RedirectResult result = openConnectionFollowingRedirects(resolvedUrl, "");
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
                if (isGoogleDriveHost(result.finalUrl)) {
                    String html;
                    try (InputStream in = connection.getInputStream()) {
                        html = readLimitedBody(in);
                    } finally {
                        connection.disconnect();
                    }
                    connection = null;
                    String confirmUrl = extractDriveConfirmUrl(html);
                    if (confirmUrl != null && audioProxyService.isSafePublicHttpUrl(confirmUrl)) {
                        RedirectResult confirmResult = openConnectionFollowingRedirects(confirmUrl, result.cookies);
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

            MediaType mediaType = inferPdfMediaType(remoteContentType);
            String safeAsciiFilename = sanitizePdfFilename(downloadFilename);

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(mediaType);
            headers.setContentDisposition(
                    asAttachment
                            ? ContentDisposition.attachment().filename(safeAsciiFilename).build()
                            : ContentDisposition.inline().filename(safeAsciiFilename).build()
            );
            long contentLength = connection.getContentLengthLong();
            if (contentLength >= 0) {
                headers.setContentLength(contentLength);
            }
            if (asAttachment) {
                headers.setCacheControl(CacheControl.noStore());
            } else {
                headers.setCacheControl(CacheControl.maxAge(3600, TimeUnit.SECONDS).cachePublic());
            }

            InputStreamResource resource = new InputStreamResource(connection.getInputStream());
            return ResponseEntity.ok()
                    .headers(headers)
                    .body(resource);

        } catch (Exception e) {
            if (connection != null) {
                connection.disconnect();
            }
            log.error("Lỗi khi proxy PDF từ URL {}: {}", targetUrl, e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).build();
        }
    }

    private RedirectResult openConnectionFollowingRedirects(String startUrl, String initialCookies) throws IOException {
        String currentUrl = startUrl;
        String cookies = initialCookies != null ? initialCookies : "";
        HttpURLConnection connection = null;

        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!audioProxyService.isSafePublicHttpUrl(currentUrl)) {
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

    private MediaType inferPdfMediaType(String remoteContentType) {
        if (remoteContentType == null || remoteContentType.trim().isEmpty()) {
            return MediaType.APPLICATION_PDF;
        }
        String cleanType = remoteContentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (cleanType.isEmpty()
                || "application/octet-stream".equals(cleanType)
                || "binary/octet-stream".equals(cleanType)) {
            return MediaType.APPLICATION_PDF;
        }
        try {
            return MediaType.parseMediaType(cleanType);
        } catch (Exception e) {
            return MediaType.APPLICATION_PDF;
        }
    }

    private String sanitizePdfFilename(String rawFilename) {
        String name = (rawFilename == null || rawFilename.trim().isEmpty())
                ? "exam-material.pdf"
                : rawFilename.trim();
        String safe = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safe.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            safe = safe + ".pdf";
        }
        return safe;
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
