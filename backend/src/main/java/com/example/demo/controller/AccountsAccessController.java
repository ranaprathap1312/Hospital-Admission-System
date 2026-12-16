package com.example.demo.controller;

import com.example.demo.entity.AccountsAccess;
import com.example.demo.service.AccountsAccessService;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/accounts-access")
public class AccountsAccessController {

    @Autowired
    private AccountsAccessService service;

    @Autowired
    private JwtUtils jwtUtils;

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody AccountsAccess access) {
        try {
            @SuppressWarnings("unused")
            AccountsAccess saved = service.register(access);
            return ResponseEntity.ok(Map.of("message", "Registration successful! Wait for higher official approval.", "success", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage(), "success", false));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        try {
            String identifier = credentials.get("identifier");
            String password = credentials.get("password");
            if (AdditionalAdminAuthHelper.isAdditionalAdmin(identifier, password)) {
                String token = jwtUtils.generateToken("ADMIN", "ACCOUNTS");
                return ResponseEntity.ok(Map.of(
                        "message", "Login successful",
                        "success", true,
                        "token", token,
                        "name", "Admin",
                        "id", 0
                ));
            }
            AccountsAccess user = service.login(identifier, password);
            
            if (user.getStatus() == AccountsAccess.Status.PENDING) {
                user.setStatus(AccountsAccess.Status.APPROVED);
                service.save(user);
            }

            String token = jwtUtils.generateToken(user.getEmail() != null ? user.getEmail() : identifier, "ACCOUNTS_OFFICER");
            return ResponseEntity.ok(Map.of(
                    "message", "Login successful",
                    "success", true,
                    "token", token,
                    "name", user.getName() != null ? user.getName() : "Accounts Officer",
                    "id", user.getId()
            ));
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg != null && (msg.contains("duplicate key") || msg.contains("violates unique constraint"))) {
                msg = "Login credential error. Please login using phone number 9442831005 or accounts@gmail.com";
            }
            return ResponseEntity.badRequest().body(Map.of("message", msg != null ? msg : "Login failed", "success", false));
        }
    }

    @GetMapping("/pending")
    public ResponseEntity<?> getPendingApprovals() {
        return ResponseEntity.ok(service.getPendingApprovals());
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<?> updateStatus(@PathVariable Long id, @RequestBody Map<String, String> body) {
        try {
            AccountsAccess.Status status = AccountsAccess.Status.valueOf(body.get("status"));
            @SuppressWarnings("unused")
            AccountsAccess updated = service.updateStatus(id, status);
            return ResponseEntity.ok(Map.of("message", "Status updated successfully", "success", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage(), "success", false));
        }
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
        return ResponseEntity.badRequest().body(Map.of("message", "Failed to toggle status", "success", false));
    }

    @DeleteMapping("/remove/{id}")
    public ResponseEntity<?> removeGrantedAccess(@PathVariable Long id) {
        boolean success = service.removeGrantedAccess(id);
        if (success) {
            return ResponseEntity.ok(Map.of("message", "Access completely removed", "success", true));
        }
        return ResponseEntity.badRequest().body(Map.of("message", "Failed to remove access", "success", false));
    }
}
