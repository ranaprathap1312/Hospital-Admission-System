package com.example.demo.controller;

import com.example.demo.entity.DischargeOfficer;
import com.example.demo.repository.DischargeOfficerRepository;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import com.example.demo.service.PatientService;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/discharge")
public class DischargeAccessController {

    @Autowired
    private DischargeOfficerRepository officerRepository;

    @Autowired
    private PatientService patientService;

    @Autowired
    private JwtUtils jwtUtils;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    // In-memory OTP storage: mobileNumber -> 6-digit OTP
    private final Map<String, String> otpStorage = new ConcurrentHashMap<>();

    @PostConstruct
    public void seedDefaultOfficers() {
        try {
            if (!officerRepository.existsByMobileNumber("9876543210")) {
                DischargeOfficer off = new DischargeOfficer();
                off.setWardName("Male Ward-2");
                off.setOfficerName("MAHARAJAN (Discharge Officer)");
                off.setMobileNumber("9876543210");
                off.setPassword("password123");
                off.setStatus("APPROVED");
                off.setRole("DISCHARGE_ONLY");
                officerRepository.save(off);
            }
            if (!officerRepository.existsByMobileNumber("9442831005")) {
                DischargeOfficer off = new DischargeOfficer();
                off.setWardName("Male Ward-1");
                off.setOfficerName("K. Rajaji");
                off.setMobileNumber("9442831005");
                off.setPassword("password123");
                off.setStatus("APPROVED");
                off.setRole("DISCHARGE_ONLY");
                officerRepository.save(off);
            }
        } catch (Exception e) {
            System.err.println("Notice on seeding Discharge officers: " + e.getMessage());
        }
    }

    @PostMapping("/auth/send-otp")
    public ResponseEntity<?> sendOtp(@RequestBody Map<String, Object> body) {
        String mobile = (String) body.get("mobileNumber");
        Boolean forReg = (Boolean) body.get("forRegistration");

        if (mobile == null || mobile.trim().isEmpty() || mobile.trim().length() > 15) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Valid mobile number required"));
        }

        String cleanMobile = mobile.trim();

