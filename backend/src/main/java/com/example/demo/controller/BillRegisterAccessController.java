package com.example.demo.controller;

import com.example.demo.entity.BillRegisterAccess;
import com.example.demo.service.BillRegisterAccessService;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/bill-register-access")
public class BillRegisterAccessController {

    @Autowired
    private BillRegisterAccessService service;

    @Autowired
    private JwtUtils jwtUtils;

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String email = credentials.get("email");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(email, password)) {
            String token = jwtUtils.generateToken("ADMIN", "BILLING");
            return ResponseEntity.ok(Map.of("message", "Login successful", "success", true, "token", token));
        }

        try {
            boolean isAuthenticated = service.login(email, password);

            if (isAuthenticated) {
                String token = jwtUtils.generateToken(email, "BILLING");
                return ResponseEntity.ok(Map.of("message", "Login successful", "success", true, "token", token));
            } else {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("message", "Invalid email or password", "success", false));
            }
        } catch (RuntimeException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody BillRegisterAccess access) {
        try {
            BillRegisterAccess newAccess = service.register(access);
            return ResponseEntity.status(HttpStatus.CREATED)
                    .body(Map.of("message", "Registration successful. Pending approval.", "success", true, "access", newAccess));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @GetMapping("/pending")
    public ResponseEntity<?> getPendingAccesses() {
        return ResponseEntity.ok(service.getPendingAccesses());
    }

    @PutMapping("/approve/{id}")
    public ResponseEntity<?> approveAccess(@PathVariable Long id) {
        boolean success = service.approveAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Access approved successfully", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Record not found", "success", false));
    }

    @DeleteMapping("/reject/{id}")
    public ResponseEntity<?> rejectAccess(@PathVariable Long id) {
        boolean success = service.rejectAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Access rejected and removed", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Record not found", "success", false));
    }

    @GetMapping("/granted")
    public ResponseEntity<?> getGrantedAccesses() {
        return ResponseEntity.ok(service.getGrantedAccesses());
    }

    @PutMapping("/toggle-pause/{id}")
    public ResponseEntity<?> togglePauseAccess(@PathVariable Long id) {
        boolean success = service.togglePauseAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Access status toggled", "success", true));
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Failed to toggle status", "success", false));
    }

    @DeleteMapping("/remove/{id}")
    public ResponseEntity<?> removeGrantedAccess(@PathVariable Long id) {
        boolean success = service.removeGrantedAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Access completely removed", "success", true));
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Failed to remove access", "success", false));
    }

    @PutMapping("/toggle-pending-bills/{id}")
    public ResponseEntity<?> togglePendingBillsAccess(@PathVariable Long id) {
        boolean success = service.togglePendingBillsAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Pending bills access toggled", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Record not found", "success", false));
    }

    @PutMapping("/toggle-bulk-upload/{id}")
    public ResponseEntity<?> toggleBulkUploadAccess(@PathVariable Long id) {
        boolean success = service.toggleBulkUploadAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Bulk upload access toggled", "success", true));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Record not found", "success", false));
    }

    @GetMapping("/user-status")
    public ResponseEntity<?> getUserStatus(@RequestParam String email) {
        java.util.Optional<BillRegisterAccess> accessOpt = service.findByEmail(email);
        if (accessOpt.isPresent()) {
            return ResponseEntity.ok(Map.of(
                "email", email,
                "pendingBillsAccess", accessOpt.get().isPendingBillsAccess(),
                "bulkUploadAccess", accessOpt.get().isBulkUploadAccess()
            ));
        }
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "User not found", "success", false));
    }
}
