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
            @RequestParam(defaultValue = "") String year,
            @RequestParam(defaultValue = "") String ipNumber,
            @RequestParam(defaultValue = "") String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        int safeSize = Math.min(Math.max(size, 1), 500);
        int safePage = Math.max(page, 0);
        String cleanYear = year == null ? "" : year.trim();
        String cleanIp = ipNumber == null ? "" : ipNumber.trim();
        String cleanSearch = search == null ? "" : search.trim();
        // Support combined YYYY-IPNO in search box (e.g., 2026-11801)
        if (cleanYear.isEmpty() && cleanIp.isEmpty() && cleanSearch.matches("^\\d{4}[-/]\\d+$")) {
            String[] parts = cleanSearch.split("[-/]");
            cleanYear = parts[0];
            cleanIp = parts[1];
            cleanSearch = "";
        }
        Page<OldInpatientRecord> result = repository.searchRecords(
                recordType == null ? "ALL" : recordType.trim(),
                cleanYear,
                cleanIp,
                cleanSearch,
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
        boolean autoAddYear = Boolean.TRUE.equals(payload.get("autoAddYear"));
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

            String ipVal = truncate(strVal(row, "IP NO", "inpatient_number", "ipNumber", "ipNo", "ip_no", "IP Number", "IP No", "IP.No", "Reg No"), 120);
            rec.setIpNumber(ipVal);
            String excelYear = truncate(strVal(row, "ipYear", "IP Year", "Year", "YYYY"), 10);
            if (!"DISCHARGE".equals(recordType) || autoAddYear) {
                String digitsOnly = ipVal.replaceAll("\\D", "");
                if (!digitsOnly.isEmpty()) {
                    try {
                        long ipNum = Long.parseLong(digitsOnly);
                        rec.setIpYear(ipNum > 20000 ? "2025" : "2026");
                    } catch (NumberFormatException ignored) {
                        rec.setIpYear(excelYear);
                    }
                } else {
                    rec.setIpYear(excelYear);
                }
            } else {
                // Discharge Records default: preserve Excel IP & Year without automatic year addition
                rec.setIpYear("");
            }
            rec.setPatientName(truncate(strVal(row, "Patient Name", "PatientN", "Patient", "patient_name", "patientName", "Patient's Name", "Pt Name", "Name of Patient", "name", "Name"), 255));
            rec.setWardName(truncate(strVal(row, "WARD NAME", "ward_name", "wardName", "Ward Name", "ward", "Ward"), 160));
            rec.setDischargeStatus(truncate(strVal(row, "Discharge Type", "DISCHARGE", "discharge_status", "dischargeStatus", "Discharge Status"), 120));
            rec.setMedicoLegalStatus(truncate(strVal(row, "MLC/NMLC", "NON MLC", "MLC", "medico_legal_status", "medicoLegalStatus"), 120));
            rec.setDischargeDate(truncate(strVal(row, "Discharge Date", "DISCHARGE_1", "discharge_date", "dischargeDate", "Date of Discharge", "DOD", "Discharged Date", "dod"), 100));
            rec.setCaseSheetStatus(truncate(strVal(row, "Case Sheet Received Date", "CASE SHEET", "case_sheet_status", "caseSheetStatus", "Case Sheet Status"), 120));
            rec.setDeathStatus(truncate(strVal(row, "Death Number", "Death", "death_status", "deathStatus", "Death Status"), 120));
            rec.setInpatientId(truncate(strVal(row, "IPID1", "inpatient_id", "inpatientId", "Inpatient ID"), 120));
            rec.setOpNumber(truncate(strVal(row, "OPno", "outpatient_number", "opNumber", "opNo", "OP No"), 120));
            rec.setAdmissionDate(truncate(strVal(row, "AdmnDt", "admission_date", "admissionDate", "Admission Date", "Date of Admission", "DOA", "Admitted Date", "doa"), 100));
            rec.setAdmissionTime(truncate(strVal(row, "AdmnTm", "admission_time", "admissionTime", "Admission Time"), 80));
            rec.setMedicoLegalNumber(truncate(strVal(row, "MLC Number", "MLC_1", "medico_legal_number", "medicoLegalNumber", "MLC No", "MLC"), 120));
            rec.setAccidentRegisterNumber(truncate(strVal(row, "NON-MLC Number", "ARno", "accident_register_number", "accidentRegisterNumber", "AR No"), 120));
            rec.setMotherName(truncate(strVal(row, "MotherN", "mother_name", "motherName", "Mother's Name", "Mother Name"), 255));
            rec.setAge(truncate(strVal(row, "Age", "age", "Patient Age"), 50));
            rec.setGender(truncate(strVal(row, "Gender", "gender", "sex", "Sex"), 40));
            rec.setOccupation(truncate(strVal(row, "Occupation", "occupation"), 160));
            rec.setAnnualIncome(truncate(strVal(row, "Income", "annual_income", "annualIncome", "Annual Family Income"), 100));
            rec.setRelationName(truncate(strVal(row, "CoP", "care_of", "relationName", "fatherName", "husbandName", "Relation", "S/O", "W/O"), 255));
            rec.setStreetName(truncate(strVal(row, "Street", "street_name", "streetName", "Street Name"), 255));
            rec.setVillageName(truncate(strVal(row, "Village", "village_name", "villageName", "Village Name"), 255));
            rec.setTalukName(truncate(strVal(row, "Taluk", "taluk_name", "talukName", "Taluk Name"), 160));
            rec.setDistrictName(truncate(strVal(row, "District", "district_name", "districtName", "District Name"), 160));
            rec.setResidentialWardName(truncate(strVal(row, "WardName", "residential_ward_name", "residentialWardName", "Residential Ward Name"), 160));
            rec.setMobileNumber(truncate(strVal(row, "mobileNo", "mobile_number", "mobileNumber", "mobile", "phone", "Mobile No", "Phone"), 80));
            rec.setAadhaarNumber(truncate(strVal(row, "AatharNo", "aadhaar_number", "aadhaarNumber", "Aadhaar Number", "Aadhar No"), 80));
            rec.setDiagnosis(truncate(strVal(row, "diagnosis", "clinicalDiagnosis", "Diagnosis", "Provisional Diagnosis"), 500));
            rec.setAddress(truncate(strVal(row, "address", "Address"), 500));
            rec.setCaseType(truncate(strVal(row, "MLC/NMLC", "caseType", "Case Type"), 120));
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

    @DeleteMapping("/discharge-records")
    @Transactional
    public ResponseEntity<?> deleteAllDischargeRecords() {
        long previousRecords = repository.countByRecordType("DISCHARGE");
        repository.deleteAllByRecordType("DISCHARGE");
        long remainingRecords = repository.countByRecordType("DISCHARGE");
        return ResponseEntity.ok(Map.of(
                "success", true,
                "module", "Discharge Records",
                "previousRecords", previousRecords,
                "deletedRecords", previousRecords,
                "remainingRecords", remainingRecords,
                "database", "PostgreSQL",
                "status", "PERMANENT DELETION COMPLETED"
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
