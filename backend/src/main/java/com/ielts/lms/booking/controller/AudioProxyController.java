package com.ielts.lms.booking.controller;

import com.ielts.lms.booking.service.AudioProxyService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/booking/audio-proxy")
@RequiredArgsConstructor
public class AudioProxyController {

    private final AudioProxyService audioProxyService;

    /**
     * Proxy stream audio hỗ trợ HTTP Range (seeking) và link Google Drive
     */
    @GetMapping
    public ResponseEntity<Resource> proxyAudio(
            @RequestParam("url") String url,
            @RequestHeader(value = "Range", required = false) String rangeHeader) {
        return audioProxyService.proxyAudioStream(url, rangeHeader);
    }
}
