package com.ielts.lms.booking;

import com.ielts.lms.booking.service.AudioProxyService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import static org.junit.jupiter.api.Assertions.*;

public class AudioProxyServiceTest {

    private final AudioProxyService audioProxyService = new AudioProxyService();

    @Test
    @DisplayName("1. Chuẩn hóa URL Audio Google Drive và URL trực tiếp")
    void testResolveAudioUrl() {
        assertNull(audioProxyService.resolveAudioUrl(null));
        assertNull(audioProxyService.resolveAudioUrl("   "));

        assertEquals(
                "https://drive.google.com/uc?export=download&confirm=t&id=1AbCdEfGhIjKlMnOp",
                audioProxyService.resolveAudioUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")
        );
        assertEquals(
                "https://drive.google.com/uc?export=download&confirm=t&id=9XyZ_123-abc",
                audioProxyService.resolveAudioUrl("https://drive.google.com/open?id=9XyZ_123-abc")
        );
        assertEquals(
                "https://cdn.example.com/audio/listening-part1.mp3",
                audioProxyService.resolveAudioUrl("  https://cdn.example.com/audio/listening-part1.mp3  ")
        );
    }

    @Test
    @DisplayName("2. Kiểm tra SSRF guard chặn localhost, private IP, link-local metadata, non-HTTP và cho phép public IP")
    void testIsSafePublicHttpUrl() {
        assertFalse(audioProxyService.isSafePublicHttpUrl(null));
        assertFalse(audioProxyService.isSafePublicHttpUrl(""));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://127.0.0.1/test"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://localhost:8080/test"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://169.254.169.254/latest"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://metadata.google.internal/computeMetadata/v1/"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://192.168.1.5/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://10.0.0.1/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://100.64.0.1/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://0.0.0.0/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[::1]/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[fd00:ec2::254]/latest"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[fc00::1]/a.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://server.local/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("file:///etc/passwd"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("ftp://8.8.8.8/audio.mp3"));

        // Literal public IP kiểm tra được ngay cả trong môi trường offline không có DNS
        assertTrue(audioProxyService.isSafePublicHttpUrl("https://8.8.8.8/audio.mp3"));
    }

    @Test
    @DisplayName("3. Proxy từ chối 400 Bad Request với URL không an toàn hoặc Range header sai định dạng")
    void testProxyAudioStreamRejectsUnsafeInputs() {
        ResponseEntity<Resource> loopbackResp = audioProxyService.proxyAudioStream("http://127.0.0.1/test.mp3", null);
        assertEquals(HttpStatus.BAD_REQUEST, loopbackResp.getStatusCode());

        ResponseEntity<Resource> metadataResp = audioProxyService.proxyAudioStream("http://169.254.169.254/latest", null);
        assertEquals(HttpStatus.BAD_REQUEST, metadataResp.getStatusCode());

        ResponseEntity<Resource> fileResp = audioProxyService.proxyAudioStream("file:///etc/passwd", null);
        assertEquals(HttpStatus.BAD_REQUEST, fileResp.getStatusCode());

        ResponseEntity<Resource> badRangeResp = audioProxyService.proxyAudioStream("https://8.8.8.8/audio.mp3", "bytes=abc-def");
        assertEquals(HttpStatus.BAD_REQUEST, badRangeResp.getStatusCode());
    }
}
