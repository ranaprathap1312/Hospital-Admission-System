package com.example.demo.controller;

import com.example.demo.entity.Admin;
import com.example.demo.service.AdminService;
import com.example.demo.service.OtpService;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    @Autowired
    private AdminService adminService;

    @Autowired
    private JwtUtils jwtUtils;

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String email = credentials.get("email");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(email, password)) {
            String token = jwtUtils.generateToken("ADMIN", "ADMIN");
            return ResponseEntity.ok(Map.of(
                    "message", "Login successful",
                    "success", true,
                    "token", token,
                    "role", "ADMIN",
                    "name", "Admin",
                    "email", "ADMIN"
            ));
        }

        try {
            Admin admin = adminService.login(email, password);

            if (admin != null) {
                String role = admin.getRole();
                if (role == null || role.trim().isEmpty()) {
                    role = "ADMIN";
                }
                role = role.trim().toUpperCase();
                String token = jwtUtils.generateToken(admin.getEmail(), role);

                java.util.Map<String, Object> response = new java.util.HashMap<>();
                response.put("message", "Login successful");
                response.put("success", true);
                response.put("token", token);
                response.put("role", role);
                response.put("adminId", admin.getId());
                response.put("adminName", admin.getName() != null ? admin.getName() : "Admin");
                response.put("adminEmail", admin.getEmail());
                response.put("patientIdEditEnabled", admin.isPatientIdEditEnabled());

                return ResponseEntity.ok(response);
            } else {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("message", "Invalid email or password", "success", false));
            }
        } catch (RuntimeException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @Autowired
    private OtpService otpService;

    @PostMapping("/generate-otp")
    public ResponseEntity<?> generateOtp(@RequestBody Map<String, String> request) {
        String email = request.get("email");
        if (email == null || email.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email is required", "success", false));
        }
        
        try {
            otpService.generateAndSendOtp(email);
            return ResponseEntity.ok(Map.of("message", "OTP sent successfully to " + email, "success", true));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Failed to send OTP", "success", false));
        }
    }

    @PostMapping("/verify-otp")
    public ResponseEntity<?> verifyOtp(@RequestBody Map<String, String> request) {
        String email = request.get("email");
        String otp = request.get("otp");
        
        if (email == null || otp == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Email and OTP are required", "success", false));
        }

        boolean isValid = otpService.verifyOtp(email, otp);
        if (isValid) {
            return ResponseEntity.ok(Map.of("message", "OTP verified successfully", "success", true));
        } else {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Invalid or expired OTP", "success", false));
        }
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody Admin admin) {
        try {
            Admin newAdmin = adminService.register(admin);
            return ResponseEntity.status(HttpStatus.CREATED)
                    .body(Map.of("message", "Admin registered successfully", "success", true, "admin", newAdmin));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @PostMapping("/official/login-step1")
    public ResponseEntity<?> officialLoginStep1(@RequestBody Map<String, String> credentials) {
        String email = credentials.get("email");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(email, password)) {
            String token = jwtUtils.generateToken("ADMIN", "SUPER_ADMIN");
            return ResponseEntity.ok(Map.of(
                    "message", "Login successful",
                    "success", true,
                    "directAdmin", true,
                    "token", token,
                    "role", "SUPER_ADMIN",
                    "name", "Admin",
                    "email", "ADMIN"
            ));
        }

        try {
            boolean isValid = adminService.loginOfficialStep1(email, password);
            if (isValid) {
                // Trigger 4-digit OTP
                String otp = otpService.generateAndSendOtp(email);
                java.util.Map<String, Object> response = new java.util.HashMap<>();
                response.put("message", "Credentials valid. 4-digit OTP sent to your email.");
                response.put("success", true);
                response.put("otpSent", true);
                response.put("debugOtp", otp);
                return ResponseEntity.ok(response);
            } else {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("message", "Invalid email or password", "success", false));
            }
        } catch (RuntimeException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @PostMapping("/official/login-step2")
    public ResponseEntity<?> officialLoginStep2(@RequestBody Map<String, String> request) {
        String email = request.get("email");
        String otp = request.get("otp");
        
        boolean isValid = otpService.verifyOtp(email, otp);
        if (isValid) {
            String token = jwtUtils.generateToken(email, "SUPER_ADMIN");
            return ResponseEntity.ok(Map.of("message", "Official authorization successful", "success", true, "token", token));
        } else {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Invalid or expired 4-digit OTP. Please try again.", "success", false));
        }
    }

    @GetMapping("/pending")
    public ResponseEntity<?> getPendingAdmins() {
        return ResponseEntity.ok(adminService.getPendingAdmins());
    }

    @PutMapping("/approve/{id}")
    public ResponseEntity<?> approveAdmin(@PathVariable Long id) {
        boolean success = adminService.approveAdmin(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Admin approved successfully", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Admin not found", "success", false));
    }

    @DeleteMapping("/reject/{id}")
    public ResponseEntity<?> rejectAdmin(@PathVariable Long id) {
        boolean success = adminService.rejectAdmin(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Admin rejected and removed", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Admin not found", "success", false));
    }

    @GetMapping("/granted")
    public ResponseEntity<?> getGrantedAdmins() {
        return ResponseEntity.ok(adminService.getGrantedAdmins());
    }

    @PutMapping("/toggle-pause/{id}")
    public ResponseEntity<?> togglePauseAdmin(@PathVariable Long id) {
        boolean success = adminService.togglePauseAdmin(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Admin access status toggled", "success", true));
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Failed to toggle status or cannot modify Super Admin", "success", false));
    }

    @DeleteMapping("/remove/{id}")
    public ResponseEntity<?> removeGrantedAdmin(@PathVariable Long id) {
        boolean success = adminService.removeGrantedAdmin(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Admin access completely removed", "success", true));
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Failed to remove admin or cannot modify Super Admin", "success", false));
    }

    @PutMapping("/{id}/toggle-patient-id-edit")
    public ResponseEntity<?> togglePatientIdEdit(@PathVariable Long id) {
        boolean success = adminService.togglePatientIdEdit(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Patient ID edit access toggled", "success", true));
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Failed to toggle or cannot modify Super Admin", "success", false));
    }

    @Autowired(required = false)
    private com.example.demo.repository.A1Repository a1Repository;

    @Autowired(required = false)
    private com.example.demo.repository.A2Repository a2Repository;

    @Autowired(required = false)
    private com.example.demo.repository.A3Repository a3Repository;

    @Autowired(required = false)
    private com.example.demo.repository.A4Repository a4Repository;

    @Autowired(required = false)
    private com.example.demo.repository.AssistantBillRepository assistantBillRepository;

    @Autowired(required = false)
    private com.example.demo.repository.ApprovalBillRepository approvalBillRepository;

    @Autowired(required = false)
    private com.example.demo.repository.NewBillDetailRepository newBillDetailRepository;

    @Autowired(required = false)
    private com.example.demo.repository.DeletedBillRepository deletedBillRepository;

    @Autowired(required = false)
    private com.example.demo.repository.StockOfficerBillRepository stockOfficerBillRepository;

    @Autowired(required = false)
    private com.example.demo.repository.BillSectionOfficerBillRepository billSectionOfficerBillRepository;

    @PostMapping("/clear-test-data")
    public ResponseEntity<?> clearTestData(@RequestBody Map<String, Object> payload) {
        String pin = (String) payload.get("pin");
        String systemMode = (String) payload.get("systemMode");

        if ("PRODUCTION".equalsIgnoreCase(systemMode)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("success", false, "message", "Action blocked: System is in PRODUCTION Mode."));
        }

        if (pin == null || pin.trim().length() < 3) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("success", false, "message", "Valid Security PIN/Password required."));
        }

        try {
            long a1Count = a1Repository != null ? a1Repository.count() : 0;
            long a2Count = a2Repository != null ? a2Repository.count() : 0;
            long a3Count = a3Repository != null ? a3Repository.count() : 0;
            long a4Count = a4Repository != null ? a4Repository.count() : 0;
            long rcCount = assistantBillRepository != null ? assistantBillRepository.count() : 0;
            long approvalCount = approvalBillRepository != null ? approvalBillRepository.count() : 0;
            long newBillCount = newBillDetailRepository != null ? newBillDetailRepository.count() : 0;
            long deletedCount = deletedBillRepository != null ? deletedBillRepository.count() : 0;
            long stockCount = stockOfficerBillRepository != null ? stockOfficerBillRepository.count() : 0;
            long bsoCount = billSectionOfficerBillRepository != null ? billSectionOfficerBillRepository.count() : 0;

            if (a1Repository != null) a1Repository.deleteAll();
            if (a2Repository != null) a2Repository.deleteAll();
            if (a3Repository != null) a3Repository.deleteAll();
            if (a4Repository != null) a4Repository.deleteAll();
            if (assistantBillRepository != null) assistantBillRepository.deleteAll();
            if (approvalBillRepository != null) approvalBillRepository.deleteAll();
            if (deletedBillRepository != null) deletedBillRepository.deleteAll();
            if (stockOfficerBillRepository != null) stockOfficerBillRepository.deleteAll();
            if (billSectionOfficerBillRepository != null) billSectionOfficerBillRepository.deleteAll();
            if (newBillDetailRepository != null) newBillDetailRepository.deleteAll();

            long totalCleared = a1Count + a2Count + a3Count + a4Count + rcCount + approvalCount + newBillCount + deletedCount + stockCount + bsoCount;

            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "All test data successfully purged from all workflow tables.",
                    "totalRecordsCleared", totalCleared
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("success", false, "message", "Failed to clear test data: " + e.getMessage()));
        }
    }
}
