package com.example.demo.controller;

import com.example.demo.service.ClinicalSummarySentenceService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/patients/clinical-sentences")
public class ClinicalSummarySentenceController {

    @Autowired
    private ClinicalSummarySentenceService sentenceService;

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> listSentences(
            @RequestParam(defaultValue = "false") boolean activeOnly) {
        try {
            return ResponseEntity.ok(sentenceService.listSentences(activeOnly));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Collections.emptyList());
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createSentence(@RequestBody Map<String, String> body) {
        try {
            String sentence = body.get("sentence");
            String status = body.getOrDefault("status", "Active");
            return ResponseEntity.status(HttpStatus.CREATED).body(sentenceService.createSentence(sentence, status));
        } catch (IllegalStateException dup) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", dup.getMessage()));
        } catch (IllegalArgumentException bad) {
            return ResponseEntity.badRequest().body(Map.of("error", bad.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateSentence(
            @PathVariable Long id,
            @RequestBody Map<String, String> body) {
        try {
            String sentence = body.get("sentence");
            String status = body.getOrDefault("status", "Active");
            return ResponseEntity.ok(sentenceService.updateSentence(id, sentence, status));
        } catch (IllegalStateException dup) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", dup.getMessage()));
        } catch (IllegalArgumentException bad) {
            return ResponseEntity.badRequest().body(Map.of("error", bad.getMessage()));
        } catch (NoSuchElementException missing) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", missing.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteSentence(@PathVariable Long id) {
        try {
            boolean deleted = sentenceService.deleteSentence(id);
            if (!deleted) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Sentence not found."));
            }
            return ResponseEntity.ok(Map.of("deleted", true, "id", id));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", e.getMessage()));
        }
    }
}
