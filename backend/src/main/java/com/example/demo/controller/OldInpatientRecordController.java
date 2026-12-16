package com.example.demo.controller;

import com.example.demo.entity.OldInpatientRecord;
import com.example.demo.repository.OldInpatientRecordRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/old-inpatients")
public class OldInpatientRecordController {

    @Autowired
    private OldInpatientRecordRepository repository;

    private final ObjectMapper objectMapper = new ObjectMapper();

    private String strVal(Map<String, Object> row, String... keys) {
        if (row == null) return "";
        // 1. Exact key match (in priority order of keys)
        for (String k : keys) {
            if (row.containsKey(k) && row.get(k) != null) {
                String v = String.valueOf(row.get(k)).trim();
                if (!v.isEmpty()) return v;
            }
        }
        // 2. Normalized exact match (in priority order of keys)
        for (String k : keys) {
            String normTarget = k.toLowerCase().replaceAll("[^a-z0-9]", "");
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null) continue;
                String normKey = entry.getKey().toLowerCase().replaceAll("[^a-z0-9]", "");
                if (normKey.equals(normTarget)) {
                    String v = String.valueOf(entry.getValue()).trim();
                    if (!v.isEmpty()) return v;
                }
            }
        }
        // 3. Safe partial match (never let generic "name" match "wardname"/"fathername"/"doctorname")
        for (String k : keys) {
            String normTarget = k.toLowerCase().replaceAll("[^a-z0-9]", "");
            if ("name".equals(normTarget)) continue;
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null) continue;
                String normKey = entry.getKey().toLowerCase().replaceAll("[^a-z0-9]", "");
                if (normKey.contains(normTarget)) {
                    String v = String.valueOf(entry.getValue()).trim();
                    if (!v.isEmpty()) return v;
                }
            }
        }
        return "";
    }

    private String truncate(String val, int maxLen) {
        if (val == null) return "";
        return val.length() > maxLen ? val.substring(0, maxLen) : val;
    }

    @GetMapping("/summary")
    public ResponseEntity<?> getSummary() {
        long total = repository.count();
        long masterCount = repository.countByRecordType("MASTER");
        long dischargeCount = repository.countByRecordType("DISCHARGE");
        return ResponseEntity.ok(Map.of(
                "success", true,
                "totalCount", total,
                "masterCount", masterCount,
                "dischargeCount", dischargeCount
        ));
    }

    @GetMapping
    public ResponseEntity<?> listRecords(
            @RequestParam(defaultValue = "ALL") String recordType,
            @RequestParam(defaultValue = "") String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        int safeSize = Math.min(Math.max(size, 1), 500);
        int safePage = Math.max(page, 0);
        Page<OldInpatientRecord> result = repository.searchRecords(
                recordType == null ? "ALL" : recordType.trim(),
                search == null ? "" : search.trim(),
                PageRequest.of(safePage, safeSize)
        );
        return ResponseEntity.ok(Map.of(
                "success", true,
                "records", result.getContent(),
                "totalElements", result.getTotalElements(),
                "totalPages", result.getTotalPages(),
                "currentPage", result.getNumber()
        ));
    }

    @PostMapping("/bulk-upload")
    @Transactional
    public ResponseEntity<?> bulkUpload(@RequestBody Map<String, Object> payload) {
        String recordType = String.valueOf(payload.getOrDefault("recordType", "MASTER")).trim().toUpperCase();
        if (!"DISCHARGE".equals(recordType)) {
            recordType = "MASTER";
        }
        String fileName = truncate(String.valueOf(payload.getOrDefault("fileName", "Excel_Upload.xlsx")), 250);
        Object rowsObj = payload.get("rows");
        if (!(rowsObj instanceof List<?> rawList)) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No rows provided."));
        }

        List<OldInpatientRecord> batch = new ArrayList<>(rawList.size());
        LocalDateTime now = LocalDateTime.now();

        for (Object item : rawList) {
            if (!(item instanceof Map<?, ?> rawMap)) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            for (Map.Entry<?, ?> e : rawMap.entrySet()) {
                if (e.getKey() != null) {
                    row.put(String.valueOf(e.getKey()), e.getValue());
                }
            }

            OldInpatientRecord rec = new OldInpatientRecord();
            rec.setRecordType(recordType);
            rec.setSourceFileName(fileName);
            rec.setUploadedAt(now);

            rec.setIpNumber(truncate(strVal(row, "ipNumber", "ipNo", "ip_no", "IP Number", "IP No", "IP.No", "Reg No"), 120));
            rec.setPatientName(truncate(strVal(row, "patientName", "Patient Name", "Patient's Name", "Pt Name", "Name of Patient", "name", "Name"), 255));
            rec.setAge(truncate(strVal(row, "age", "Age"), 50));
            rec.setGender(truncate(strVal(row, "gender", "sex", "Gender", "Sex"), 40));
            rec.setRelationName(truncate(strVal(row, "relationName", "fatherName", "husbandName", "Relation", "S/O", "W/O"), 255));
            rec.setMobileNumber(truncate(strVal(row, "mobileNumber", "mobile", "phone", "Mobile No", "Phone"), 80));
            rec.setWardName(truncate(strVal(row, "wardName", "Ward Name", "ward", "Ward"), 160));
            rec.setAdmissionDate(truncate(strVal(row, "admissionDate", "Admission Date", "Date of Admission", "DOA", "Admitted Date", "doa"), 100));
            rec.setDischargeDate(truncate(strVal(row, "dischargeDate", "Discharge Date", "Date of Discharge", "DOD", "Discharged Date", "dod"), 100));
            rec.setDiagnosis(truncate(strVal(row, "diagnosis", "clinicalDiagnosis", "Diagnosis", "Provisional Diagnosis"), 500));
            rec.setAddress(truncate(strVal(row, "address", "village", "Address"), 500));
            rec.setCaseType(truncate(strVal(row, "caseType", "Case Type"), 120));
            rec.setOpNumber(truncate(strVal(row, "opNumber", "opNo", "OP No"), 120));
            rec.setRemarks(truncate(strVal(row, "remarks", "condition", "Remarks"), 500));

            try {
                rec.setRawRowJson(objectMapper.writeValueAsString(row));
            } catch (Exception ex) {
                rec.setRawRowJson("{}");
            }

            batch.add(rec);
        }

        List<OldInpatientRecord> saved = repository.saveAll(batch);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "savedCount", saved.size(),
                "failedCount", 0,
                "recordType", recordType
        ));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteRecord(@PathVariable Long id) {
        if (repository.existsById(id)) {
            repository.deleteById(id);
            return ResponseEntity.ok(Map.of("success", true));
        }
        return ResponseEntity.notFound().build();
    }
}