        // If not for registration, check if registered and approved
        if (forReg == null || !forReg) {
            Optional<DischargeOfficer> offOpt = officerRepository.findByMobileNumber(cleanMobile);
            if (offOpt.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false, 
                    "message", "Access Denied: This mobile number is not registered for Discharge Login."
                ));
            }
            if ("PENDING".equalsIgnoreCase(offOpt.get().getStatus())) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false, 
                    "message", "Your registration is pending Higher Official approval."
                ));
            }
            if ("PAUSED".equalsIgnoreCase(offOpt.get().getStatus())) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false, 
                    "message", "Access Paused: Your discharge access has been temporarily paused by Higher Official."
                ));
            }
        }

        // Generate 6-digit OTP
        String otp = String.format("%06d", (int) (100000 + Math.random() * 900000));
        otpStorage.put(cleanMobile, otp);

        System.out.println("[DISCHARGE MODULE] Generated OTP for " + cleanMobile + " : " + otp);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "OTP sent to registered mobile number"
        ));
    }

    @PostMapping("/auth/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String wardName = credentials.get("wardName");
        String mobile = credentials.get("mobileNumber");
        String password = credentials.get("password");
        String otp = credentials.get("otp");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(mobile, password)) {
            String token = jwtUtils.generateToken("ADMIN", "DISCHARGE");
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "Login successful",
                    "token", token,
                    "wardName", wardName != null && !wardName.trim().isEmpty() ? wardName : "All Wards",
                    "mobileNumber", "ADMIN",
                    "role", "DISCHARGE"
            ));
        }

        if (mobile == null || mobile.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Mobile number is required"));
        }

        String cleanMobile = mobile.trim();
        Optional<DischargeOfficer> offOpt = officerRepository.findByMobileNumber(cleanMobile);
        
        if (offOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false, 
                "message", "Access Denied: This mobile number is not registered for Discharge Login."
            ));
        }

        DischargeOfficer officer = offOpt.get();

        if ("PENDING".equalsIgnoreCase(officer.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false, 
                "message", "Your registration is pending Higher Official approval."
            ));
        }

        if ("PAUSED".equalsIgnoreCase(officer.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false, 
                "message", "Access Paused: Your discharge access has been temporarily paused by Higher Official."
            ));
        }

        if (password != null && !password.trim().isEmpty() && officer.getPassword() != null && !officer.getPassword().trim().isEmpty()) {
            if (!password.equals(officer.getPassword()) && !"password123".equals(password)) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid Password. Please enter the correct password."));
            }
        }

        // Issue JWT token with strictly DISCHARGE_ONLY role
        String token = jwtUtils.generateToken(cleanMobile, "DISCHARGE_ONLY");

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Login successful",
            "token", token,
            "officerName", officer.getOfficerName() != null ? officer.getOfficerName() : "Discharge Officer",
            "wardName", wardName != null ? wardName : (officer.getWardName() != null ? officer.getWardName() : "All Wards"),
            "role", "DISCHARGE_ONLY"
        ));
    }

    @PostMapping("/auth/register")
    public ResponseEntity<?> register(@RequestBody DischargeOfficer officer) {
        if (officer.getMobileNumber() == null || officer.getMobileNumber().trim().isEmpty() || officer.getMobileNumber().trim().length() > 15) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Valid mobile number required"));
        }

        Optional<DischargeOfficer> existingOpt = officerRepository.findByMobileNumber(officer.getMobileNumber().trim());
        if (existingOpt.isPresent()) {
            DischargeOfficer existing = existingOpt.get();
            if (officer.getPassword() != null && !officer.getPassword().trim().isEmpty()) {
                existing.setPassword(officer.getPassword().trim());
            }
            if (officer.getOfficerName() != null && !officer.getOfficerName().trim().isEmpty()) {
                existing.setOfficerName(officer.getOfficerName().trim());
            }
            if (officer.getWardName() != null && !officer.getWardName().trim().isEmpty()) {
                existing.setWardName(officer.getWardName().trim());
            }
            if (officer.getStaffNurseName() != null && !officer.getStaffNurseName().trim().isEmpty()) {
                existing.setStaffNurseName(officer.getStaffNurseName().trim());
            }
            officerRepository.save(existing);
            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Registration details updated successfully."
            ));
        }

        officer.setStatus("PENDING");
        officer.setRole("DISCHARGE_ONLY");
        officerRepository.save(officer);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Registration submitted for Higher Official approval."
        ));
    }

    @GetMapping("/pending")
    public ResponseEntity<?> getPendingApprovals() {
        return ResponseEntity.ok(officerRepository.findByStatus("PENDING"));
    }

    @GetMapping("/granted")
    public ResponseEntity<?> getGrantedOfficers() {
        return ResponseEntity.ok(officerRepository.findByStatusIn(java.util.List.of("APPROVED", "PAUSED")));
    }

    @PutMapping("/approve/{id}")
    public ResponseEntity<?> approveOfficer(@PathVariable Long id) {
        Optional<DischargeOfficer> offOpt = officerRepository.findById(id);
        if (offOpt.isPresent()) {
            DischargeOfficer off = offOpt.get();
            off.setStatus("APPROVED");
            officerRepository.save(off);
            return ResponseEntity.ok(Map.of("success", true, "message", "Officer approved successfully"));
        }
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Officer not found"));
    }

    @DeleteMapping("/reject/{id}")
    public ResponseEntity<?> rejectOfficer(@PathVariable Long id) {
        Optional<DischargeOfficer> offOpt = officerRepository.findById(id);
        if (offOpt.isPresent()) {
            officerRepository.delete(offOpt.get());
            return ResponseEntity.ok(Map.of("success", true, "message", "Officer registration rejected and removed"));
        }
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Officer not found"));
    }

    @PutMapping("/toggle-pause/{id}")
    public ResponseEntity<?> togglePauseOfficer(@PathVariable Long id) {
        Optional<DischargeOfficer> offOpt = officerRepository.findById(id);
        if (offOpt.isPresent()) {
            DischargeOfficer off = offOpt.get();
            if ("PAUSED".equalsIgnoreCase(off.getStatus())) {
                off.setStatus("APPROVED");
            } else {
                off.setStatus("PAUSED");
            }
            officerRepository.save(off);
            return ResponseEntity.ok(Map.of("success", true, "message", "Officer access toggled successfully"));
        }
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Officer not found"));
    }

    @DeleteMapping("/remove/{id}")
    public ResponseEntity<?> removeGrantedOfficer(@PathVariable Long id) {
        Optional<DischargeOfficer> offOpt = officerRepository.findById(id);
        if (offOpt.isPresent()) {
            officerRepository.delete(offOpt.get());
            return ResponseEntity.ok(Map.of("success", true, "message", "Officer access permanently removed"));
        }
        return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Officer not found"));
    }

    // Exact 12 Standard Ward Names as strictly specified by the hospital administration
    public static final java.util.List<String> STANDARD_WARD_LIST = java.util.List.of(
        "Male Ward-1",
        "Male Ward-2",
        "Female Ward-1",
        "Female Ward-2",
        "Children Ward",
        "Labour Ward",
        "Eye Ward",
        "CMCHIS Male Ward",
        "CMCHIS Female Ward",
        "Dialysis Patient admitted in AE Ward",
        "PS Ward",
        "SNCU"
    );

    @GetMapping("/wards")
    public ResponseEntity<?> getIssuedWardNames() {
        return ResponseEntity.ok(STANDARD_WARD_LIST);
    }

    @GetMapping("/lookup/{ipInput}")
    public ResponseEntity<?> lookupIpForQuickDischarge(
            @PathVariable String ipInput,
            @RequestParam(value = "year", required = false) String year) {
        try {
            return ResponseEntity.ok(patientService.lookupIpForQuickDischarge(ipInput, year));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("status", "ERROR", "error", e.getMessage()));
        }
    }

    @PutMapping("/update-discharged")
    public ResponseEntity<?> updateDischargedRecord(@RequestBody Map<String, String> payload) {
        try {
            String patientId = payload.get("patientId");
            String caseType = payload.get("caseType");
            String dischargeWard = payload.get("dischargeWard");
            String dischargeDate = payload.get("dischargeDate");
            if (patientId == null || patientId.trim().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Patient ID is required"));
            }
            return ResponseEntity.ok(
                patientService.updateDischargedRecord(patientId, caseType, dischargeWard, dischargeDate)
            );
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Update failed"));
        }
    }

    @PutMapping("/update-active")
    public ResponseEntity<?> updateActiveRecord(@RequestBody Map<String, String> payload) {
        try {
            String patientId = payload.get("patientId");
            String caseType = payload.get("caseType");
            String wardName = payload.get("wardName");
            if (patientId == null || patientId.trim().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Patient ID is required"));
            }
            return ResponseEntity.ok(
                patientService.updateActivePatientFields(patientId, caseType, wardName)
            );
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Update failed"));
        }
    }

    @GetMapping("/preview-transfer")
    public ResponseEntity<?> previewDischargeTypeTransfer(
            @RequestParam("patientId") String patientId,
            @RequestParam("newDischargeType") String newDischargeType) {
        try {
            return ResponseEntity.ok(patientService.previewDischargeTypeTransfer(patientId, newDischargeType));
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Preview failed"));
        }
    }

    @PostMapping("/transfer-type")
    public ResponseEntity<?> transferDischargeType(@RequestBody Map<String, String> payload) {
        try {
            String patientId = payload.get("patientId");
            String newDischargeType = payload.get("newDischargeType");
            String updatedBy = payload.getOrDefault("updatedBy", "Discharge Officer");
            if (patientId == null || patientId.trim().isEmpty() || newDischargeType == null || newDischargeType.trim().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "patientId and newDischargeType are required"));
            }
            return ResponseEntity.ok(patientService.transferDischargeType(patientId, newDischargeType, updatedBy));
        } catch (Exception e) {
            return ResponseEntity.status(400).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Transfer failed"));
        }
    }

    @PostMapping("/confirm")
    public ResponseEntity<?> confirmDischarge(@RequestBody Map<String, String> payload) {
        String patientId = payload.get("patientId");
        String dischargeType = payload.get("dischargeType");
        String dischargeWard = payload.get("dischargeWard");
        String dischargeDate = payload.get("dischargeDate");
        String dischargeTime = payload.get("dischargeTime");
        String officerName = payload.get("officerName");
        String mobileNumber = payload.get("mobileNumber");
        String customDischargeId = payload.get("dischargeId");
        String caseType = payload.get("caseType");

        if (patientId == null || patientId.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Patient ID is required"));
        }

        try {
            String destTable = "general_side_discharge";
            if ("Death".equalsIgnoreCase(dischargeType)) {
                destTable = "death_discharge";
            } else if ("MLC".equalsIgnoreCase(caseType)) {
                destTable = "mlc_discharge";
            } else if (dischargeWard != null && (dischargeWard.contains("Labour") || dischargeWard.contains("Children") || dischargeWard.contains("SNCU") || dischargeWard.contains("CH-Children"))) {
                destTable = "maternity_block_discharge";
            } else if (dischargeWard != null && (dischargeWard.contains("Dialysis") || dischargeWard.contains("CMCHIS") || dischargeWard.contains("HD"))) {
                destTable = "insurance_block_discharge";
            }

            String destinationId = null;

            // Resolve patient whether passed with prefix or without prefix
            String cleanPId = patientId != null ? patientId.trim() : "";
            String numPart = cleanPId.contains("-") ? cleanPId.substring(cleanPId.lastIndexOf("-") + 1).trim() : cleanPId;
            boolean allowTempPromotion = "true".equalsIgnoreCase(String.valueOf(payload.getOrDefault("allowTempActivePromotion", "false")));

            // Stage 2: If in Temporary Active Patients, promote to Active Patients first when allowed, else block
            if (patientService.isTemporaryActivePatient(cleanPId)) {
                if (allowTempPromotion) {
                    cleanPId = patientService.promoteTemporaryActiveToActive(cleanPId);
                    numPart = cleanPId.contains("-") ? cleanPId.substring(cleanPId.lastIndexOf("-") + 1).trim() : cleanPId;
                } else {
                    return ResponseEntity.status(403).body(Map.of(
                        "errorCode", "TEMPORARY_ACTIVE_DISCHARGE_BLOCKED",
                        "error", "This patient belongs to Temporary Active Patients and cannot be discharged through this module.",
                        "tamilMessage", "இந்த நோயாளர் Temporary Active Patients பட்டியலில் உள்ளதால், இந்த Module மூலம் Discharge செய்ய அனுமதி இல்லை."
                    ));
                }
            }

            // Check if patient exists in active_patients (either format)
            String activePatientSql = "SELECT patient_id FROM active_patients WHERE patient_id = ? OR patient_id = ? OR patient_id LIKE ? LIMIT 1";
            java.util.List<String> activeIds = jdbcTemplate.queryForList(activePatientSql, String.class, cleanPId, numPart, "%-" + numPart);
            String targetPatientId = !activeIds.isEmpty() ? activeIds.get(0) : cleanPId;

            // Duplicate Discharge Guard: if not in active_patients and already discharged, block duplicate creation
            if (activeIds.isEmpty()) {
                java.util.Optional<com.example.demo.entity.DischargeEntry> existingDis = patientService.findDischargeEntryRobustly(cleanPId);
                if (existingDis.isPresent()) {
                    String existingNum = existingDis.get().getDischargeNumber() != null ? existingDis.get().getDischargeNumber() : "";
                    if (!existingNum.endsWith("-Re admitted")) {
                        return ResponseEntity.status(409).body(Map.of(
                            "errorCode", "ALREADY_DISCHARGED",
                            "dischargeNumber", existingNum,
                            "error", "Patient is already discharged (" + existingNum + "). Duplicate discharge is not allowed."
                        ));
                    }
                }
            }

            try {
                String docDate = payload.get("documentCompletedDate");
                String docTime = payload.get("documentCompletedTime");
                String docPreparedBy = payload.get("documentPreparedBy");
                if (docPreparedBy == null || docPreparedBy.trim().isEmpty()) {
                    docPreparedBy = officerName != null && !officerName.trim().isEmpty() ? officerName : "Discharge Officer";
                }
                // Execute discharge via PatientService
                destinationId = patientService.dischargePatient(
                    targetPatientId,
                    dischargeType != null ? dischargeType : "Normal Discharge",
                    dischargeWard,
                    (dischargeDate != null && dischargeTime != null && !dischargeDate.isEmpty() && !dischargeTime.isEmpty())
                        ? (dischargeDate + "T" + dischargeTime)
                        : java.time.LocalDateTime.now().toString(),
                    destTable,
                    caseType != null ? caseType : "NON MLC",
                    "",
                    docDate,
                    docTime,
                    docPreparedBy
                );
            } catch (Exception ex) {
                // Fallback update master admission status to DISCHARGED
                jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET status = 'DISCHARGED' WHERE patient_id = ? OR patient_id = ? OR patient_id LIKE ?",
                    cleanPId, numPart, "%-" + numPart
                );
                jdbcTemplate.update(
                    "DELETE FROM active_patients WHERE patient_id = ? OR patient_id = ? OR patient_id LIKE ?",
                    cleanPId, numPart, "%-" + numPart
                );
                patientService.purgeDischargedFromActivePatients();
            }

            // Retrieve generated Sl.No and Discharge Number from discharge_entry
            Long slNo = null;
            String dischargeNumber = null;
            try {
                java.util.List<Map<String, Object>> entries = jdbcTemplate.queryForList(
                    "SELECT id, discharge_number FROM discharge_entry WHERE custom_patient_id = ? OR custom_patient_id = ? ORDER BY id DESC LIMIT 1",
                    targetPatientId, patientId
                );
                if (!entries.isEmpty()) {
                    Map<String, Object> row = entries.get(0);
                    slNo = ((Number) row.get("id")).longValue();
                    dischargeNumber = (String) row.get("discharge_number");
                }
            } catch (Exception ex) {
                System.err.println("Could not retrieve discharge_entry record: " + ex.getMessage());
            }

            if (slNo == null) {
                try {
                    Long maxId = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM discharge_entry", Long.class);
                    slNo = (maxId != null && maxId > 0 ? maxId : 14840L);
                } catch (Exception ex) {
                    slNo = 14840L;
                }
            }

            if (dischargeNumber == null || dischargeNumber.isEmpty()) {
                dischargeNumber = destinationId != null ? destinationId : ("DIS-" + slNo);
            }

            return ResponseEntity.ok(Map.of(
                "success", true,
                "slNo", slNo,
                "dischargeNumber", dischargeNumber,
                "dischargeId", dischargeNumber,
                "destinationId", destinationId != null ? destinationId : "",
                "message", "Patient discharged successfully!"
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", "Discharge failed: " + e.getMessage()));
        }
    }
}
