package com.example.demo.controller;

import com.example.demo.entity.*;
import com.example.demo.repository.*;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import jakarta.annotation.PostConstruct;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/record-room")
public class RecordRoomController {

    @Autowired
    private RecordRoomUserRepository userRepository;

    @Autowired
    private MasterRecordTypeRepository recordTypeRepository;

    @Autowired
    private MasterReceiverRepository receiverRepository;

    @Autowired
    private MasterDepartmentRepository departmentRepository;

    @Autowired
    private RecordRoomEntryRepository entryRepository;

    @Autowired
    private RecordRoomIssueRepository issueRepository;

    @Autowired
    private RecordRoomAuditTrailRepository auditTrailRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtUtils jwtUtils;

    // --- SEED MASTER DATA ON STARTUP ---
    @PostConstruct
    public void seedMasters() {
        if (departmentRepository.count() == 0) {
            String[] depts = {
                "Administration", "Accounts", "Medical", "Nursing",
                "Pharmacy", "Laboratory", "CT Scan", "CMCHIS"
            };
            for (String dept : depts) {
                departmentRepository.save(new MasterDepartment(dept));
            }
        }

        if (recordTypeRepository.count() == 0) {
            String[] types = {
                "Attendance Register", "Service Register", "Stock Register", "Cash Book",
                "Leave Register", "Audit Register", "Record Destruction Register", "Vehicle Log Book",
                "OP Register", "IP Register", "Birth Register", "Death Register", "General Ledger",
                "Voucher Register", "Indent Book", "Admission Register", "Discharge Register",
                "Operation Theatre Register", "Maternity Register", "MLC Register", "AR Register",
                "Requisition Register", "Equipment Register", "Condemnation Register", "Meeting Minutes Register",
                "Despatch Register", "Local Delivery Register", "Stamp Register", "Telephone Register",
                "Visitors Register", "Key Register", "Security Register", "Feedback Register",
                "Complaints Register", "Diet Register", "Linen Register", "Sanitation Register",
                "Infection Control Register", "Biomedical Waste Register", "Blood Bank Register",
                "Laboratory Register", "X-Ray Register", "Pharmacy Register", "Emergency Register",
                "Casualty Register", "Ambulance Register", "Referral Register", "Medico-Legal Register",
                "Post Mortem Register", "Police Intimation Register", "Death Cause Register",
                "Birth Intimation Register", "Vaccination Register", "Family Planning Register",
                "Immunization Register", "Audit Para Register", "Court Case Register",
                "Right to Information Register", "Service Book Register", "Asset Register"
            };
            for (String type : types) {
                recordTypeRepository.save(new MasterRecordType(type));
            }
        }

        // Seed a default admin if none exists
        if (userRepository.count() == 0) {
            RecordRoomUser admin = new RecordRoomUser();
            admin.setUsername("admin");
            admin.setPassword(passwordEncoder.encode("admin123"));
            admin.setRole("ADMIN");
            admin.setName("Default Admin");
            admin.setPhone("9876543210");
            admin.setStatus("APPROVED");
            userRepository.save(admin);
        }
    }

