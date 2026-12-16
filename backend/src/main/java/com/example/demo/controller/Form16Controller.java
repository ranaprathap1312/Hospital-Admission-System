package com.example.demo.controller;

import com.example.demo.entity.Form16Admin;
import com.example.demo.entity.Form16Entry;
import com.example.demo.repository.Form16AdminRepository;
import com.example.demo.repository.Form16EntryRepository;
import com.example.demo.repository.Form16Metadata;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import jakarta.annotation.PostConstruct;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/form16")
public class Form16Controller {

    @Autowired
    private Form16AdminRepository adminRepository;

    @Autowired
    private Form16EntryRepository entryRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtUtils jwtUtils;

    // --- SEED DEFAULT FORM-16 ADMIN ---
    @PostConstruct
    public void seedAdmin() {
        if (adminRepository.findByUsername("form16admin").isEmpty()) {
            Form16Admin admin = new Form16Admin();
            admin.setUsername("form16admin");
            admin.setPassword(passwordEncoder.encode("admin123"));
            admin.setName("Form-16 Admin");
            admin.setRole("FORM16_ADMIN");
            adminRepository.save(admin);
        }
        if (adminRepository.findByUsername("admin").isEmpty()) {
            Form16Admin admin2 = new Form16Admin();
            admin2.setUsername("admin");
            admin2.setPassword(passwordEncoder.encode("admin123"));
            admin2.setName("Form-16 Admin");
            admin2.setRole("FORM16_ADMIN");
            adminRepository.save(admin2);
        }
    }

