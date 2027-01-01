package com.example.demo.controller;

import com.example.demo.entity.MasterAdmission;
import com.example.demo.entity.Patient;
import com.example.demo.entity.DischargeEntry;
import com.example.demo.service.PatientService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.transaction.annotation.Transactional;

@RestController
@RequestMapping("/api/patients")
public class PatientController {

    @Autowired
    private PatientService patientService;

    @PostMapping("/admit")
    public ResponseEntity<?> admitPatient(@RequestBody Patient patient) {
        try {
            Patient savedPatient = patientService.admitPatient(patient);
            return new ResponseEntity<>(savedPatient, HttpStatus.CREATED);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        } catch (RuntimeException e) {
            String msg = e.getMessage() != null ? e.getMessage() : "Admission failed";
            if (msg.contains("already in use") || msg.contains("Duplicate") || msg.contains("already exists")) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(java.util.Collections.singletonMap("error", msg));
            }
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(java.util.Collections.singletonMap("error", msg));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @GetMapping("/next-id")
    public ResponseEntity<String> getNextPatientId() {
        try {
            String nextId = patientService.generateNextPatientId();
            return new ResponseEntity<>(nextId, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/ip-ranges")
    public ResponseEntity<java.util.Map<String, Object>> getDynamicIpRanges() {
        try {
            return ResponseEntity.ok(patientService.getDynamicIpRangesMetadata());
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/missing-ip-numbers")
    public ResponseEntity<java.util.Map<String, Object>> getMissingIpNumbers(
            @org.springframework.web.bind.annotation.RequestParam(required = false) Integer year) {
        try {
            return ResponseEntity.ok(patientService.getMissingIpNumbers(year));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @PostMapping("/renumber-new-year-ips")
    public ResponseEntity<java.util.Map<String, Object>> renumberNewYearIps(
            @org.springframework.web.bind.annotation.RequestParam(required = false) Integer year) {
        try {
            int targetYear = (year != null && year >= 2027) ? year : PatientService.getCurrentAdmissionYear();
            return ResponseEntity.ok(patientService.renumberNewYearAdmissions(targetYear));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @GetMapping("/master-admissions/by-ip-range")
    public ResponseEntity<org.springframework.data.domain.Page<MasterAdmission>> getMasterAdmissionsByIpRange(
            @org.springframework.web.bind.annotation.RequestParam int from,
            @org.springframework.web.bind.annotation.RequestParam int to,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(required = false) Integer year,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "100") int size) {
        try {
            org.springframework.data.domain.Page<MasterAdmission> result = patientService.getMasterAdmissionsByIpRange(from, to, query, year, page, size);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/master-admissions/by-ip-range/all")
    public ResponseEntity<java.util.List<MasterAdmission>> getAllMasterAdmissionsByIpRange(
            @org.springframework.web.bind.annotation.RequestParam int from,
            @org.springframework.web.bind.annotation.RequestParam int to,
            @org.springframework.web.bind.annotation.RequestParam(required = false) Integer year) {
        try {
            return ResponseEntity.ok(patientService.getAllMasterAdmissionsByIpRange(from, to, year));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/pdf-status")
    public ResponseEntity<java.util.Map<String, Object>> getPdfStatus(
            @org.springframework.web.bind.annotation.RequestParam int from,
            @org.springframework.web.bind.annotation.RequestParam int to) {
        boolean cached = patientService.isIpRangePdfCached(from, to);
        java.util.Map<String, Object> res = new java.util.HashMap<>();
        res.put("ready", cached);
        res.put("from", from);
        res.put("to", to);
        res.put("filename", from + "-" + to + ".pdf");
        return ResponseEntity.ok(res);
    }

    @GetMapping("/pdf-by-range")
    public ResponseEntity<byte[]> getPdfByRange(
            @org.springframework.web.bind.annotation.RequestParam int from,
            @org.springframework.web.bind.annotation.RequestParam int to) {
        try {
            byte[] pdfBytes = patientService.generateOrGetIpRangePdf(from, to);
            org.springframework.http.HttpHeaders headers = new org.springframework.http.HttpHeaders();
            headers.setContentType(org.springframework.http.MediaType.APPLICATION_PDF);
            headers.setContentDisposition(org.springframework.http.ContentDisposition.attachment()
                    .filename(from + "-" + to + ".pdf")
                    .build());
            headers.setCacheControl("public, max-age=3600");
            return new ResponseEntity<>(pdfBytes, headers, HttpStatus.OK);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @DeleteMapping("/{patientId}")
    public ResponseEntity<Void> undoAdmission(@PathVariable String patientId) {
        try {
            patientService.deletePatient(patientId);
            return ResponseEntity.ok().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/stats")
    public ResponseEntity<java.util.Map<String, Object>> getStats(@org.springframework.web.bind.annotation.RequestParam(required = false) String date) {
        try {
            return ResponseEntity.ok(patientService.getDashboardStats(date));
        } catch (Exception e) {
            e.printStackTrace();
            java.util.Map<String, Object> fallback = new java.util.HashMap<>();
            fallback.put("todaysAdmissions", 0);
            fallback.put("todaysDischarges", 0);
            fallback.put("occupiedBeds", 0);
            fallback.put("sanctionedBeds", 368);
            fallback.put("shift1Admissions", 0);
            fallback.put("shift2Admissions", 0);
            fallback.put("shift3Admissions", 0);
            fallback.put("shift4Admissions", 0);
            return ResponseEntity.ok(fallback);
        }
    }

    @PostMapping("/sync-active")
    public ResponseEntity<String> syncActivePatients() {
        try {
            int count = patientService.syncActivePatientsFromMaster();
            return ResponseEntity.ok("Active patients synced successfully (" + count + " records added).");
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to sync: " + e.getMessage());
        }
    }

    @PostMapping("/fix-ip-and-sync")
    public ResponseEntity<?> fixIpAndSync() {
        try {
            java.util.Map<String, Object> res = patientService.fixSpecificIpAndSync();
            return ResponseEntity.ok(res);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @GetMapping
    public ResponseEntity<java.util.List<Patient>> getAllPatients() {
        try {
            java.util.List<Patient> patients = patientService.getAllPatients();
            return new ResponseEntity<>(patients, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.ok(java.util.Collections.emptyList());
        }
    }

    @GetMapping("/active/paginated")
    public ResponseEntity<org.springframework.data.domain.Page<Patient>> getActivePatientsPaginated(
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "50") int size) {
        try {
            org.springframework.data.domain.Page<Patient> patients = patientService.getActivePatientsPaginated(query, page, size);
            return new ResponseEntity<>(patients, HttpStatus.OK);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.ok(org.springframework.data.domain.Page.empty());
        }
    }

    @GetMapping("/discharge-entries")
    public ResponseEntity<java.util.List<DischargeEntry>> getAllDischargeEntries() {
        try {
            java.util.List<DischargeEntry> entries = patientService.getAllDischargeEntries();
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/discharge-entries/paginated")
    public ResponseEntity<org.springframework.data.domain.Page<DischargeEntry>> getDischargeEntriesPaginated(
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate dateFrom,
            @org.springframework.web.bind.annotation.RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate dateTo,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String dischargeNo,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String patientId,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String name,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "50") int size) {
        try {
            org.springframework.data.domain.Page<DischargeEntry> entries = patientService.getDischargeEntriesPaginated(
                query, dateFrom, dateTo, dischargeNo, patientId, name, page, size);
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @PostMapping("/discharge-entries/cleanup-duplicates")
    public ResponseEntity<String> cleanupDuplicateDischargeEntries() {
        try {
            patientService.cleanupDuplicateDischargeEntries();
            return ResponseEntity.ok("Discharge duplicates cleaned up successfully. Only latest records retained.");
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error: " + e.getMessage());
        }
    }

    @GetMapping("/duplicate-search")
    public ResponseEntity<java.util.Map<String, Object>> searchDuplicates(
            @org.springframework.web.bind.annotation.RequestParam String module,
            @org.springframework.web.bind.annotation.RequestParam String field,
            @org.springframework.web.bind.annotation.RequestParam String value) {
        try {
            java.util.Map<String, Object> result = patientService.searchDuplicates(module, field, value);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/portal-search")
    public ResponseEntity<java.util.Map<String, Object>> portalSearchPatients(
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "ALL") String scope,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String field,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String field2,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query2,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "IP_DESC") String sort,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "ALL") String dateFilter,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "50") int size) {
        try {
            java.util.Map<String, Object> result = patientService.portalSearchPatients(scope, field, query, field2, query2, sort, dateFilter, page, size);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @PostMapping("/discharge-details/save")
    public ResponseEntity<java.util.Map<String, Object>> saveDischargeDetails(
            @RequestBody java.util.Map<String, Object> payload) {
        try {
            return ResponseEntity.ok(patientService.saveDischargeRecordDetails(payload));
        } catch (IllegalArgumentException bad) {
            return ResponseEntity.badRequest().body(java.util.Map.of("error", bad.getMessage()));
        } catch (java.util.NoSuchElementException missing) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(java.util.Map.of("error", missing.getMessage()));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(java.util.Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save discharge details"));
        }
    }

    @GetMapping("/destination/{tableName}")
    public ResponseEntity<java.util.List<com.example.demo.entity.DischargeEntry>> getDestinationRecords(@org.springframework.web.bind.annotation.PathVariable String tableName) {
        try {
            java.util.List<com.example.demo.entity.DischargeEntry> entries = patientService.getDestinationTableRecords(tableName);
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/destination/{tableName}/paginated")
    public ResponseEntity<org.springframework.data.domain.Page<com.example.demo.entity.DischargeEntry>> getDestinationRecordsPaginated(
            @org.springframework.web.bind.annotation.PathVariable String tableName,
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "50") int size) {
        try {
            org.springframework.data.domain.Page<com.example.demo.entity.DischargeEntry> entries = patientService.getDestinationRecordsPaginated(tableName, query, page, size);
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }



    @GetMapping("/master-admissions")
    public ResponseEntity<java.util.List<MasterAdmission>> getAllMasterAdmissions() {
        try {
            java.util.List<MasterAdmission> admissions = patientService.getAllMasterAdmissions();
            return new ResponseEntity<>(admissions, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/master-admissions/by-date-range")
    public ResponseEntity<java.util.List<MasterAdmission>> getMasterAdmissionsByDateRange(
            @org.springframework.web.bind.annotation.RequestParam String startDate,
            @org.springframework.web.bind.annotation.RequestParam String endDate) {
        try {
            java.time.LocalDate start = java.time.LocalDate.parse(startDate);
            java.time.LocalDate end = java.time.LocalDate.parse(endDate);
            java.util.List<MasterAdmission> admissions = patientService.getMasterAdmissionsByDateRange(start, end);
            return new ResponseEntity<>(admissions, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/master-admissions/diet-eligible")
    public ResponseEntity<java.util.List<MasterAdmission>> getDietEligibleAdmissions(
            @org.springframework.web.bind.annotation.RequestParam String endDate) {
        try {
            java.time.LocalDate end = java.time.LocalDate.parse(endDate);
            java.util.List<MasterAdmission> admissions = patientService.getDietEligibleAdmissions(end);
            return new ResponseEntity<>(admissions, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/discharge-entries/by-date-range")
    public ResponseEntity<java.util.List<com.example.demo.entity.DischargeEntry>> getDischargeEntriesByDateRange(
            @org.springframework.web.bind.annotation.RequestParam String startDate,
            @org.springframework.web.bind.annotation.RequestParam String endDate) {
        try {
            java.time.LocalDate start = java.time.LocalDate.parse(startDate);
            java.time.LocalDate end = java.time.LocalDate.parse(endDate);
            java.util.List<com.example.demo.entity.DischargeEntry> entries = patientService.getDischargeEntriesByDateRange(start, end);
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/discharge-entries/diet-eligible")
    public ResponseEntity<java.util.List<com.example.demo.entity.DischargeEntry>> getDietEligibleDischarges(
            @org.springframework.web.bind.annotation.RequestParam String startDate,
            @org.springframework.web.bind.annotation.RequestParam String endDate) {
        try {
            java.time.LocalDate start = java.time.LocalDate.parse(startDate);
            java.time.LocalDate end = java.time.LocalDate.parse(endDate);
            java.util.List<com.example.demo.entity.DischargeEntry> entries = patientService.getDietEligibleDischarges(start, end);
            return new ResponseEntity<>(entries, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/master-admissions/paginated")
    public ResponseEntity<org.springframework.data.domain.Page<MasterAdmission>> getMasterAdmissionsPaginated(
            @org.springframework.web.bind.annotation.RequestParam(required = false) String query,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "50") int size) {
        try {
            org.springframework.data.domain.Page<MasterAdmission> admissions = patientService.getMasterAdmissionsPaginated(query, page, size);
            return new ResponseEntity<>(admissions, HttpStatus.OK);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @Transactional
    @GetMapping("/master-admissions/by-patient-id/{patientId}")
    public ResponseEntity<MasterAdmission> getMasterAdmissionByPatientId(@PathVariable String patientId) {
        try {
            java.util.Optional<MasterAdmission> admission = patientService.getMasterAdmissionByPatientId(patientId);
            return admission.map(value -> new ResponseEntity<>(value, HttpStatus.OK))
                    .orElseGet(() -> new ResponseEntity<>(HttpStatus.NOT_FOUND));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/debug")
    public ResponseEntity<java.util.Map<String, Object>> getDebugInfo() {
        java.util.Map<String, Object> info = new java.util.HashMap<>();
        info.put("patientsCount", patientService.getAllPatients().size());
        info.put("masterAdmissionsCount", patientService.getAllMasterAdmissions().size());
        return new ResponseEntity<>(info, HttpStatus.OK);
    }

    @GetMapping("/id/{patientId}")
    public ResponseEntity<Patient> getPatientByPatientId(@PathVariable String patientId) {
        java.util.Optional<Patient> patient = patientService.getPatientByPatientId(patientId);
        return patient.map(value -> new ResponseEntity<>(value, HttpStatus.OK))
                .orElseGet(() -> new ResponseEntity<>(HttpStatus.NOT_FOUND));
    }

    @GetMapping("/discharge-entry/{patientId}")
    public ResponseEntity<com.example.demo.entity.DischargeEntry> getDischargeEntryByPatientId(@PathVariable String patientId) {
        java.util.Optional<com.example.demo.entity.DischargeEntry> entry = patientService.getDischargeEntryByPatientId(patientId);
        return entry.map(value -> new ResponseEntity<>(value, HttpStatus.OK))
                .orElseGet(() -> new ResponseEntity<>(HttpStatus.NOT_FOUND));
    }

    @PutMapping("/id/{patientId}")
    public ResponseEntity<?> updatePatient(@PathVariable String patientId, @RequestBody Patient updatedData) {
        try {
            Patient updatedPatient = patientService.updatePatient(patientId, updatedData);
            return new ResponseEntity<>(updatedPatient, HttpStatus.OK);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        } catch (RuntimeException e) {
            System.err.println("Error updating patient " + patientId + ": " + e.getMessage());
            String msg = e.getMessage() != null ? e.getMessage() : "Update failed";
            if (msg.contains("already in use") || msg.contains("Duplicate IP Number") || msg.contains("Already Exists")) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(java.util.Collections.singletonMap("error", msg));
            }
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(java.util.Collections.singletonMap("error", msg));
        } catch (Exception e) {
            System.err.println("Unexpected error updating patient: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @Transactional
    @PostMapping("/id/{patientId}/upload-case-file")
    public ResponseEntity<String> uploadCaseFile(
            @PathVariable String patientId,
            @RequestPart(value = "file") MultipartFile file) {
        try {
            patientService.saveCaseFile(patientId, file);
            return ResponseEntity.ok("Case file uploaded successfully.");
        } catch (RuntimeException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(e.getMessage());
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error uploading file: " + e.getMessage());
        }
    }

    @Transactional
    @GetMapping("/id/{patientId}/case-file")
    public ResponseEntity<byte[]> viewCaseFile(@PathVariable String patientId) {
        try {
            MasterAdmission master = patientService.getCaseFile(patientId);
            if (master.getCaseFileData() == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(null);
            }
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + master.getCaseFileName() + "\"")
                    .contentType(MediaType.parseMediaType(master.getCaseFileType() != null ? master.getCaseFileType() : "application/pdf"))
                    .body(master.getCaseFileData());
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .contentType(MediaType.TEXT_PLAIN)
                .body(("Error: " + e.getClass().getName() + " - " + e.getMessage()).getBytes());
        }
    }

    @Transactional
    @DeleteMapping("/id/{patientId}/case-file")
    public ResponseEntity<String> deleteCaseFile(@PathVariable String patientId) {
        try {
            patientService.deleteCaseFile(patientId);
            return ResponseEntity.ok("Case file deleted successfully.");
        } catch (RuntimeException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(e.getMessage());
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error deleting case file: " + e.getMessage());
        }
    }

    @PutMapping("/{patientId}/discharge")
    public ResponseEntity<Object> dischargePatient(@PathVariable String patientId, @RequestBody java.util.Map<String, String> payload) {
        try {
            String dischargeType = payload.get("dischargeType");
            String dischargeWard = payload.get("dischargeWard");
            String dischargeDate = payload.get("dischargeDate");
            String destinationTable = payload.get("destinationTable");
            String caseType = payload.get("caseType");
            String summaryText = payload.get("summaryText");
            String documentCompletedDate = payload.get("documentCompletedDate");
            String documentCompletedTime = payload.get("documentCompletedTime");
            String documentPreparedBy = payload.get("documentPreparedBy");
            String destinationId = patientService.dischargePatient(
                patientId, dischargeType, dischargeWard, dischargeDate, destinationTable, caseType, summaryText,
                documentCompletedDate, documentCompletedTime, documentPreparedBy
            );
            return ResponseEntity.ok(java.util.Collections.singletonMap("destinationId", destinationId));
        } catch (IllegalStateException e) {
            if (e.getMessage() != null && e.getMessage().contains("TEMPORARY_ACTIVE_DISCHARGE_BLOCKED")) {
                java.util.Map<String, String> errBody = new java.util.HashMap<>();
                errBody.put("errorCode", "TEMPORARY_ACTIVE_DISCHARGE_BLOCKED");
                errBody.put("error", "This patient belongs to Temporary Active Patients and cannot be discharged through this module.");
                errBody.put("tamilMessage", "இந்த நோயாளர் Temporary Active Patients பட்டியலில் உள்ளதால், இந்த Module மூலம் Discharge செய்ய அனுமதி இல்லை.");
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(errBody);
            }
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        } catch (RuntimeException e) {
            System.err.println("Discharge error for patient " + patientId + ": " + e.getMessage());
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        } catch (Exception e) {
            System.err.println("Unexpected discharge error: " + e.getMessage());
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @PostMapping("/{patientId}/undo-discharge")
    public ResponseEntity<Void> undoDischarge(
            @PathVariable String patientId, 
            @RequestBody java.util.Map<String, String> payload,
            @RequestHeader(value = "username", required = false) String username) {
        try {
            String destinationTable = payload.get("destinationTable");
            String destinationIdStr = payload.get("destinationId");
            patientService.undoDischarge(patientId, destinationTable, destinationIdStr, username != null ? username : "admin");
            return ResponseEntity.ok().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @PostMapping("/bulk-undo-discharge")
    public ResponseEntity<java.util.Map<String, String>> bulkUndoDischarge(
            @RequestBody java.util.Map<String, java.util.List<String>> payload,
            @RequestHeader(value = "username", required = false) String username,
            @RequestHeader(value = "X-Officer-Authorized", required = false) String officerAuth) {
        try {
            java.util.List<String> patientIds = payload.get("patientIds");
            if (patientIds == null || patientIds.isEmpty()) {
                return ResponseEntity.badRequest().body(java.util.Collections.singletonMap("error", "No patient IDs provided"));
            }

            // Security Validation: Validate format YYYY-NNNNN (0-9 and single hyphen only)
            for (String pid : patientIds) {
                if (pid == null || !pid.matches("^\\d{4}-\\d+$")) {
                    return ResponseEntity.badRequest().body(java.util.Collections.singletonMap("error", 
                        "Invalid Patient ID format: '" + pid + "'. Expected format is YYYY-NNNNN (e.g. 2026-26666). Only digits and a single hyphen are allowed."));
                }
                if (pid.toLowerCase().contains("example")) {
                    return ResponseEntity.badRequest().body(java.util.Collections.singletonMap("error", "Placeholder value cannot be used as Patient ID."));
                }
            }

            java.util.Map<String, String> results = patientService.bulkUndoDischarge(patientIds, username != null ? username : "admin");
            return ResponseEntity.ok(results);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @GetMapping("/discharged-ids")
    public ResponseEntity<java.util.Set<String>> getAllDischargedPatientIds() {
        return ResponseEntity.ok(patientService.getAllDischargedPatientIds());
    }

    @PostMapping("/purge-discharged")
    public ResponseEntity<java.util.Map<String, Object>> purgeDischargedPatients() {
        int purged = patientService.purgeDischargedFromActivePatients();
        return ResponseEntity.ok(java.util.Map.of("purgedCount", purged, "success", true));
    }


    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    @GetMapping("/clear-db")
    public ResponseEntity<String> clearDb() {
        jdbcTemplate.execute("TRUNCATE TABLE patient, master_admission, discharge_entry, mlc_discharge, death_discharge, maternity_block_discharge, insurance_block_discharge, general_side_discharge, x6, x7 RESTART IDENTITY CASCADE");
        return ResponseEntity.ok("All patient and discharge records have been successfully deleted. The system is reset for a fresh start!");
    }

    @GetMapping({"/server-time", "/api/server-time"})
    public ResponseEntity<java.util.Map<String, String>> getServerTime() {
        java.time.ZonedDateTime now = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"));
        return ResponseEntity.ok(java.util.Collections.singletonMap("datetime", now.format(java.time.format.DateTimeFormatter.ISO_OFFSET_DATE_TIME)));
    }

    @GetMapping("/migrate-db")
    public ResponseEntity<String> migrateDb() {
        String[] tables = {"mlc_discharge", "death_discharge", "maternity_block_discharge", "insurance_block_discharge", "general_side_discharge", "x6", "x7"};
        StringBuilder result = new StringBuilder("Migration Results:\n");
        
        String createTableSql = " ( " +
            "id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, " +
            "custom_patient_id VARCHAR(255), " +
            "discharge_type VARCHAR(255), " +
            "patient_db_id BIGINT, " +
            "discharge_ward VARCHAR(255), " +
            "ar_no VARCHAR(255), " +
            "case_type VARCHAR(255), " +
            "patient_name VARCHAR(255), " +
            "age INTEGER, " +
            "gender VARCHAR(255), " +
            "mother_name VARCHAR(255), " +
            "mobile_no VARCHAR(255), " +
            "aadhar_no VARCHAR(255), " +
            "occupation VARCHAR(255), " +
            "income VARCHAR(255), " +
            "address VARCHAR(255), " +
            "admission_ward VARCHAR(255), " +
            "admission_date DATE, " +
            "admission_time TIME, " +
            "discharge_date DATE, " +
            "discharge_time TIME, " +
            "summary TEXT, " +
            "op_no VARCHAR(255)" +
        ")";

        for (String table : tables) {
            try {
                jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS " + table + createTableSql);
                result.append("✅ Created table ").append(table).append("\n");
                
                // Add income if the table already existed but was missing the column
                try {
                    jdbcTemplate.execute("ALTER TABLE " + table + " ADD COLUMN income VARCHAR(255);");
                    result.append("   ✅ Added 'income' to ").append(table).append("\n");
                } catch (Exception e) {}
                
                // Add summary if the table already existed but was missing the column
                try {
                    jdbcTemplate.execute("ALTER TABLE " + table + " ADD COLUMN summary TEXT;");
                    result.append("   ✅ Added 'summary' to ").append(table).append("\n");
                } catch (Exception e) {}

                // Add op_no if the table already existed but was missing the column
                try {
                    jdbcTemplate.execute("ALTER TABLE " + table + " ADD COLUMN op_no VARCHAR(255);");
                    result.append("   ✅ Added 'op_no' to ").append(table).append("\n");
                } catch (Exception e) {}

            } catch (Exception e) {
                result.append("❌ Failed to create ").append(table).append(": ").append(e.getMessage()).append("\n");
            }
        }
        
        // Add summary to discharge_entry explicitly as well
        try {
            jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN summary TEXT;");
            result.append("✅ Added 'summary' to discharge_entry\n");
        } catch (Exception e) {}

        // Add destination_table to discharge_entry
        try {
            jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN destination_table VARCHAR(255);");
            result.append("✅ Added 'destination_table' to discharge_entry\n");
        } catch (Exception e) {}

        // Add discharge_number to discharge_entry
        try {
            jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN discharge_number VARCHAR(255);");
            result.append("✅ Added 'discharge_number' to discharge_entry\n");
        } catch (Exception e) {}

        // Add op_no to discharge_entry explicitly as well
        try {
            jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN op_no VARCHAR(255);");
            result.append("✅ Added 'op_no' to discharge_entry\n");
        } catch (Exception e) {}

        // Backfill existing records
        try {
            String[] destTables = {"mlc_discharge", "death_discharge", "maternity_block_discharge", "insurance_block_discharge", "general_side_discharge", "x6", "x7"};
            for (String table : destTables) {
                String prefix = "";
                if ("mlc_discharge".equals(table)) prefix = "MLC-";
                else if ("maternity_block_discharge".equals(table)) prefix = "MAT-";
                else if ("insurance_block_discharge".equals(table)) prefix = "INSU-";
                else if ("general_side_discharge".equals(table)) prefix = "GEN-";
                else if ("death_discharge".equals(table)) prefix = "DEA-";
                else prefix = table.toUpperCase().replace("_DISCHARGE", "") + "-";

                String updateSql = "UPDATE discharge_entry " +
                                   "SET destination_table = ?, " +
                                   "    discharge_number = ? || CAST(d.id AS VARCHAR) " +
                                   "FROM " + table + " d " +
                                   "WHERE discharge_entry.custom_patient_id = d.custom_patient_id";
                jdbcTemplate.update(updateSql, table, prefix);
            }
            result.append("✅ Backfilled existing discharge_entry records with destination_table and discharge_number\n");
        } catch (Exception e) {
            result.append("❌ Backfill failed: ").append(e.getMessage()).append("\n");
        }

        // Drop the foreign key constraint that blocks discharge on production
        try {
            jdbcTemplate.execute("ALTER TABLE discharge_entry DROP CONSTRAINT IF EXISTS fkc4xnbbu1vvuk88e6h5uocpvc;");
            result.append("\n✅ Successfully dropped outdated foreign key constraint from discharge_entry\n");
        } catch (Exception e) {
            result.append("\nℹ️ Skipped dropping foreign key constraint (might already be removed): ").append(e.getMessage()).append("\n");
        }

        return ResponseEntity.ok(result.toString());
    }

    @GetMapping("/active-on-date")
    public ResponseEntity<?> getActivePatientsOnDate(@RequestParam("date") String dateStr) {
        try {
            java.time.LocalDate date = java.time.LocalDate.parse(dateStr);
            return ResponseEntity.ok(patientService.getActivePatientsOnDate(date));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @Autowired
    private com.example.demo.service.DietReportService dietReportService;

    @PutMapping("/{patientId}/diet")
    public ResponseEntity<?> updatePatientDiet(
            @PathVariable String patientId,
            @RequestBody java.util.Map<String, Object> dietData) {
        try {
            Boolean dietRequired = (Boolean) dietData.get("dietRequired");
            Boolean selfFood = (Boolean) dietData.get("selfFood");
            Boolean eggRequired = (Boolean) dietData.get("eggRequired");
            String dietRemarks = (String) dietData.get("dietRemarks");
            
            patientService.updatePatientDiet(patientId, dietRequired, selfFood, eggRequired, dietRemarks);
            return ResponseEntity.ok().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Collections.singletonMap("error", e.getMessage()));
        }
    }

    @PostMapping("/send-diet-email")
    public ResponseEntity<?> sendDietEmail(
            @RequestParam(value = "date", required = false) String dateStr,
            @RequestBody(required = false) java.util.List<java.util.Map<String, Object>> explicitPatients) {
        return ResponseEntity.ok(java.util.Map.of(
            "message", "Automatic Hospital Inpatients Diet Report email sending is disabled.",
            "disabled", true
        ));
    }

    @Autowired(required = false)
    private org.springframework.mail.javamail.JavaMailSender mailSender;

    @PostMapping("/send-hmis-report-email")
    public ResponseEntity<?> sendHmisReportEmail(@RequestBody java.util.Map<String, Object> request) {
        try {
            String toEmail = (String) request.getOrDefault("toEmail", "viruthachalamgh@gmail.com");
            String month = (String) request.getOrDefault("month", java.time.YearMonth.now().toString());
            String subject = (String) request.getOrDefault("subject", "HMIS IPD Monthly Report - " + month + " - GH Vridhachalam");
            String htmlContent = (String) request.getOrDefault("htmlContent", "");
            String pdfBase64 = (String) request.get("pdfBase64");

            if (mailSender == null) {
                System.out.println("⚠️ MailSender bean not available, logging email dispatch to " + toEmail);
                return ResponseEntity.ok(java.util.Map.of(
                    "success", true,
                    "simulated", true,
                    "message", "Email simulated (mail server bean not configured on this instance). Sent to: " + toEmail
                ));
            }

            jakarta.mail.internet.MimeMessage message = mailSender.createMimeMessage();
            org.springframework.mail.javamail.MimeMessageHelper helper = 
                new org.springframework.mail.javamail.MimeMessageHelper(message, true, "UTF-8");

            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setFrom("rajaji.gh@gmail.com");
            helper.setText(htmlContent, true);

            if (pdfBase64 != null && !pdfBase64.trim().isEmpty()) {
                String cleanBase64 = pdfBase64.contains(",") ? pdfBase64.split(",")[1] : pdfBase64;
                byte[] pdfBytes = java.util.Base64.getDecoder().decode(cleanBase64);
                helper.addAttachment("HMIS-Report-" + month + ".pdf", new org.springframework.core.io.ByteArrayResource(pdfBytes));
            }

            mailSender.send(message);
            System.out.println("✅ HMIS Report email sent successfully to " + toEmail);
            return ResponseEntity.ok(java.util.Map.of(
                "success", true, 
                "message", "HMIS Report email successfully sent to " + toEmail
            ));
        } catch (Exception e) {
            e.printStackTrace();
            System.err.println("❌ Failed to send HMIS Report email: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("success", false, "error", e.getMessage()));
        }
    }

    @GetMapping("/active-by-ward")
    public ResponseEntity<?> getActivePatientsByWard(
            @RequestParam(value = "ward", required = false) String ward) {
        try {
            return ResponseEntity.ok(patientService.getActivePatientsByWard(ward));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/ward-transfer")
    public ResponseEntity<?> transferPatientWard(
            @RequestBody java.util.Map<String, String> payload,
            @RequestHeader(value = "username", required = false) String headerUsername) {
        try {
            String patientId = payload.get("patientId");
            String destinationWard = payload.get("destinationWard");
            String expectedPreviousWard = payload.get("expectedPreviousWard");
            String transferDateTime = payload.get("transferDateTime");
            String transferredBy = payload.getOrDefault("transferredBy", headerUsername != null ? headerUsername : "Ward Staff");

            java.util.Map<String, Object> result = patientService.transferPatientWard(
                patientId, destinationWard, expectedPreviousWard, transferDateTime, transferredBy
            );
            return ResponseEntity.ok(result);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(java.util.Map.of("success", false, "error", e.getMessage()));
        } catch (java.util.NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(java.util.Map.of("success", false, "error", e.getMessage()));
        } catch (org.springframework.dao.CannotAcquireLockException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(java.util.Map.of("success", false, "conflict", true, "error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(java.util.Map.of("success", false, "error", e.getMessage()));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("success", false, "error", e.getMessage() != null ? e.getMessage() : "Failed to transfer ward."));
        }
    }

    @GetMapping("/ward-transfer/history")
    public ResponseEntity<?> getWardTransferHistory(
            @RequestParam(value = "patientId", required = false) String patientId,
            @RequestParam(value = "limit", defaultValue = "100") int limit) {
        try {
            return ResponseEntity.ok(patientService.getWardTransferHistory(patientId, limit));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/temporary-active")
    public ResponseEntity<?> getTemporaryActivePatients() {
        try {
            return ResponseEntity.ok(patientService.getTemporaryActivePatientsList());
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/reconcile-active-discharged")
    public ResponseEntity<?> previewReconcileActiveVsDischarged() {
        try {
            return ResponseEntity.ok(patientService.reconcileActiveVsDischarged(false));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/reconcile-active-discharged/apply")
    public ResponseEntity<?> applyReconcileActiveVsDischarged() {
        try {
            return ResponseEntity.ok(patientService.reconcileActiveVsDischarged(true));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(java.util.Map.of("error", e.getMessage()));
        }
    }
}