    // --- AUTHENTICATION ---
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RecordRoomUser user) {
        try {
            if (userRepository.findByUsername(user.getUsername()).isPresent()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Username is already taken", "success", false));
            }
            user.setPassword(passwordEncoder.encode(user.getPassword()));
            if (user.getRole() == null) {
                user.setRole("USER");
            }
            user.setStatus("APPROVED");
            RecordRoomUser saved = userRepository.save(user);
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("message", "User registered successfully", "success", true, "user", saved));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String username = credentials.get("username");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(username, password)) {
            String token = jwtUtils.generateToken("ADMIN", "RECORD_ROOM_ADMIN");
            return ResponseEntity.ok(Map.of(
                    "message", "Login successful",
                    "success", true,
                    "token", token,
                    "userId", 0,
                    "username", "ADMIN",
                    "role", "ADMIN",
                    "name", "Admin"
            ));
        }

        try {
            Optional<RecordRoomUser> userOpt = userRepository.findByUsername(username);
            if (userOpt.isPresent()) {
                RecordRoomUser user = userOpt.get();
                if (passwordEncoder.matches(password, user.getPassword())) {
                    String token = jwtUtils.generateToken(user.getUsername(), "RECORD_ROOM_" + user.getRole());
                    return ResponseEntity.ok(Map.of(
                        "message", "Login successful",
                        "success", true,
                        "token", token,
                        "userId", user.getId(),
                        "username", user.getUsername(),
                        "role", user.getRole(),
                        "name", user.getName()
                    ));
                }
            }
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Invalid username or password", "success", false));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    // --- MASTERS CRUD ---
    @GetMapping("/masters")
    public ResponseEntity<?> getMasters() {
        return ResponseEntity.ok(Map.of(
            "recordTypes", recordTypeRepository.findAll(),
            "departments", departmentRepository.findAll(),
            "receivers", receiverRepository.findAll()
        ));
    }

    @PostMapping("/master-record-types")
    public ResponseEntity<?> addRecordType(@RequestBody MasterRecordType type) {
        if (recordTypeRepository.findByName(type.getName()).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Record Type already exists"));
        }
        return ResponseEntity.ok(recordTypeRepository.save(type));
    }

    @DeleteMapping("/master-record-types/{id}")
    public ResponseEntity<?> deleteRecordType(@PathVariable Long id) {
        recordTypeRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Deleted successfully"));
    }

    @PostMapping("/master-receivers")
    public ResponseEntity<?> addReceiver(@RequestBody MasterReceiver receiver) {
        return ResponseEntity.ok(receiverRepository.save(receiver));
    }

    @DeleteMapping("/master-receivers/{id}")
    public ResponseEntity<?> deleteReceiver(@PathVariable Long id) {
        receiverRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Deleted successfully"));
    }

    @PostMapping("/master-departments")
    public ResponseEntity<?> addDepartment(@RequestBody MasterDepartment dept) {
        if (departmentRepository.findByName(dept.getName()).isPresent()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Department already exists"));
        }
        return ResponseEntity.ok(departmentRepository.save(dept));
    }

    @DeleteMapping("/master-departments/{id}")
    public ResponseEntity<?> deleteDepartment(@PathVariable Long id) {
        departmentRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Deleted successfully"));
    }

    // --- SUGGEST LATEST LOCATION ---
    @GetMapping("/latest-location")
    public ResponseEntity<?> getLatestLocation() {
        RecordRoomEntry latest = entryRepository.findFirstByOrderByIdDesc();
        if (latest != null) {
            return ResponseEntity.ok(Map.of(
                "almirahNumber", latest.getAlmirahNumber() != null ? latest.getAlmirahNumber() : "",
                "boxNumber", latest.getBoxNumber() != null ? latest.getBoxNumber() : "",
                "rackNumber", latest.getRackNumber() != null ? latest.getRackNumber() : "",
                "shelfNumber", latest.getShelfNumber() != null ? latest.getShelfNumber() : "",
                "bundleNumber", latest.getBundleNumber() != null ? latest.getBundleNumber() : ""
            ));
        }
        return ResponseEntity.ok(Map.of(
            "almirahNumber", "", "boxNumber", "", "rackNumber", "", "shelfNumber", "", "bundleNumber", ""
        ));
    }

    // --- RECORD ENTRIES CRUD WITH VALIDATIONS ---
    @PostMapping("/entries")
    public ResponseEntity<?> createEntry(@RequestBody RecordRoomEntry entry, @RequestHeader("username") String username) {
        try {
            // Determine destruction due date based on received date and retention category
            if (entry.getReceivedDate() != null && entry.getRetentionCategory() != null) {
                LocalDate received = entry.getReceivedDate();
                String category = entry.getRetentionCategory();
                if ("1 Year".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(1));
                } else if ("3 Years".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(3));
                } else if ("10 Years".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(10));
                } else if ("Permanent Preservation".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(null);
                    entry.setStatus("PERMANENT");
                }
            }

            // Case 1: Letters Module Bulk Split
            if ("LETTER".equalsIgnoreCase(entry.getType()) && entry.getLetterNumber() != null) {
                String inputLetters = entry.getLetterNumber().trim();
                // Split by commas, spaces, or tabs
                String[] letters = inputLetters.split("[,\\s\\t]+");
                List<String> validLetters = Arrays.stream(letters)
                        .map(String::trim)
                        .filter(l -> !l.isEmpty())
                        .collect(Collectors.toList());

                if (validLetters.size() > 50) {
                    return ResponseEntity.badRequest().body(Map.of(
                        "message", "Cannot enter more than 50 letters at a time (ஒரே உள்ளீட்டில் 50 கடிதங்களுக்கு மேல் அனுமதிக்கப்படாது)",
                        "success", false
                    ));
                }

                if (validLetters.size() > 1) {
                    List<RecordRoomEntry> savedList = new ArrayList<>();
                    for (String singleLetter : validLetters) {
                        RecordRoomEntry subEntry = new RecordRoomEntry();
                        // Copy properties
                        subEntry.setType("LETTER");
                        subEntry.setDepartment(entry.getDepartment());
                        subEntry.setLetterNumber(singleLetter);
                        subEntry.setRecordMaintainedBy(entry.getRecordMaintainedBy());
                        subEntry.setDesignation(entry.getDesignation());
                        subEntry.setStartDate(entry.getStartDate());
                        subEntry.setEndDate(entry.getEndDate());
                        subEntry.setReceivedDate(entry.getReceivedDate());
                        subEntry.setRetentionCategory(entry.getRetentionCategory());
                        subEntry.setDestructionDueDate(entry.getDestructionDueDate());
                        subEntry.setProceedingsNumber(entry.getProceedingsNumber());
                        subEntry.setDisposalOrderNumber(entry.getDisposalOrderNumber());
                        subEntry.setDisposalOffice(entry.getDisposalOffice());
                        subEntry.setRemarks(entry.getRemarks());
                        subEntry.setAlmirahNumber(entry.getAlmirahNumber());
                        subEntry.setRackNumber(entry.getRackNumber());
                        subEntry.setShelfNumber(entry.getShelfNumber());
                        subEntry.setBoxNumber(entry.getBoxNumber());
                        subEntry.setBundleNumber(entry.getBundleNumber());
                        subEntry.setStatus(entry.getStatus());

                        savedList.add(entryRepository.save(subEntry));
                    }
                    auditTrailRepository.save(new RecordRoomAuditTrail(username, "CREATE", "Bulk created " + savedList.size() + " letters"));
                    return ResponseEntity.status(HttpStatus.CREATED).body(savedList);
                }
            }

            // Case 2: Standard Record Entry with Period Validation
            if ("RECORD".equalsIgnoreCase(entry.getType())) {
                if (entry.getStartDate() == null || entry.getEndDate() == null) {
                    return ResponseEntity.badRequest().body(Map.of("message", "Start Date and End Date are required for records"));
                }
                if (entry.getEndDate().isBefore(entry.getStartDate())) {
                    return ResponseEntity.badRequest().body(Map.of("message", "End Date cannot be before Start Date"));
                }

                List<RecordRoomEntry> existing = entryRepository.findByRecordNameAndDepartmentOrderByEndDateDesc(
                        entry.getRecordName(), entry.getDepartment());

                if (!existing.isEmpty()) {
                    RecordRoomEntry latest = existing.get(0);
                    LocalDate expectedStart = latest.getEndDate().plusDays(1);

                    if (!entry.getStartDate().equals(expectedStart)) {
                        String errMsg = String.format(
                            "Record Period Validation Failed. Start Date must be exactly the day after the previous End Date (%s). No gaps or overlaps allowed. (முந்தைய End Date (%s)-க்கு அடுத்த நாளே Start Date வர வேண்டும். Gap / Overlap இருக்கக்கூடாது.)",
                            expectedStart, latest.getEndDate()
                        );
                        return ResponseEntity.badRequest().body(Map.of("message", errMsg, "success", false));
                    }
                }
            }

            RecordRoomEntry saved = entryRepository.save(entry);
            auditTrailRepository.save(new RecordRoomAuditTrail(username, "CREATE", "Created record with Serial No: " + saved.getId()));
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);

        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/entries")
    public ResponseEntity<?> getAllEntries(
            @RequestParam(required = false) String department,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status) {
        List<RecordRoomEntry> list = entryRepository.findAll();
        if (department != null && !department.isEmpty()) {
            list = list.stream().filter(e -> department.equalsIgnoreCase(e.getDepartment())).collect(Collectors.toList());
        }
        if (type != null && !type.isEmpty()) {
            list = list.stream().filter(e -> type.equalsIgnoreCase(e.getType())).collect(Collectors.toList());
        }
        if (status != null && !status.isEmpty()) {
            list = list.stream().filter(e -> status.equalsIgnoreCase(e.getStatus())).collect(Collectors.toList());
        }
        // Check for overdue issues (temporary issued but return date is past)
        LocalDate today = LocalDate.now();
        for (RecordRoomEntry entry : list) {
            if ("ISSUED".equalsIgnoreCase(entry.getStatus())) {
                List<RecordRoomIssue> activeIssues = issueRepository.findByRecordEntryIdOrderByIdDesc(entry.getId());
                if (!activeIssues.isEmpty()) {
                    RecordRoomIssue active = activeIssues.get(0);
                    if ("ISSUED".equalsIgnoreCase(active.getStatus()) && active.getExpectedReturnDate() != null && active.getExpectedReturnDate().isBefore(today)) {
                        // Mark as OVERDUE conceptually for front-end rendering
                        entry.setStatus("OVERDUE");
                    }
                }
            }
        }
        list.sort((a, b) -> b.getId().compareTo(a.getId()));
        return ResponseEntity.ok(list);
    }

    @PutMapping("/entries/{id}")
    public ResponseEntity<?> updateEntry(@PathVariable Long id, @RequestBody RecordRoomEntry entryDetails, @RequestHeader("username") String username) {
        Optional<RecordRoomEntry> opt = entryRepository.findById(id);
        if (opt.isPresent()) {
            RecordRoomEntry entry = opt.get();
            entry.setDepartment(entryDetails.getDepartment());
            entry.setRecordName(entryDetails.getRecordName());
            entry.setLetterNumber(entryDetails.getLetterNumber());
            entry.setRecordMaintainedBy(entryDetails.getRecordMaintainedBy());
            entry.setDesignation(entryDetails.getDesignation());
            entry.setStartDate(entryDetails.getStartDate());
            entry.setEndDate(entryDetails.getEndDate());
            entry.setReceivedDate(entryDetails.getReceivedDate());
            entry.setRetentionCategory(entryDetails.getRetentionCategory());
            
            if (entryDetails.getReceivedDate() != null && entryDetails.getRetentionCategory() != null) {
                LocalDate received = entryDetails.getReceivedDate();
                String category = entryDetails.getRetentionCategory();
                if ("1 Year".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(1));
                } else if ("3 Years".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(3));
                } else if ("10 Years".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(received.plusYears(10));
                } else if ("Permanent Preservation".equalsIgnoreCase(category)) {
                    entry.setDestructionDueDate(null);
                    entry.setStatus("PERMANENT");
                }
            }
            
            entry.setProceedingsNumber(entryDetails.getProceedingsNumber());
            entry.setDisposalOrderNumber(entryDetails.getDisposalOrderNumber());
            entry.setDisposalOffice(entryDetails.getDisposalOffice());
            entry.setRemarks(entryDetails.getRemarks());
            entry.setAlmirahNumber(entryDetails.getAlmirahNumber());
            entry.setRackNumber(entryDetails.getRackNumber());
            entry.setShelfNumber(entryDetails.getShelfNumber());
            entry.setBoxNumber(entryDetails.getBoxNumber());
            entry.setBundleNumber(entryDetails.getBundleNumber());

            RecordRoomEntry updated = entryRepository.save(entry);
            auditTrailRepository.save(new RecordRoomAuditTrail(username, "UPDATE", "Updated entry: " + id));
            return ResponseEntity.ok(updated);
        }
        return ResponseEntity.notFound().build();
    }

    @DeleteMapping("/entries/{id}")
    public ResponseEntity<?> deleteEntry(@PathVariable Long id, @RequestHeader("username") String username) {
        entryRepository.deleteById(id);
        auditTrailRepository.save(new RecordRoomAuditTrail(username, "DELETE", "Deleted entry: " + id));
        return ResponseEntity.ok(Map.of("message", "Deleted successfully"));
    }

    // --- RECORD ISSUE REGISTER ---
    @PostMapping("/entries/{id}/issue")
    public ResponseEntity<?> issueRecord(@PathVariable Long id, @RequestBody RecordRoomIssue issueDetails, @RequestHeader("username") String username) {
        Optional<RecordRoomEntry> opt = entryRepository.findById(id);
        if (opt.isPresent()) {
            RecordRoomEntry entry = opt.get();
            if ("ISSUED".equalsIgnoreCase(entry.getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "Record is already temporarily issued (பதிவேடு ஏற்கனவே வழங்கப்பட்டுவிட்டது)"));
            }

            entry.setStatus("ISSUED");
            entryRepository.save(entry);

            issueDetails.setRecordEntryId(id);
            issueDetails.setStatus("ISSUED");
            if (issueDetails.getIssueDate() == null) {
                issueDetails.setIssueDate(LocalDate.now());
            }
            RecordRoomIssue savedIssue = issueRepository.save(issueDetails);
            auditTrailRepository.save(new RecordRoomAuditTrail(username, "ISSUE", "Issued record " + id + " to " + issueDetails.getReceiverName()));
            return ResponseEntity.ok(savedIssue);
        }
        return ResponseEntity.notFound().build();
    }

    // --- RECORD RECEIVE REGISTER ---
    @PostMapping("/entries/{id}/receive")
    public ResponseEntity<?> receiveRecord(@PathVariable Long id, @RequestBody Map<String, String> returnDetails, @RequestHeader("username") String username) {
        Optional<RecordRoomEntry> opt = entryRepository.findById(id);
        if (opt.isPresent()) {
            RecordRoomEntry entry = opt.get();
            List<RecordRoomIssue> activeIssues = issueRepository.findByRecordEntryIdOrderByIdDesc(id);
            if (activeIssues.isEmpty() || !"ISSUED".equalsIgnoreCase(activeIssues.get(0).getStatus())) {
                return ResponseEntity.badRequest().body(Map.of("message", "No active issue found for this record (இந்த பதிவேடு வெளியே வழங்கப்படவில்லை)"));
            }

            RecordRoomIssue issue = activeIssues.get(0);
            issue.setStatus("RECEIVED");
            issue.setReceiveDate(returnDetails.get("receiveDate") != null ? LocalDate.parse(returnDetails.get("receiveDate")) : LocalDate.now());
            issue.setReceivedBy(returnDetails.get("receivedBy"));
            issue.setReceiveRemarks(returnDetails.get("remarks"));
            issueRepository.save(issue);

            // Revert record status back to AVAILABLE
            entry.setStatus("AVAILABLE");
            entryRepository.save(entry);

            auditTrailRepository.save(new RecordRoomAuditTrail(username, "RECEIVE", "Received back record " + id));
            return ResponseEntity.ok(issue);
        }
        return ResponseEntity.notFound().build();
    }

    // --- ISSUE HISTORY LOGS ---
    @GetMapping("/entries/{id}/history")
    public ResponseEntity<?> getIssueHistory(@PathVariable Long id) {
        return ResponseEntity.ok(issueRepository.findByRecordEntryIdOrderByIdDesc(id));
    }

    // --- AUDIT TRAIL LOGS ---
    @GetMapping("/audit-trails")
    public ResponseEntity<?> getAuditTrails() {
        List<RecordRoomAuditTrail> list = auditTrailRepository.findAll();
        list.sort((a, b) -> b.getId().compareTo(a.getId()));
        return ResponseEntity.ok(list);
    }

    // --- BACKUP AND RESTORE ---
    @GetMapping("/backup")
    public ResponseEntity<?> exportBackup() {
        Map<String, Object> backupData = new HashMap<>();
        backupData.put("users", userRepository.findAll());
        backupData.put("recordTypes", recordTypeRepository.findAll());
        backupData.put("receivers", receiverRepository.findAll());
        backupData.put("departments", departmentRepository.findAll());
        backupData.put("entries", entryRepository.findAll());
        backupData.put("issues", issueRepository.findAll());
        backupData.put("auditTrails", auditTrailRepository.findAll());
        return ResponseEntity.ok(backupData);
    }

    @PostMapping("/restore")
    public ResponseEntity<?> importRestore(@RequestBody Map<String, List<Map<String, Object>>> backupData, @RequestHeader("username") String username) {
        try {
            // Restore record entries safely
            if (backupData.containsKey("entries")) {
                entryRepository.deleteAll();
                for (Map<String, Object> item : backupData.get("entries")) {
                    RecordRoomEntry entry = new RecordRoomEntry();
                    if (item.get("id") != null) entry.setId(Long.valueOf(item.get("id").toString()));
                    entry.setType((String) item.get("type"));
                    entry.setDepartment((String) item.get("department"));
                    entry.setRecordName((String) item.get("recordName"));
                    entry.setLetterNumber((String) item.get("letterNumber"));
                    entry.setRecordMaintainedBy((String) item.get("recordMaintainedBy"));
                    entry.setDesignation((String) item.get("designation"));
                    if (item.get("startDate") != null) entry.setStartDate(LocalDate.parse(item.get("startDate").toString()));
                    if (item.get("endDate") != null) entry.setEndDate(LocalDate.parse(item.get("endDate").toString()));
                    if (item.get("receivedDate") != null) entry.setReceivedDate(LocalDate.parse(item.get("receivedDate").toString()));
                    entry.setRetentionCategory((String) item.get("retentionCategory"));
                    if (item.get("destructionDueDate") != null) entry.setDestructionDueDate(LocalDate.parse(item.get("destructionDueDate").toString()));
                    entry.setProceedingsNumber((String) item.get("proceedingsNumber"));
                    entry.setDisposalOrderNumber((String) item.get("disposalOrderNumber"));
                    entry.setDisposalOffice((String) item.get("disposalOffice"));
                    entry.setRemarks((String) item.get("remarks"));
                    entry.setAlmirahNumber((String) item.get("almirahNumber"));
                    entry.setRackNumber((String) item.get("rackNumber"));
                    entry.setShelfNumber((String) item.get("shelfNumber"));
                    entry.setBoxNumber((String) item.get("boxNumber"));
                    entry.setBundleNumber((String) item.get("bundleNumber"));
                    entry.setStatus((String) item.get("status"));
                    entryRepository.save(entry);
                }
            }

            if (backupData.containsKey("issues")) {
                issueRepository.deleteAll();
                for (Map<String, Object> item : backupData.get("issues")) {
                    RecordRoomIssue issue = new RecordRoomIssue();
                    if (item.get("id") != null) issue.setId(Long.valueOf(item.get("id").toString()));
                    if (item.get("recordEntryId") != null) issue.setRecordEntryId(Long.valueOf(item.get("recordEntryId").toString()));
                    issue.setReceiverName((String) item.get("receiverName"));
                    issue.setReceiverDesignation((String) item.get("receiverDesignation"));
                    issue.setReceiverOffice((String) item.get("receiverOffice"));
                    issue.setReceiverAddress((String) item.get("receiverAddress"));
                    issue.setReceiverPhone((String) item.get("receiverPhone"));
                    issue.setPurpose((String) item.get("purpose"));
                    if (item.get("issueDate") != null) issue.setIssueDate(LocalDate.parse(item.get("issueDate").toString()));
                    if (item.get("expectedReturnDate") != null) issue.setExpectedReturnDate(LocalDate.parse(item.get("expectedReturnDate").toString()));
                    issue.setRemarks((String) item.get("remarks"));
                    if (item.get("receiveDate") != null) issue.setReceiveDate(LocalDate.parse(item.get("receiveDate").toString()));
                    issue.setReceivedBy((String) item.get("receivedBy"));
                    issue.setReceiveRemarks((String) item.get("receiveRemarks"));
                    issue.setStatus((String) item.get("status"));
                    issueRepository.save(issue);
                }
            }

            auditTrailRepository.save(new RecordRoomAuditTrail(username, "RESTORE", "Restored database from JSON backup"));
            return ResponseEntity.ok(Map.of("message", "Database restored successfully", "success", true));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", e.getMessage(), "success", false));
        }
    }
}
