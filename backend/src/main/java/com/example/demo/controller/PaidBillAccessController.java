package com.example.demo.controller;

import com.example.demo.entity.PaidBillAccess;
import com.example.demo.repository.PaidBillAccessRepository;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/paid-bills/auth")
public class PaidBillAccessController {

    @Autowired
    private PaidBillAccessRepository accessRepository;

    @Autowired
    private JwtUtils jwtUtils;

    @Autowired(required = false)
    private PasswordEncoder passwordEncoder;

    @PostConstruct
    public void seedDefaultUser() {
        try {
            if (!accessRepository.existsByEmailIgnoreCase("Paidbill@gmail.com")) {
                PaidBillAccess user = new PaidBillAccess();
                user.setName("Paidbill");
                user.setEmail("Paidbill@gmail.com");
                user.setPassword(passwordEncoder != null ? passwordEncoder.encode("Paid") : "Paid");
                user.setPhoneNumber("8825390000");
                user.setRole("PAID_BILLS");
                user.setActive(true);
                accessRepository.save(user);
            }
        } catch (Exception e) {
            System.err.println("Note on seeding default Paid Bills user: " + e.getMessage());
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String email = credentials.get("email");
        String password = credentials.get("password");

        if (email == null || password == null) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("success", false, "message", "Email and password are required"));
        }

        String cleanEmail = email.trim();
        String cleanPassword = password.trim();

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(cleanEmail, cleanPassword)) {
            String token = jwtUtils.generateToken("ADMIN", "PAID_BILLS");
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "Login successful",
                    "token", token,
                    "user", Map.of("name", "Admin", "email", "ADMIN", "role", "PAID_BILLS")
            ));
        }

        // Default shortcut check (case-insensitive)
        if (cleanEmail.equalsIgnoreCase("Paidbill@gmail.com") && cleanPassword.equalsIgnoreCase("Paid")) {
            String token = jwtUtils.generateToken("Paidbill@gmail.com", "PAID_BILLS");
            return ResponseEntity.ok(Map.of(
                    "success", true,
                    "message", "Login successful",
                    "token", token,
                    "user", Map.of("name", "Paidbill", "email", "Paidbill@gmail.com", "role", "PAID_BILLS")
            ));
        }

        Optional<PaidBillAccess> userOpt = accessRepository.findByEmailIgnoreCase(cleanEmail);
        if (userOpt.isPresent()) {
            PaidBillAccess user = userOpt.get();
            boolean matches = false;
            if (passwordEncoder != null && user.getPassword().startsWith("$2a$")) {
                matches = passwordEncoder.matches(cleanPassword, user.getPassword())
                        || passwordEncoder.matches(cleanPassword.toLowerCase(), user.getPassword())
                        || passwordEncoder.matches(cleanPassword.toUpperCase(), user.getPassword());
            } else {
                matches = cleanPassword.equalsIgnoreCase(user.getPassword());
            }

            if (matches) {
                if (!user.isActive()) {
                    return ResponseEntity.status(HttpStatus.FORBIDDEN)
                            .body(Map.of("success", false, "message", "Your account is inactive. Please contact admin."));
                }
                String token = jwtUtils.generateToken(user.getEmail(), "PAID_BILLS");
                return ResponseEntity.ok(Map.of(
                        "success", true,
                        "message", "Login successful",
                        "token", token,
                        "user", Map.of("name", user.getName(), "email", user.getEmail(), "role", user.getRole())
                ));
            }
        }

        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("success", false, "message", "Invalid email or password"));
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody PaidBillAccess access) {
        try {
            if (access.getEmail() == null || access.getEmail().trim().isEmpty() ||
                access.getPassword() == null || access.getPassword().trim().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Email and password are required"));
            }

            if (accessRepository.existsByEmailIgnoreCase(access.getEmail().trim())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Email is already registered"));
            }

            PaidBillAccess newUser = new PaidBillAccess();
            newUser.setName(access.getName() != null ? access.getName().trim() : "Paid Staff");
            newUser.setEmail(access.getEmail().trim());
            newUser.setPassword(passwordEncoder != null ? passwordEncoder.encode(access.getPassword().trim()) : access.getPassword().trim());
            newUser.setPhoneNumber(access.getPhoneNumber());
            newUser.setRole("PAID_BILLS");
            newUser.setActive(true);

            accessRepository.save(newUser);
            return ResponseEntity.status(HttpStatus.CREATED)
                    .body(Map.of("success", true, "message", "Registration successful. You can now login."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("success", false, "message", "Registration failed: " + e.getMessage()));
        }
    }
}
