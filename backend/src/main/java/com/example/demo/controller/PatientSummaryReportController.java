package com.example.demo.controller;

import com.example.demo.service.PatientSummaryReportService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/patients/summary-reports")
public class PatientSummaryReportController {

    @Autowired
    private PatientSummaryReportService reportService;

    @GetMapping
    public ResponseEntity<Map<String, Object>> getReports(
            @RequestParam(required = false) String patientId,
            @RequestParam(required = false) String search) {
        try {
            if (patientId != null && !patientId.trim().isEmpty()) {
                Map<String, Object> report = reportService.getByPatientId(patientId);
                Map<String, Object> res = new LinkedHashMap<>();
                res.put("success", true);
                res.put("report", report);
                return ResponseEntity.ok(res);
            }
            List<Map<String, Object>> reports = reportService.listReports(search);
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("success", true);
            res.put("reports", reports);
            return ResponseEntity.ok(res);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of(
                    "success", false,
                    "error", e.getMessage() != null ? e.getMessage() : "Database query failed"
            ));
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> saveReport(@RequestBody Map<String, Object> body) {
        try {
            Map<String, Object> saved = reportService.saveReport(body);
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("success", true);
            res.put("report", saved);
            return ResponseEntity.ok(res);
        } catch (IllegalArgumentException bad) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "error", bad.getMessage()
            ));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of(
                    "success", false,
                    "error", e.getMessage() != null ? e.getMessage() : "Database save error"
            ));
        }
    }
}