    // --- ADMIN AUTHENTICATION ---
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String username = credentials.get("username");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(username, password)) {
            String token = jwtUtils.generateToken("ADMIN", "ADMIN");
            Map<String, Object> response = new HashMap<>();
            response.put("success", true);
            response.put("token", token);
            response.put("username", "ADMIN");
            response.put("role", "ADMIN");
            response.put("name", "Admin");
            return ResponseEntity.ok(response);
        }

        try {
            Optional<Form16Admin> adminOpt = adminRepository.findByUsername(username);
            if (adminOpt.isPresent()) {
                Form16Admin admin = adminOpt.get();
                if (passwordEncoder.matches(password, admin.getPassword())) {
                    String token = jwtUtils.generateToken(admin.getUsername(), admin.getRole());
                    Map<String, Object> response = new HashMap<>();
                    response.put("success", true);
                    response.put("token", token);
                    response.put("username", admin.getUsername());
                    response.put("role", admin.getRole());
                    response.put("name", admin.getName());
                    return ResponseEntity.ok(response);
                }
            }
            Map<String, Object> errorRes = new HashMap<>();
            errorRes.put("success", false);
            errorRes.put("message", "தவறான பயனர் பெயர் அல்லது கடவுச்சொல் / Invalid username or password.");
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(errorRes);
        } catch (Exception e) {
            Map<String, Object> errorRes = new HashMap<>();
            errorRes.put("success", false);
            errorRes.put("message", "Error: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(errorRes);
        }
    }

    // --- PUBLIC RETRIEVAL FOR EMPLOYEES ---
    @GetMapping("/search")
    public ResponseEntity<?> searchEmployee(@RequestParam("pan") String pan) {
        if (pan == null || pan.trim().isEmpty()) {
            return ResponseEntity.badRequest().body("PAN number is required");
        }
        try {
            List<Form16Metadata> results = entryRepository.findMetadataByPanNumberIgnoreCase(pan.trim());
            return ResponseEntity.ok(results);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error: " + e.getMessage());
        }
    }

    // --- SECURE DOWNLOAD ENDPOINT ---
    @GetMapping("/download/{id}")
    public ResponseEntity<?> downloadForm16(
            @PathVariable("id") Long id,
            @RequestParam(value = "pan", required = false) String pan,
            @RequestHeader(value = "Authorization", required = false) String authHeader) {

        try {
            Optional<Form16Entry> entryOpt = entryRepository.findById(id);
            if (entryOpt.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Form-16 file not found.");
            }
            Form16Entry entry = entryOpt.get();

            boolean authorized = false;

            // 1. Check if the requester is an authorized Form-16 Admin
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                String token = authHeader.substring(7);
                if (jwtUtils.validateToken(token)) {
                    String role = jwtUtils.getRoleFromToken(token);
                    if ("FORM16_ADMIN".equals(role)) {
                        authorized = true;
                    }
                }
            }

            // 2. Check if the requester's PAN matches the document's PAN
            if (!authorized && pan != null) {
                if (entry.getPanNumber().equalsIgnoreCase(pan.trim())) {
                    authorized = true;
                }
            }

            if (!authorized) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body("மன்னிக்கவும், இந்த ஆவணத்தைப் பார்க்க உங்களுக்கு அனுமதி இல்லை / Access Denied. You are not authorized to view this Form-16.");
            }

            // Return file stream
            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_PDF)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + entry.getFileName() + "\"")
                    .body(entry.getPdfData());

        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error: " + e.getMessage());
        }
    }

    // --- ADMIN CRUD OPERATIONS ---

    // 1. List or search entries
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('FORM16_ADMIN')")
    public ResponseEntity<?> listEntries(@RequestParam(value = "query", required = false) String query) {
        try {
            List<Form16Metadata> list;
            if (query != null && !query.trim().isEmpty()) {
                list = entryRepository.searchMetadata(query.trim());
            } else {
                list = entryRepository.findAllMetadata();
            }
            return ResponseEntity.ok(list);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error: " + e.getMessage());
        }
    }

    // 2. Upload new entry
    @PostMapping("/admin/upload")
    @PreAuthorize("hasRole('FORM16_ADMIN')")
    public ResponseEntity<?> uploadEntry(
            @RequestParam("file") MultipartFile file,
            @RequestParam("panNumber") String panNumber,
            @RequestParam("employeeName") String employeeName,
            @RequestParam("employeeCode") String employeeCode,
            @RequestParam("financialYear") String financialYear) {

        if (file.isEmpty()) {
            return ResponseEntity.badRequest().body("File is empty.");
        }

        try {
            Form16Entry entry = new Form16Entry();
            entry.setPanNumber(panNumber.trim().toUpperCase());
            entry.setEmployeeName(employeeName.trim());
            entry.setEmployeeCode(employeeCode.trim());
            entry.setFinancialYear(financialYear.trim());
            entry.setFileName(file.getOriginalFilename());
            entry.setFileType(file.getContentType());
            entry.setUploadDate(LocalDateTime.now());
            entry.setPdfData(file.getBytes());

            entryRepository.save(entry);

            Map<String, Object> successRes = new HashMap<>();
            successRes.put("success", true);
            successRes.put("message", "File uploaded successfully: " + file.getOriginalFilename());
            return ResponseEntity.ok(successRes);

        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error uploading file: " + e.getMessage());
        }
    }

    // 3. Update existing entry (metadata and/or replace PDF file)
    @PutMapping("/admin/update/{id}")
    @PreAuthorize("hasRole('FORM16_ADMIN')")
    public ResponseEntity<?> updateEntry(
            @PathVariable("id") Long id,
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam("panNumber") String panNumber,
            @RequestParam("employeeName") String employeeName,
            @RequestParam("employeeCode") String employeeCode,
            @RequestParam("financialYear") String financialYear) {

        try {
            Optional<Form16Entry> entryOpt = entryRepository.findById(id);
            if (entryOpt.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Entry not found.");
            }

            Form16Entry entry = entryOpt.get();
            entry.setPanNumber(panNumber.trim().toUpperCase());
            entry.setEmployeeName(employeeName.trim());
            entry.setEmployeeCode(employeeCode.trim());
            entry.setFinancialYear(financialYear.trim());

            if (file != null && !file.isEmpty()) {
                entry.setFileName(file.getOriginalFilename());
                entry.setFileType(file.getContentType());
                entry.setPdfData(file.getBytes());
            }

            entryRepository.save(entry);

            Map<String, Object> successRes = new HashMap<>();
            successRes.put("success", true);
            successRes.put("message", "Record updated successfully.");
            return ResponseEntity.ok(successRes);

        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error updating record: " + e.getMessage());
        }
    }

    // 4. Delete entry
    @DeleteMapping("/admin/delete/{id}")
    @PreAuthorize("hasRole('FORM16_ADMIN')")
    public ResponseEntity<?> deleteEntry(@PathVariable("id") Long id) {
        try {
            if (!entryRepository.existsById(id)) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body("Record not found.");
            }
            entryRepository.deleteById(id);

            Map<String, Object> successRes = new HashMap<>();
            successRes.put("success", true);
            successRes.put("message", "Record deleted successfully.");
            return ResponseEntity.ok(successRes);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error deleting record: " + e.getMessage());
        }
    }
}
