package com.example.demo.controller;

import com.example.demo.entity.Company;
import com.example.demo.entity.CompanyApprovalRequest;
import com.example.demo.entity.ETenderCompanyMapping;
import com.example.demo.repository.CompanyRepository;
import com.example.demo.repository.CompanyApprovalRequestRepository;
import com.example.demo.repository.ETenderCompanyMappingRepository;
import com.example.demo.service.EmailService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/companies")
public class CompanyController {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final long EMAIL_OTP_EXPIRY_MINUTES = 5L;
    private static final int MAX_OTP_ATTEMPTS = 5;

    @Autowired
    private CompanyRepository companyRepository;

    @Autowired
    private CompanyApprovalRequestRepository approvalRequestRepository;

    @Autowired
    private ETenderCompanyMappingRepository etenderMappingRepository;

    @Autowired(required = false)
    private EmailService emailService;

    private String normalizeCompanyIdKey(Object companyId) {
        if (companyId == null) return "new";
        String raw = String.valueOf(companyId).trim().toLowerCase();
        raw = raw.replaceFirst("^comp-0*", "").replaceFirst("^comp-", "").replaceFirst("^0+", "");
        return raw.isEmpty() ? "new" : raw;
    }

    public String computeEmailOtpSha256(String otpCode, String salt, String email, long expiresAtEpochMs, Object companyId) {
        try {
            String normalizedEmail = email == null ? "" : email.trim().toLowerCase();
            String normalizedCompanyId = normalizeCompanyIdKey(companyId);
            String payload = String.valueOf(otpCode).trim() + ":" + salt + ":" + normalizedCompanyId + ":" + normalizedEmail + ":" + expiresAtEpochMs;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hashBytes) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("Unable to compute Salted SHA-256 OTP hash", e);
        }
    }

    private Optional<Company> findCompanyByFlexibleId(Object rawCompanyId) {
        if (rawCompanyId == null) return Optional.empty();
        String s = String.valueOf(rawCompanyId).trim();
        if (s.isEmpty()) return Optional.empty();
        try {
            Long numericId = Long.parseLong(s.replaceFirst("(?i)^comp-0*", "").replaceFirst("(?i)^comp-", ""));
            Optional<Company> byId = companyRepository.findById(numericId);
            if (byId.isPresent()) return byId;
        } catch (NumberFormatException ignored) {}
        String normCode = s.toUpperCase();
        return companyRepository.findAll().stream()
                .filter(c -> c != null && (normCode.equalsIgnoreCase(formatCompanyCode(c)) || normCode.equalsIgnoreCase(c.getName())))
                .findFirst();
    }

    private String formatCompanyCode(Company c) {
        if (c == null) return "";
        if (c.getCompanyCode() != null && !c.getCompanyCode().isBlank()) {
            String trimmed = c.getCompanyCode().trim().toUpperCase();
            String stripped = trimmed.replaceFirst("^(COMP-|C)0*", "").replaceFirst("^0+", "");
            if (!stripped.isEmpty() && stripped.matches("\\d+")) {
                return "C" + stripped;
            }
            if (trimmed.startsWith("COMP-")) {
                return "C" + trimmed.substring(5);
            }
            return trimmed;
        }
        if (c.getId() != null) {
            return "C" + c.getId();
        }
        return "";
    }

    private boolean matchesMultiCriteria(Company c, String query) {
        if (c == null) return false;
        if (query == null || query.isBlank()) return true;
        String q = query.trim().toLowerCase();
        String code = formatCompanyCode(c).toLowerCase();
        String idStr = c.getId() != null ? String.valueOf(c.getId()).toLowerCase() : "";
        String name = c.getName() != null ? c.getName().toLowerCase() : "";
        String gst = c.getGstNumber() != null ? c.getGstNumber().toLowerCase() : "";
        String phone = c.getPhoneNumber() != null ? c.getPhoneNumber().toLowerCase() : "";
        String email = c.getEmailId() != null ? c.getEmailId().toLowerCase() : "";
        String address = c.getAddress() != null ? c.getAddress().toLowerCase() : "";

        return name.contains(q)
            || code.contains(q)
            || idStr.equals(q)
            || gst.contains(q)
            || phone.contains(q)
            || email.contains(q)
            || address.contains(q);
    }

    @GetMapping
    public List<Company> getAllCompanies(@RequestParam(required = false) String search) {
        List<Company> all = companyRepository.findAll();
        if (search != null && !search.isBlank()) {
            return all.stream()
                .filter(c -> matchesMultiCriteria(c, search))
                .collect(Collectors.toList());
        }
        return all;
    }

    @GetMapping("/search")
    public List<Company> searchCompanies(@RequestParam(required = false, name = "q") String q) {
        List<Company> all = companyRepository.findAll();
        if (q == null || q.isBlank()) {
            return all;
        }
        return all.stream()
            .filter(c -> matchesMultiCriteria(c, q))
            .collect(Collectors.toList());
    }

    private static final Set<String> GENERIC_WORDS = new HashSet<>(Arrays.asList(
        "private", "limited", "pvt", "ltd", "co", "company", "corp", "corporation",
        "agency", "agencies", "enterprise", "enterprises", "and", "or", "the", "of", "in"
    ));

    public static class DuplicateCheckResult {
        public int score = 0;
        public String level = "NONE"; // STRONG (95-100), HIGH (85-94), POSSIBLE (70-84), NONE (<70)
        public String matchedCompanyName = null;
        public String reason = "No Duplicate Indication";

        public DuplicateCheckResult() {}
        public DuplicateCheckResult(int score, String level, String matchedCompanyName, String reason) {
            this.score = score;
            this.level = level;
            this.matchedCompanyName = matchedCompanyName;
            this.reason = reason;
        }
    }

    private static final List<String> LEGAL_SUFFIXES = List.of(
        "PRIVATE LIMITED", "PVT LTD", "PVT. LTD", "PVT.LTD", "PVT", "LIMITED", "LTD", "LTD.",
        "CO-OP SOCIETY LTD", "CO-OP SOCIETY", "CO OP SOCIETY", "CO-OPERATIVE SOCIETY LTD", "COOPERATIVE SOCIETY LTD",
        "COMPANY", "CORP", "CORPORATION", "ENTERPRISE", "ENTERPRISES", "AGENCY", "AGENCIES", "LLP", "CO"
    );

    private static final List<String> LOCATION_WORDS = List.of(
        "CHENNAI", "VRIDHACHALAM", "VIRUDHACHALAM", "NEYVELI", "CUDDALORE", "SALEM",
        "PONDICHERRY", "PUDUCHERRY", "TRICHY", "TIRUCHIRAPPALLI", "COIMBATORE", "ELAMANGALAM"
    );

    private static String normalizeNameCore(String name) {
        if (name == null) return "";
        String str = name.toUpperCase().trim();
        str = str.replace("&", " AND ");
        for (String loc : LOCATION_WORDS) {
            str = str.replaceAll("(?i)\\b" + loc + "\\b", " ");
        }
        for (String suf : LEGAL_SUFFIXES) {
            str = str.replaceAll("(?i)\\b" + java.util.regex.Pattern.quote(suf) + "\\b", " ");
        }
        return str.replaceAll("[.,\\-\\/()\\[\\]{}'\"`:#]", " ").replaceAll("\\s+", "");
    }

    private static List<String> getNameTokens(String name) {
        if (name == null) return Collections.emptyList();
        String str = name.toUpperCase().trim().replace("&", " AND ");
        for (String loc : LOCATION_WORDS) {
            str = str.replaceAll("(?i)\\b" + loc + "\\b", " ");
        }
        for (String suf : LEGAL_SUFFIXES) {
            str = str.replaceAll("(?i)\\b" + java.util.regex.Pattern.quote(suf) + "\\b", " ");
        }
        String[] parts = str.replaceAll("[.,\\-\\/()\\[\\]{}'\"`:#]", " ").trim().split("\\s+");
        List<String> tokens = new ArrayList<>();
        for (String p : parts) {
            if (p.length() >= 2 && !GENERIC_WORDS.contains(p.toLowerCase())) {
                tokens.add(p);
            }
        }
        return tokens;
    }

    private static int computeLevenshtein(String a, String b) {
        int m = a.length(), n = b.length();
        int[][] dp = new int[m + 1][n + 1];
        for (int i = 0; i <= m; i++) dp[i][0] = i;
        for (int j = 0; j <= n; j++) dp[0][j] = j;
        for (int i = 1; i <= m; i++) {
            for (int j = 1; j <= n; j++) {
                if (a.charAt(i - 1) == b.charAt(j - 1)) dp[i][j] = dp[i - 1][j - 1];
                else dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], Math.min(dp[i - 1][j], dp[i][j - 1]));
            }
        }
        return dp[m][n];
    }

    public DuplicateCheckResult checkCompanyDuplicate(String newName, List<Company> existingCompanies, Long excludeId) {
        if (newName == null || newName.isBlank()) return new DuplicateCheckResult();
        String trimmedNew = newName.trim();
        String coreNew = normalizeNameCore(trimmedNew);
        List<String> tokensNew = getNameTokens(trimmedNew);

        DuplicateCheckResult best = new DuplicateCheckResult();

        for (Company c : existingCompanies) {
            if (c == null || (excludeId != null && c.getId() != null && c.getId().equals(excludeId)) || c.getName() == null) continue;
            String existingName = c.getName().trim();

            if (trimmedNew.equalsIgnoreCase(existingName)) {
                return new DuplicateCheckResult(100, "STRONG", existingName, "Exact Match (100%)");
            }

            String coreExisting = normalizeNameCore(existingName);
            if (!coreNew.isEmpty() && coreNew.equalsIgnoreCase(coreExisting)) {
                return new DuplicateCheckResult(98, "STRONG", existingName, "Exact Core Match after normalization (98%)");
            }

            List<String> tokensExisting = getNameTokens(existingName);
            String acrNew = tokensNew.stream().map(w -> String.valueOf(w.charAt(0))).collect(Collectors.joining());
            String acrExisting = tokensExisting.stream().map(w -> String.valueOf(w.charAt(0))).collect(Collectors.joining());

            if ((tokensNew.size() == 1 && tokensNew.get(0).equalsIgnoreCase(acrExisting) && tokensExisting.size() >= 2) ||
                (tokensExisting.size() == 1 && tokensExisting.get(0).equalsIgnoreCase(acrNew) && tokensNew.size() >= 2)) {
                int score = 90;
                if (score > best.score) {
                    best = new DuplicateCheckResult(score, "HIGH", existingName, "Abbreviation / Acronym Match (90%)");
                }
                continue;
            }

            Set<String> setA = new HashSet<>(tokensNew);
            Set<String> setB = new HashSet<>(tokensExisting);
            Set<String> union = new HashSet<>(setA);
            union.addAll(setB);
            int intersectCount = 0;
            for (String s : setA) if (setB.contains(s)) intersectCount++;
            double jaccard = union.isEmpty() ? 0 : ((double) intersectCount / union.size());

            int maxLen = Math.max(coreNew.length(), coreExisting.length());
            int levDist = computeLevenshtein(coreNew, coreExisting);
            double levScore = maxLen > 0 ? ((double) (maxLen - levDist) / maxLen) : 0;

            int combined = (int) Math.round((jaccard * 0.45 + levScore * 0.55) * 100);
            if (combined > best.score) {
                String level = "NONE";
                if (combined >= 95) level = "STRONG";
                else if (combined >= 85) level = "HIGH";
                else if (combined >= 70) level = "POSSIBLE";

                best = new DuplicateCheckResult(combined, level, existingName, level + " Duplicate Candidate (" + combined + "% match)");
            }
        }

        return best;
    }

    @PostMapping("/check-duplicate")
    public ResponseEntity<?> checkDuplicateEndpoint(@RequestBody Map<String, String> body) {
        String name = body.get("name");
        List<Company> all = companyRepository.findAll();
        DuplicateCheckResult res = checkCompanyDuplicate(name, all, null);
        return ResponseEntity.ok(Map.of(
            "score", res.score,
            "level", res.level,
            "matchedCompany", res.matchedCompanyName != null ? res.matchedCompanyName : "",
            "reason", res.reason,
            "isDuplicateCandidate", res.score >= 70
        ));
    }

    private String normalizeStrictKey(String val) {
        if (val == null) return "";
        return val.trim().toUpperCase().replaceAll("[^A-Z0-9]", "");
    }

    private String validateCompanyMandatoryAndUnique(Company company, List<Company> allCompanies, Long excludeId) {
        if (company.getName() == null || company.getName().trim().isEmpty()) {
            return "Company Name is mandatory (கட்டாயம்).";
        }
        if (company.getAddress() == null || company.getAddress().trim().isEmpty()) {
            return "Full Company Address is mandatory (முழு முகவரி கட்டாயம்).";
        }
        if (company.getGstNumber() == null || company.getGstNumber().trim().isEmpty()) {
            return "GST Number is mandatory (GST எண் கட்டாயம்).";
        }
        if (company.getBankAccountNumber() == null || company.getBankAccountNumber().trim().isEmpty()) {
            return "Bank Account Number is mandatory (வங்கி கணக்கு எண் கட்டாயம்).";
        }
        if (company.getIfscCode() == null || company.getIfscCode().trim().isEmpty()) {
            return "IFSC Code is mandatory (IFSC குறியீடு கட்டாயம்).";
        }
        if (!company.getIfscCode().trim().toUpperCase().matches("^[A-Z]{4}0[A-Z0-9]{6}$")) {
            return "Invalid IFSC Code format: \"" + company.getIfscCode().trim().toUpperCase() + "\". Expected 11-character IFSC (e.g. SBIN0001234).";
        }
        if (company.getBankName() == null || company.getBankName().trim().isEmpty()) {
            return "Bank Name is mandatory (வங்கி பெயர் கட்டாயம்).";
        }

        String normCode = normalizeStrictKey(company.getCompanyCode());
        String normGst = normalizeStrictKey(company.getGstNumber());
        String normBank = normalizeStrictKey(company.getBankAccountNumber());

        for (Company existing : allCompanies) {
            if (existing == null) continue;
            if (excludeId != null && existing.getId() != null && existing.getId().equals(excludeId)) continue;

            if (!normCode.isEmpty()) {
                String exCode = normalizeStrictKey(formatCompanyCode(existing));
                if (normCode.equals(exCode)) {
                    return "Duplicate Company Code detected: \"" + company.getCompanyCode().trim().toUpperCase()
                        + "\" is already assigned to \"" + existing.getName() + "\". Each company must have a unique Company Code.";
                }
            }

            String exGst = normalizeStrictKey(existing.getGstNumber());
            if (!normGst.isEmpty() && normGst.equals(exGst)) {
                return "Duplicate GST Number detected: \"" + company.getGstNumber().trim().toUpperCase()
                    + "\" already exists for \"" + existing.getName() + "\" (" + formatCompanyCode(existing) + "). Duplicate GST Numbers are not allowed.";
            }

            String exBank = normalizeStrictKey(existing.getBankAccountNumber());
            if (!normBank.isEmpty() && normBank.equals(exBank)) {
                return "Duplicate Bank Account Number detected: \"" + company.getBankAccountNumber().trim()
                    + "\" already exists for \"" + existing.getName() + "\" (" + formatCompanyCode(existing) + "). Duplicate Bank Details are not allowed.";
            }
        }
        return null;
    }

    @PostMapping
    public ResponseEntity<?> saveCompany(@RequestBody Company company) {
        if (company.getName() == null || company.getName().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Company name is required"));
        }

        String trimmedName = company.getName().trim().toUpperCase();
        List<Company> allCompanies = companyRepository.findAll();

        String validationError = validateCompanyMandatoryAndUnique(company, allCompanies, company.getId());
        if (validationError != null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", validationError));
        }

        // If editing an existing company (id is present)
        if (company.getId() != null) {
            Optional<Company> opt = companyRepository.findById(company.getId());
            if (opt.isPresent()) {
                Company existing = opt.get();
                String prevEmail = existing.getEmailId() != null ? existing.getEmailId().trim().toLowerCase() : "";
                String nextEmail = company.getEmailId() != null ? company.getEmailId().trim().toLowerCase() : prevEmail;
                boolean emailChanged = !prevEmail.equalsIgnoreCase(nextEmail);

                existing.setName(trimmedName);
                if (company.getCompanyCode() != null && !company.getCompanyCode().isBlank()) {
                    existing.setCompanyCode(company.getCompanyCode().trim().toUpperCase());
                }
                if (company.getAddress() != null) existing.setAddress(company.getAddress().trim().toUpperCase());
                if (company.getGstNumber() != null) existing.setGstNumber(company.getGstNumber().trim().toUpperCase());
                if (company.getPhoneNumber() != null) existing.setPhoneNumber(company.getPhoneNumber().trim());
                if (company.getEmailId() != null) {
                    existing.setEmailId(nextEmail);
                    existing.setCompanyEmail(nextEmail);
                }
                // Condition 2: If Email ID was modified, automatically reset previous verification status!
                if (emailChanged) {
                    existing.setEmailVerified(false);
                    existing.setVerificationStatus("PENDING");
                    existing.setVerifiedAt(null);
                    existing.setOtpHash(null);
                    existing.setOtpSalt(null);
                    existing.setOtpExpiry(null);
                    existing.setOtpAttemptCount(0);
                } else if (company.getEmailVerified() != null && Boolean.TRUE.equals(company.getEmailVerified())) {
                    existing.setEmailVerified(true);
                    existing.setVerificationStatus("VERIFIED");
                    if (existing.getVerifiedAt() == null) {
                        existing.setVerifiedAt(LocalDateTime.now());
                    }
                }
                if (company.getBankAccountNumber() != null) existing.setBankAccountNumber(company.getBankAccountNumber().trim());
                if (company.getIfscCode() != null) existing.setIfscCode(company.getIfscCode().trim().toUpperCase());
                if (company.getBankName() != null) existing.setBankName(company.getBankName().trim().toUpperCase());
                if (existing.getCompanyCode() == null || existing.getCompanyCode().isBlank()) {
                    existing.setCompanyCode(String.format("C%d", existing.getId()));
                }
                existing.setUpdatedAt(LocalDateTime.now());
                Company saved = companyRepository.save(existing);
                return ResponseEntity.ok(Map.of("success", true, "message", "Company updated successfully!", "company", saved));
            }
        }

        // Check for duplicate candidate across all existing companies
        DuplicateCheckResult dup = checkCompanyDuplicate(trimmedName, allCompanies, company.getId());

        // Rule: 70%+ -> Forward to JAO for Verification with clear indication
        if (dup.score >= 70) {
            CompanyApprovalRequest req = new CompanyApprovalRequest();
            req.setName(trimmedName);
            req.setAddress(company.getAddress() != null ? company.getAddress().trim().toUpperCase() : "");
            req.setGstNumber(company.getGstNumber() != null ? company.getGstNumber().trim().toUpperCase() : "");
            req.setPhoneNumber(company.getPhoneNumber() != null ? company.getPhoneNumber().trim() : "");
            req.setEmailId(company.getEmailId() != null ? company.getEmailId().trim().toLowerCase() : "");
            req.setBankAccountNumber(company.getBankAccountNumber() != null ? company.getBankAccountNumber().trim() : "");
            req.setIfscCode(company.getIfscCode() != null ? company.getIfscCode().trim().toUpperCase() : "");
            req.setRequestedBy("Billing Entry / Master");
            req.setRequestDate(LocalDate.now());
            req.setStatus("PENDING");
            req.setDuplicateCandidate(dup.matchedCompanyName);
            req.setMatchPercentage(dup.score);
            req.setDuplicateLevel(dup.level);
            req.setReviewRemarks(String.format("Duplicate Candidate (%d%% match with '%s') - JAO Verification Required", dup.score, dup.matchedCompanyName));
            req.setCreatedAt(LocalDateTime.now());

            CompanyApprovalRequest savedReq = approvalRequestRepository.save(req);

            return ResponseEntity.ok(Map.of(
                "success", true,
                "routedToJao", true,
                "score", dup.score,
                "level", dup.level,
                "matchedCompany", dup.matchedCompanyName,
                "message", String.format("🔴 Duplicate Candidate Detected (%d%% match with '%s')! Forwarded to JAO for verification.", dup.score, dup.matchedCompanyName),
                "approvalRequest", savedReq
            ));
        }

        // Rule: < 70% -> Directly add to Company Master!
        // Condition 1: New Email Registration starts as PENDING (email_verified = false) unless explicitly OTP-verified for this exact email
        company.setName(trimmedName);
        if (company.getAddress() != null) company.setAddress(company.getAddress().trim().toUpperCase());
        if (company.getGstNumber() != null) company.setGstNumber(company.getGstNumber().trim().toUpperCase());
        if (company.getPhoneNumber() != null) company.setPhoneNumber(company.getPhoneNumber().trim());
        String cleanNewEmail = company.getEmailId() != null ? company.getEmailId().trim().toLowerCase() : "";
        company.setEmailId(cleanNewEmail);
        company.setCompanyEmail(cleanNewEmail);
        if (!Boolean.TRUE.equals(company.getEmailVerified())) {
            company.setEmailVerified(false);
            company.setVerificationStatus("PENDING");
            company.setVerifiedAt(null);
        } else {
            company.setEmailVerified(true);
            company.setVerificationStatus("VERIFIED");
            if (company.getVerifiedAt() == null) {
                company.setVerifiedAt(LocalDateTime.now());
            }
        }
        company.setOtpAttemptCount(0);
        if (company.getBankAccountNumber() != null) company.setBankAccountNumber(company.getBankAccountNumber().trim());
        if (company.getIfscCode() != null) company.setIfscCode(company.getIfscCode().trim().toUpperCase());
        if (company.getBankName() != null) company.setBankName(company.getBankName().trim().toUpperCase());
        company.setCreatedAt(LocalDateTime.now());
        company.setUpdatedAt(LocalDateTime.now());

        Company savedCompany = companyRepository.save(company);
        if (savedCompany.getCompanyCode() == null || savedCompany.getCompanyCode().isBlank()) {
            savedCompany.setCompanyCode(String.format("C%d", savedCompany.getId()));
            savedCompany = companyRepository.save(savedCompany);
        }

        return ResponseEntity.ok(Map.of(
            "success", true,
            "routedToJao", false,
            "message", "Company added directly to Master!",
            "company", savedCompany
        ));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateCompanyById(@PathVariable Long id, @RequestBody Company company) {
        List<Company> allCompanies = companyRepository.findAll();
        Optional<Company> opt = companyRepository.findById(id);

        // Fallback 1: match by companyCode (e.g. C907) if numeric id differs from local/merged list
        if (opt.isEmpty() && company.getCompanyCode() != null && !company.getCompanyCode().isBlank()) {
            String targetCode = company.getCompanyCode().trim().toUpperCase();
            opt = allCompanies.stream()
                .filter(c -> c.getCompanyCode() != null && c.getCompanyCode().trim().equalsIgnoreCase(targetCode))
                .findFirst();
        }
        // Fallback 2: match by exact company name (case-insensitive)
        if (opt.isEmpty() && company.getName() != null && !company.getName().isBlank()) {
            String targetName = company.getName().trim().toUpperCase();
            opt = allCompanies.stream()
                .filter(c -> c.getName() != null && c.getName().trim().equalsIgnoreCase(targetName))
                .findFirst();
        }

        // Fallback 3: if company came from merged/local list and does not yet exist in PostgreSQL, create it directly
        Company existing = opt.orElseGet(Company::new);
        Long effectiveId = existing.getId();

        Company toValidate = new Company();
        toValidate.setId(effectiveId);
        toValidate.setCompanyCode(company.getCompanyCode() != null && !company.getCompanyCode().isBlank() ? company.getCompanyCode().trim().toUpperCase() : existing.getCompanyCode());
        toValidate.setName(company.getName() != null && !company.getName().trim().isEmpty() ? company.getName().trim().toUpperCase() : existing.getName());
        toValidate.setAddress(company.getAddress() != null ? company.getAddress().trim().toUpperCase() : existing.getAddress());
        toValidate.setGstNumber(company.getGstNumber() != null ? company.getGstNumber().trim().toUpperCase() : existing.getGstNumber());
        toValidate.setBankAccountNumber(company.getBankAccountNumber() != null ? company.getBankAccountNumber().trim() : existing.getBankAccountNumber());
        toValidate.setIfscCode(company.getIfscCode() != null ? company.getIfscCode().trim().toUpperCase() : existing.getIfscCode());
        toValidate.setBankName(company.getBankName() != null ? company.getBankName().trim().toUpperCase() : existing.getBankName());
        String validationError = validateCompanyMandatoryAndUnique(toValidate, allCompanies, effectiveId);
        if (validationError != null) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", validationError));
        }

        String prevEmail = existing.getEmailId() != null ? existing.getEmailId().trim().toLowerCase() : "";
        String nextEmail = company.getEmailId() != null ? company.getEmailId().trim().toLowerCase() : prevEmail;
        boolean emailChanged = !prevEmail.equalsIgnoreCase(nextEmail);

        if (company.getCompanyCode() != null && !company.getCompanyCode().isBlank()) {
            existing.setCompanyCode(company.getCompanyCode().trim().toUpperCase());
        }

        if (company.getName() != null && !company.getName().trim().isEmpty()) {
            existing.setName(company.getName().trim().toUpperCase());
        }
        if (company.getAddress() != null) existing.setAddress(company.getAddress().trim().toUpperCase());
        if (company.getGstNumber() != null) existing.setGstNumber(company.getGstNumber().trim().toUpperCase());
        if (company.getPhoneNumber() != null) existing.setPhoneNumber(company.getPhoneNumber().trim());
        if (company.getEmailId() != null) {
            existing.setEmailId(nextEmail);
            existing.setCompanyEmail(nextEmail);
        }
        // Condition 2: If Email ID changed, automatically reset previous verification status (email_verified = false, verification_status = PENDING)!
        if (emailChanged) {
            existing.setEmailVerified(false);
            existing.setVerificationStatus("PENDING");
            existing.setVerifiedAt(null);
            existing.setOtpHash(null);
            existing.setOtpSalt(null);
            existing.setOtpExpiry(null);
            existing.setOtpAttemptCount(0);
        } else if (company.getEmailVerified() != null && Boolean.TRUE.equals(company.getEmailVerified())) {
            existing.setEmailVerified(true);
            existing.setVerificationStatus("VERIFIED");
            if (existing.getVerifiedAt() == null) {
                existing.setVerifiedAt(LocalDateTime.now());
            }
        }
        if (company.getBankAccountNumber() != null) existing.setBankAccountNumber(company.getBankAccountNumber().trim());
        if (company.getIfscCode() != null) existing.setIfscCode(company.getIfscCode().trim().toUpperCase());
        if (company.getBankName() != null) existing.setBankName(company.getBankName().trim().toUpperCase());
        if (existing.getCompanyCode() == null || existing.getCompanyCode().isBlank()) {
            existing.setCompanyCode(String.format("C%d", existing.getId()));
        }
        existing.setUpdatedAt(LocalDateTime.now());
        Company saved = companyRepository.save(existing);
        return ResponseEntity.ok(Map.of("success", true, "message", "Company updated successfully!", "company", saved));
    }

    @DeleteMapping("/{id}")
    public void deleteCompany(@PathVariable Long id) {
        etenderMappingRepository.findByCompanyId(id).ifPresent(m -> etenderMappingRepository.delete(m));
        companyRepository.deleteById(id);
    }

    // ── Bulk Delete Companies ──────────────────────────────────────────────────
    @PostMapping("/bulk-delete")
    public ResponseEntity<?> bulkDeleteCompanies(@RequestBody List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No IDs provided"));
        }
        for (Long id : ids) {
            etenderMappingRepository.findByCompanyId(id).ifPresent(m -> etenderMappingRepository.delete(m));
        }
        companyRepository.deleteAllById(ids);
        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Successfully deleted " + ids.size() + " company(s)",
            "deletedCount", ids.size()
        ));
    }

    // ── Bulk Forward Companies to JAO Approval ────────────────────────────────
    @PostMapping("/bulk-forward-jao")
    public ResponseEntity<?> bulkForwardToJao(@RequestBody Map<String, Object> payload) {
        @SuppressWarnings("unchecked")
        List<Integer> rawIds = (List<Integer>) payload.get("ids");
        String requestedBy = payload.containsKey("requestedBy") ? (String) payload.get("requestedBy") : "Company Master";
        
        if (rawIds == null || rawIds.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No company IDs selected"));
        }

        List<Long> ids = rawIds.stream().map(Number::longValue).toList();
        List<Company> companies = companyRepository.findAllById(ids);
        List<CompanyApprovalRequest> requests = new ArrayList<>();

        for (Company c : companies) {
            CompanyApprovalRequest req = new CompanyApprovalRequest();
            req.setCompanyCode(formatCompanyCode(c));
            req.setName(c.getName() != null ? c.getName().trim().toUpperCase() : "");
            req.setAddress(c.getAddress() != null ? c.getAddress().trim().toUpperCase() : "");
            req.setGstNumber(c.getGstNumber() != null ? c.getGstNumber().trim().toUpperCase() : "");
            req.setPhoneNumber(c.getPhoneNumber() != null ? c.getPhoneNumber().trim() : "");
            req.setEmailId(c.getEmailId() != null ? c.getEmailId().trim().toLowerCase() : "");
            req.setBankAccountNumber(c.getBankAccountNumber() != null ? c.getBankAccountNumber().trim() : "");
            req.setIfscCode(c.getIfscCode() != null ? c.getIfscCode().trim().toUpperCase() : "");
            req.setRequestedBy(requestedBy);
            req.setRequestDate(LocalDate.now());
            req.setBillReference("Master Forward #" + c.getId());
            req.setStatus("PENDING");
            req.setCreatedAt(LocalDateTime.now());
            requests.add(req);
        }

        if (!requests.isEmpty()) {
            approvalRequestRepository.saveAll(requests);
        }

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Successfully forwarded " + requests.size() + " company(s) to JAO for approval",
            "forwardedCount", requests.size()
        ));
    }

    // ── Submit Company Approval Request directly from Billing Entry ─────────────
    @PostMapping("/request-approval")
    public ResponseEntity<?> requestCompanyApproval(@RequestBody CompanyApprovalRequest req) {
        if (req.getName() == null || req.getName().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Company name is required"));
        }

        req.setName(req.getName().trim().toUpperCase());
        if (req.getAddress() != null) req.setAddress(req.getAddress().trim().toUpperCase());
        if (req.getGstNumber() != null) req.setGstNumber(req.getGstNumber().trim().toUpperCase());
        if (req.getEmailId() != null) req.setEmailId(req.getEmailId().trim().toLowerCase());
        if (req.getIfscCode() != null) req.setIfscCode(req.getIfscCode().trim().toUpperCase());
        if (req.getRequestDate() == null) req.setRequestDate(LocalDate.now());
        req.setStatus("PENDING");
        req.setCreatedAt(LocalDateTime.now());

        CompanyApprovalRequest saved = approvalRequestRepository.save(req);
        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Company approval request submitted to JAO successfully",
            "request", saved
        ));
    }

    // ── Get Pending Approvals for JAO ──────────────────────────────────────────
    @GetMapping("/approvals/pending")
    public List<CompanyApprovalRequest> getPendingApprovals() {
        return approvalRequestRepository.findByStatusOrderByRequestDateDesc("PENDING");
    }

    // ── Get All Approvals History ─────────────────────────────────────────────
    @GetMapping("/approvals")
    public List<CompanyApprovalRequest> getAllApprovals() {
        return approvalRequestRepository.findAllByOrderByCreatedAtDesc();
    }

    // ── Update / Edit Company Approval Request (Typo Corrections) ─────────────
    @PutMapping("/approvals/{id}")
    public ResponseEntity<?> updateCompanyApprovalRequest(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Optional<CompanyApprovalRequest> opt = approvalRequestRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Approval request not found"));
        }

        CompanyApprovalRequest req = opt.get();
        if (body.containsKey("name") && body.get("name") != null && !body.get("name").trim().isEmpty()) {
            req.setName(body.get("name").trim().toUpperCase());
        }
        if (body.containsKey("address")) req.setAddress(body.get("address") != null ? body.get("address").trim().toUpperCase() : "");
        if (body.containsKey("gstNumber")) req.setGstNumber(body.get("gstNumber") != null ? body.get("gstNumber").trim().toUpperCase() : "");
        if (body.containsKey("phoneNumber")) req.setPhoneNumber(body.get("phoneNumber") != null ? body.get("phoneNumber").trim() : "");
        if (body.containsKey("emailId")) req.setEmailId(body.get("emailId") != null ? body.get("emailId").trim().toLowerCase() : "");
        if (body.containsKey("email")) req.setEmailId(body.get("email") != null ? body.get("email").trim().toLowerCase() : "");
        if (body.containsKey("bankAccountNumber")) req.setBankAccountNumber(body.get("bankAccountNumber") != null ? body.get("bankAccountNumber").trim() : "");
        if (body.containsKey("ifscCode")) req.setIfscCode(body.get("ifscCode") != null ? body.get("ifscCode").trim().toUpperCase() : "");

        CompanyApprovalRequest updated = approvalRequestRepository.save(req);
        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Approval request details updated successfully",
            "request", updated
        ));
    }

    // ── Delete Company Approval Request ────────────────────────────────────────
    @DeleteMapping("/approvals/{id}")
    public ResponseEntity<?> deleteCompanyApprovalRequest(@PathVariable Long id) {
        if (!approvalRequestRepository.existsById(id)) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Approval request not found"));
        }
        approvalRequestRepository.deleteById(id);
        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Approval request deleted successfully"
        ));
    }

    // ── JAO Approves Company Request ───────────────────────────────────────────
    @PostMapping("/approvals/{id}/approve")
    public ResponseEntity<?> approveCompanyRequest(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        Optional<CompanyApprovalRequest> opt = approvalRequestRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Approval request not found"));
        }

        CompanyApprovalRequest req = opt.get();
        if (body != null) {
            if (body.containsKey("name") && body.get("name") != null && !body.get("name").trim().isEmpty()) {
                req.setName(body.get("name").trim().toUpperCase());
            }
            if (body.containsKey("address") && body.get("address") != null) req.setAddress(body.get("address").trim().toUpperCase());
            if (body.containsKey("gstNumber") && body.get("gstNumber") != null) req.setGstNumber(body.get("gstNumber").trim().toUpperCase());
            if (body.containsKey("phoneNumber") && body.get("phoneNumber") != null) req.setPhoneNumber(body.get("phoneNumber").trim());
            if (body.containsKey("emailId") && body.get("emailId") != null) req.setEmailId(body.get("emailId").trim().toLowerCase());
            if (body.containsKey("email") && body.get("email") != null) req.setEmailId(body.get("email").trim().toLowerCase());
            if (body.containsKey("bankAccountNumber") && body.get("bankAccountNumber") != null) req.setBankAccountNumber(body.get("bankAccountNumber").trim());
            if (body.containsKey("ifscCode") && body.get("ifscCode") != null) req.setIfscCode(body.get("ifscCode").trim().toUpperCase());
            if (body.containsKey("remarks") && body.get("remarks") != null) req.setReviewRemarks(body.get("remarks"));
            req.setReviewedBy(body.containsKey("reviewedBy") && body.get("reviewedBy") != null ? body.get("reviewedBy") : "JAO");
        } else {
            req.setReviewedBy("JAO");
        }

        req.setStatus("APPROVED");
        req.setReviewedAt(LocalDateTime.now());
        approvalRequestRepository.save(req);

        // Add or update Company Master
        Company existing = companyRepository.findByName(req.getName());
        if (existing == null) {
            Company newComp = new Company(
                null,
                req.getName(),
                req.getAddress(),
                req.getGstNumber(),
                req.getPhoneNumber(),
                req.getEmailId(),
                req.getBankAccountNumber(),
                req.getIfscCode()
            );
            Company savedComp = companyRepository.save(newComp);
            savedComp.setCompanyCode(String.format("C%d", savedComp.getId()));
            companyRepository.save(savedComp);
        } else {
            if (req.getAddress() != null && !req.getAddress().isBlank()) existing.setAddress(req.getAddress());
            if (req.getGstNumber() != null && !req.getGstNumber().isBlank()) existing.setGstNumber(req.getGstNumber());
            if (req.getPhoneNumber() != null && !req.getPhoneNumber().isBlank()) existing.setPhoneNumber(req.getPhoneNumber());
            if (req.getEmailId() != null && !req.getEmailId().isBlank()) existing.setEmailId(req.getEmailId());
            if (req.getBankAccountNumber() != null && !req.getBankAccountNumber().isBlank()) existing.setBankAccountNumber(req.getBankAccountNumber());
            if (req.getIfscCode() != null && !req.getIfscCode().isBlank()) existing.setIfscCode(req.getIfscCode());
            if (existing.getCompanyCode() == null || existing.getCompanyCode().isBlank()) {
                existing.setCompanyCode(String.format("C%d", existing.getId()));
            }
            existing.setUpdatedAt(LocalDateTime.now());
            companyRepository.save(existing);
        }

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Company approved and added to Company Master successfully",
            "companyName", req.getName()
        ));
    }

    // ── JAO Rejects Company Request ───────────────────────────────────────────
    @PostMapping("/approvals/{id}/reject")
    public ResponseEntity<?> rejectCompanyRequest(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        Optional<CompanyApprovalRequest> opt = approvalRequestRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Approval request not found"));
        }

        CompanyApprovalRequest req = opt.get();
        req.setStatus("REJECTED");
        req.setReviewedAt(LocalDateTime.now());
        req.setReviewedBy(body != null && body.containsKey("reviewedBy") ? body.get("reviewedBy") : "JAO");
        if (body != null && body.containsKey("remarks")) {
            req.setReviewRemarks(body.get("remarks"));
        }
        approvalRequestRepository.save(req);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Company request rejected",
            "companyName", req.getName()
        ));
    }

    // ── Bulk Import Companies from Excel ──────────────────────────────────────
    @PostMapping("/bulk-import")
    public ResponseEntity<?> bulkImportCompanies(@RequestBody List<Map<String, String>> companyList) {
        if (companyList == null || companyList.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Empty company list"));
        }

        List<Company> allExisting = companyRepository.findAll();
        Set<String> existingNames = new HashSet<>();
        for (Company c : allExisting) {
            if (c.getName() != null) existingNames.add(c.getName().trim().toUpperCase());
        }

        int importedCount = 0;
        int skippedCount = 0;
        List<String> skippedNames = new ArrayList<>();
        List<Company> toSave = new ArrayList<>();

        for (Map<String, String> item : companyList) {
            String name = item.get("name") != null ? item.get("name").trim().toUpperCase() : "";
            if (name.isEmpty()) {
                skippedCount++;
                continue;
            }

            if (existingNames.contains(name)) {
                skippedCount++;
                skippedNames.add(name + " (Already Exists)");
                continue;
            }

            DuplicateCheckResult dup = checkCompanyDuplicate(name, allExisting, null);
            if (dup.score >= 95) {
                skippedCount++;
                skippedNames.add(name + " (Duplicate of: " + dup.matchedCompanyName + " [" + dup.score + "%])");
                continue;
            }

            String emailVal = item.get("emailId") != null ? item.get("emailId") : (item.get("email") != null ? item.get("email") : "");

            Company c = new Company(
                null,
                name,
                item.get("address") != null ? item.get("address").trim().toUpperCase() : "",
                item.get("gstNumber") != null ? item.get("gstNumber").trim().toUpperCase() : "",
                item.get("phoneNumber") != null ? item.get("phoneNumber").trim() : "",
                emailVal != null ? emailVal.trim().toLowerCase() : "",
                item.get("bankAccountNumber") != null ? item.get("bankAccountNumber").trim() : "",
                item.get("ifscCode") != null ? item.get("ifscCode").trim().toUpperCase() : ""
            );

            toSave.add(c);
            existingNames.add(name);
            allExisting.add(c);
            importedCount++;
        }

        if (!toSave.isEmpty()) {
            List<Company> savedList = companyRepository.saveAll(toSave);
            for (Company sc : savedList) {
                if (sc.getId() != null) {
                    sc.setCompanyCode(String.format("C%d", sc.getId()));
                }
            }
            companyRepository.saveAll(savedList);
        }

        return ResponseEntity.ok(Map.of(
            "success", true,
            "importedCount", importedCount,
            "skippedCount", skippedCount,
            "skippedNames", skippedNames,
            "message", String.format("Successfully imported %d company(s). %d skipped.", importedCount, skippedCount)
        ));
    }

    // ── Seed Canonical Deduplicated Companies into Master ───────────────────────
    @PostMapping("/seed-canonical")
    public ResponseEntity<?> seedCanonicalCompanies(@RequestBody(required = false) List<Map<String, String>> customList) {
        if (customList == null || customList.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No company list provided to seed"));
        }

        List<Company> allExisting = companyRepository.findAll();
        Set<String> existingNormalized = new HashSet<>();
        for (Company c : allExisting) {
            if (c.getName() != null) {
                existingNormalized.add(normalizeNameCore(c.getName()));
            }
        }

        int addedCount = 0;
        int skippedCount = 0;
        List<Company> toSave = new ArrayList<>();

        for (Map<String, String> item : customList) {
            String name = item.get("name") != null ? item.get("name").trim().toUpperCase() : "";
            if (name.isEmpty()) continue;

            String core = normalizeNameCore(name);
            if (existingNormalized.contains(core)) {
                skippedCount++;
                continue;
            }

            String emailVal = item.get("emailId") != null ? item.get("emailId") : (item.get("email") != null ? item.get("email") : "");

            Company c = new Company(
                null,
                name,
                item.get("address") != null ? item.get("address").trim().toUpperCase() : "",
                item.get("gstNumber") != null ? item.get("gstNumber").trim().toUpperCase() : "",
                item.get("phoneNumber") != null ? item.get("phoneNumber").trim() : "",
                emailVal != null ? emailVal.trim().toLowerCase() : "",
                item.get("bankAccountNumber") != null ? item.get("bankAccountNumber").trim() : "",
                item.get("ifscCode") != null ? item.get("ifscCode").trim().toUpperCase() : ""
            );
            toSave.add(c);
            existingNormalized.add(core);
            addedCount++;
        }

        if (!toSave.isEmpty()) {
            List<Company> savedList = companyRepository.saveAll(toSave);
            for (Company sc : savedList) {
                if (sc.getId() != null) {
                    sc.setCompanyCode(String.format("C%d", sc.getId()));
                }
            }
            companyRepository.saveAll(savedList);
        }

        return ResponseEntity.ok(Map.of(
            "success", true,
            "addedCount", addedCount,
            "skippedCount", skippedCount,
            "totalApprovedInMaster", companyRepository.count(),
            "message", String.format("Successfully seeded %d canonical companies into Master (%d skipped as existing). Total in Master: %d", addedCount, skippedCount, companyRepository.count())
        ));
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // E-TENDER COMPANY MAPPING & SELECTIVE ONBOARDING ENDPOINTS
    // ═══════════════════════════════════════════════════════════════════════════

    private Map<String, Object> buildEnrichedEtenderCompany(ETenderCompanyMapping mapping, Company comp) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("mappingId", mapping.getId());
        dto.put("id", comp != null ? comp.getId() : mapping.getCompanyId());
        dto.put("companyId", comp != null ? comp.getId() : mapping.getCompanyId());
        dto.put("company_id", comp != null ? comp.getId() : mapping.getCompanyId());
        dto.put("companyCode", comp != null ? formatCompanyCode(comp) : (mapping.getCompanyCode() != null ? mapping.getCompanyCode() : String.format("C%d", mapping.getCompanyId())));
        dto.put("code", comp != null ? formatCompanyCode(comp) : (mapping.getCompanyCode() != null ? mapping.getCompanyCode() : String.format("C%d", mapping.getCompanyId())));
        dto.put("name", comp != null && comp.getName() != null ? comp.getName() : "");
        dto.put("companyName", comp != null && comp.getName() != null ? comp.getName() : "");
        dto.put("address", comp != null && comp.getAddress() != null ? comp.getAddress() : "");
        dto.put("fullAddress", comp != null && comp.getAddress() != null ? comp.getAddress() : "");
        dto.put("gstNumber", comp != null && comp.getGstNumber() != null ? comp.getGstNumber() : "");
        dto.put("gstin", comp != null && comp.getGstNumber() != null ? comp.getGstNumber() : "");
        dto.put("phoneNumber", comp != null && comp.getPhoneNumber() != null ? comp.getPhoneNumber() : "");
        dto.put("phone", comp != null && comp.getPhoneNumber() != null ? comp.getPhoneNumber() : "");
        String cleanEmail = comp != null && comp.getEmailId() != null ? comp.getEmailId() : "";
        dto.put("emailId", cleanEmail);
        dto.put("email", cleanEmail);
        dto.put("company_email", cleanEmail);
        dto.put("email_verified", comp != null && Boolean.TRUE.equals(comp.getEmailVerified()));
        dto.put("emailVerified", comp != null && Boolean.TRUE.equals(comp.getEmailVerified()));
        dto.put("verification_status", comp != null ? comp.getVerificationStatus() : "PENDING");
        dto.put("verificationStatus", comp != null ? comp.getVerificationStatus() : "PENDING");
        dto.put("otp_expiry", comp != null ? comp.getOtpExpiry() : null);
        dto.put("otp_attempt_count", comp != null ? comp.getOtpAttemptCount() : 0);
        dto.put("verified_at", comp != null ? comp.getVerifiedAt() : null);
        dto.put("bankAccountNumber", comp != null && comp.getBankAccountNumber() != null ? comp.getBankAccountNumber() : "");
        dto.put("ifscCode", comp != null && comp.getIfscCode() != null ? comp.getIfscCode() : "");
        dto.put("isActive", mapping.getIsActive() != null ? mapping.getIsActive() : true);
        dto.put("status", Boolean.TRUE.equals(mapping.getIsActive()) ? "Active" : "Inactive");
        dto.put("addedBy", mapping.getAddedBy() != null ? mapping.getAddedBy() : "Admin");
        dto.put("createdAt", mapping.getCreatedAt());
        dto.put("updatedAt", mapping.getUpdatedAt());
        return dto;
    }

    /**
     * GET /api/companies/etender
     * Returns only companies explicitly onboarded to E-Tender (active by default, or all if includeInactive=true).
     */
    @GetMapping("/etender")
    public List<Map<String, Object>> getEtenderCompanies(@RequestParam(required = false, defaultValue = "false") boolean includeInactive) {
        List<ETenderCompanyMapping> mappings = includeInactive
            ? etenderMappingRepository.findAllByOrderByCreatedAtDesc()
            : etenderMappingRepository.findByIsActiveTrueOrderByCreatedAtDesc();

        if (mappings.isEmpty()) {
            return Collections.emptyList();
        }

        List<Long> companyIds = mappings.stream().map(ETenderCompanyMapping::getCompanyId).collect(Collectors.toList());
        Map<Long, Company> companyMap = companyRepository.findAllById(companyIds)
            .stream()
            .collect(Collectors.toMap(Company::getId, c -> c));

        List<Map<String, Object>> result = new ArrayList<>();
        for (ETenderCompanyMapping m : mappings) {
            Company comp = companyMap.get(m.getCompanyId());
            if (comp != null) {
                result.add(buildEnrichedEtenderCompany(m, comp));
            }
        }
        return result;
    }

    /**
     * GET /api/companies/master-with-etender-status
     * Returns all Billing Register Master companies with their E-Tender onboarding status and supports multi-criteria search.
     */
    @GetMapping("/master-with-etender-status")
    public List<Map<String, Object>> getMasterWithEtenderStatus(@RequestParam(required = false) String search) {
        List<Company> allCompanies = companyRepository.findAll();
        List<ETenderCompanyMapping> mappings = etenderMappingRepository.findAll();
        Map<Long, ETenderCompanyMapping> mapByCompId = mappings.stream()
            .collect(Collectors.toMap(ETenderCompanyMapping::getCompanyId, m -> m, (a, b) -> a));

        return allCompanies.stream()
            .filter(c -> matchesMultiCriteria(c, search))
            .sorted((a, b) -> Long.compare(b.getId() != null ? b.getId() : 0L, a.getId() != null ? a.getId() : 0L))
            .map(c -> {
                ETenderCompanyMapping m = mapByCompId.get(c.getId());
                boolean isAddedAndActive = m != null && Boolean.TRUE.equals(m.getIsActive());
                Map<String, Object> dto = new LinkedHashMap<>();
                dto.put("id", c.getId());
                dto.put("companyId", c.getId());
                dto.put("company_id", c.getId());
                dto.put("companyCode", formatCompanyCode(c));
                dto.put("name", c.getName() != null ? c.getName() : "");
                dto.put("address", c.getAddress() != null ? c.getAddress() : "");
                dto.put("gstNumber", c.getGstNumber() != null ? c.getGstNumber() : "");
                dto.put("phoneNumber", c.getPhoneNumber() != null ? c.getPhoneNumber() : "");
                dto.put("emailId", c.getEmailId() != null ? c.getEmailId() : "");
                dto.put("company_email", c.getEmailId() != null ? c.getEmailId() : "");
                dto.put("email_verified", Boolean.TRUE.equals(c.getEmailVerified()));
                dto.put("emailVerified", Boolean.TRUE.equals(c.getEmailVerified()));
                dto.put("verification_status", c.getVerificationStatus());
                dto.put("verificationStatus", c.getVerificationStatus());
                dto.put("otp_expiry", c.getOtpExpiry());
                dto.put("otp_attempt_count", c.getOtpAttemptCount());
                dto.put("verified_at", c.getVerifiedAt());
                dto.put("bankAccountNumber", c.getBankAccountNumber() != null ? c.getBankAccountNumber() : "");
                dto.put("ifscCode", c.getIfscCode() != null ? c.getIfscCode() : "");
                dto.put("addedToEtender", isAddedAndActive);
                dto.put("etenderMappingId", m != null ? m.getId() : null);
                dto.put("etenderActive", isAddedAndActive);
                dto.put("addedBy", m != null ? m.getAddedBy() : null);
                dto.put("addedAt", m != null ? m.getCreatedAt() : null);
                return dto;
            })
            .collect(Collectors.toList());
    }

    /**
     * POST /api/companies/etender/add
     * Selectively onboard a company from Billing Register Master into E-Tender with duplicate prevention.
     */
    // Helper above: isForbiddenMutationDashboard
    private boolean isForbiddenMutationDashboard(String headerDashboard, Object bodyDashboard) {
        String source = headerDashboard != null && !headerDashboard.isBlank()
                ? headerDashboard.trim().toUpperCase()
                : (bodyDashboard != null ? String.valueOf(bodyDashboard).trim().toUpperCase() : "");
        return source.contains("SEND_QUOTATION")
                || source.contains("QUOTATION_MODAL")
                || source.contains("TENDER_ASSISTANT")
                || source.contains("TENDER_ASST")
                || source.contains("SUPERINTENDENT")
                || source.contains("PHARMACIST");
    }

    @PostMapping("/etender/add")
    public ResponseEntity<?> addCompanyToEtender(@RequestHeader(value = "X-Source-Dashboard", required = false) String sourceHeader, @RequestBody Map<String, Object> payload) {
        if (isForbiddenMutationDashboard(sourceHeader, payload.get("sourceDashboard"))
                || isForbiddenMutationDashboard(null, payload.get("addedBy"))) {
            return ResponseEntity.status(403).body(Map.of(
                "success", false,
                "message", "ACCESS DENIED: Adding or removing companies is permitted ONLY in the Company Management Dashboard."
            ));
        }
        Long companyId = null;
        if (payload.get("companyId") != null) {
            companyId = Long.valueOf(String.valueOf(payload.get("companyId")));
        } else if (payload.get("id") != null) {
            companyId = Long.valueOf(String.valueOf(payload.get("id")));
        }

        String companyCode = payload.get("companyCode") != null ? String.valueOf(payload.get("companyCode")).trim() : null;
        String addedBy = payload.get("addedBy") != null ? String.valueOf(payload.get("addedBy")).trim() : "Admin";

        Optional<Company> compOpt = Optional.empty();
        if (companyId != null) {
            compOpt = companyRepository.findById(companyId);
        } else if (companyCode != null && !companyCode.isEmpty()) {
            compOpt = companyRepository.findByCompanyCodeIgnoreCase(companyCode);
        }

        if (compOpt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of(
                "success", false,
                "message", "Company not found in Billing Register Company Master."
            ));
        }

        Company comp = compOpt.get();
        String resolvedCode = formatCompanyCode(comp);
        if (comp.getCompanyCode() == null || comp.getCompanyCode().isBlank()) {
            comp.setCompanyCode(resolvedCode);
            companyRepository.save(comp);
        }

        Optional<ETenderCompanyMapping> existingMapOpt = etenderMappingRepository.findByCompanyId(comp.getId());
        if (existingMapOpt.isPresent()) {
            ETenderCompanyMapping existingMap = existingMapOpt.get();
            if (Boolean.TRUE.equals(existingMap.getIsActive())) {
                return ResponseEntity.status(409).body(Map.of(
                    "success", false,
                    "alreadyAdded", true,
                    "message", String.format("Company '%s' (%s) is already added to E-Tender!", comp.getName(), resolvedCode),
                    "company", buildEnrichedEtenderCompany(existingMap, comp)
                ));
            }
            // Reactivate previously deactivated mapping
            existingMap.setIsActive(true);
            existingMap.setCompanyCode(resolvedCode);
            existingMap.setAddedBy(addedBy);
            existingMap.setUpdatedAt(LocalDateTime.now());
            ETenderCompanyMapping saved = etenderMappingRepository.save(existingMap);
            return ResponseEntity.ok(Map.of(
                "success", true,
                "alreadyAdded", false,
                "message", String.format("Company '%s' (%s) re-activated in E-Tender successfully!", comp.getName(), resolvedCode),
                "company", buildEnrichedEtenderCompany(saved, comp)
            ));
        }

        ETenderCompanyMapping newMapping = new ETenderCompanyMapping(
            comp.getId(),
            resolvedCode,
            true,
            addedBy
        );
        ETenderCompanyMapping savedMapping = etenderMappingRepository.save(newMapping);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "alreadyAdded", false,
            "message", String.format("Company '%s' (%s) successfully added to E-Tender!", comp.getName(), resolvedCode),
            "company", buildEnrichedEtenderCompany(savedMapping, comp)
        ));
    }

    /**
     * POST /api/companies/etender/remove/{companyId}
     * Deactivates / removes a company from E-Tender without deleting it from Billing Register Master.
     */
    @PostMapping("/etender/remove/{companyId}")
    public ResponseEntity<?> removeCompanyFromEtender(@PathVariable Long companyId, @RequestHeader(value = "X-Source-Dashboard", required = false) String sourceHeader, @RequestBody(required = false) Map<String, Object> payload) {
        Object bodySource = payload != null ? payload.get("sourceDashboard") : null;
        if (isForbiddenMutationDashboard(sourceHeader, bodySource)) {
            return ResponseEntity.status(403).body(Map.of(
                "success", false,
                "message", "ACCESS DENIED: Removing companies from E-Tender is permitted ONLY in the Company Management Dashboard."
            ));
        }
        Optional<ETenderCompanyMapping> opt = etenderMappingRepository.findByCompanyId(companyId);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of(
                "success", false,
                "message", "Company mapping not found in E-Tender."
            ));
        }
        ETenderCompanyMapping mapping = opt.get();
        mapping.setIsActive(false);
        mapping.setUpdatedAt(LocalDateTime.now());
        etenderMappingRepository.save(mapping);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", "Company removed/deactivated from E-Tender (Billing Register Master record preserved)."
        ));
    }

    @DeleteMapping("/etender/{companyId}")

    public ResponseEntity<?> deleteCompanyFromEtender(@PathVariable Long companyId, @RequestHeader(value = "X-Source-Dashboard", required = false) String sourceHeader) {
        return removeCompanyFromEtender(companyId, sourceHeader, null);
    }

    @PatchMapping("/etender/{companyId}/status")
    public ResponseEntity<?> toggleEtenderCompanyStatus(@PathVariable Long companyId, @RequestBody Map<String, Object> body) {
        Optional<ETenderCompanyMapping> opt = etenderMappingRepository.findByCompanyId(companyId);
        if (opt.isEmpty()) {
            return ResponseEntity.status(404).body(Map.of("success", false, "message", "Mapping not found"));
        }
        ETenderCompanyMapping mapping = opt.get();
        boolean nextStatus = body.get("isActive") != null ? Boolean.parseBoolean(String.valueOf(body.get("isActive"))) : !Boolean.TRUE.equals(mapping.getIsActive());
        mapping.setIsActive(nextStatus);
        mapping.setUpdatedAt(LocalDateTime.now());
        ETenderCompanyMapping saved = etenderMappingRepository.save(mapping);
        Company comp = companyRepository.findById(companyId).orElse(null);

        return ResponseEntity.ok(Map.of(
            "success", true,
            "message", nextStatus ? "Company activated in E-Tender" : "Company deactivated in E-Tender",
            "company", buildEnrichedEtenderCompany(saved, comp)
        ));
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MANDATORY EMAIL OTP VERIFICATION ENDPOINTS (SALITED SHA-256, 5-MIN EXPIRY,
    // SINGLE-USE, MAX 5 ATTEMPTS, STRICT COMPANY_ID + COMPANY_EMAIL BINDING)
    // ═══════════════════════════════════════════════════════════════════════════

    @PostMapping("/email-otp/send")
    public ResponseEntity<?> sendOrSyncCompanyEmailOtp(@RequestBody Map<String, Object> body) {
        Object rawCompId = body.get("companyId") != null ? body.get("companyId") : body.get("company_id");
        String email = body.get("companyEmail") != null
                ? String.valueOf(body.get("companyEmail")).trim().toLowerCase()
                : (body.get("email") != null ? String.valueOf(body.get("email")).trim().toLowerCase() : "");
        String companyName = body.get("companyName") != null ? String.valueOf(body.get("companyName")).trim() : "Registered Vendor";
        String stage = body.get("stage") != null ? String.valueOf(body.get("stage")).trim() : "EMAIL_REGISTRATION_OTP";

        if (email.isEmpty() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("sent", false, "error", "A valid companyEmail is required."));
        }

        // Check if caller is syncing an already-generated hash from /api/send-vendor-otp or generating directly
        String providedHash = body.get("otpHash") != null ? String.valueOf(body.get("otpHash")).trim() : "";
        String providedSalt = body.get("salt") != null ? String.valueOf(body.get("salt")).trim() : "";
        long expiresAtEpochMs = body.get("expiresAt") != null
                ? Long.parseLong(String.valueOf(body.get("expiresAt")))
                : System.currentTimeMillis() + (EMAIL_OTP_EXPIRY_MINUTES * 60_000L);

        String otpCodeToEmail = null;
        String finalSalt = providedSalt;
        String finalHash = providedHash;

        if (finalHash.isEmpty() || finalSalt.isEmpty()) {
            int num = 100000 + SECURE_RANDOM.nextInt(900000);
            if (num == 123456) num = 654321;
            otpCodeToEmail = String.valueOf(num);
            byte[] saltBytes = new byte[16];
            SECURE_RANDOM.nextBytes(saltBytes);
            StringBuilder sb = new StringBuilder();
            for (byte b : saltBytes) sb.append(String.format("%02x", b));
            finalSalt = sb.toString();
            finalHash = computeEmailOtpSha256(otpCodeToEmail, finalSalt, email, expiresAtEpochMs, rawCompId);
        }

        LocalDateTime expiryLdt = LocalDateTime.ofInstant(Instant.ofEpochMilli(expiresAtEpochMs), ZoneOffset.UTC);

        Optional<Company> compOpt = findCompanyByFlexibleId(rawCompId);
        if (compOpt.isPresent()) {
            Company comp = compOpt.get();
            comp.setEmailId(email);
            comp.setCompanyEmail(email);
            comp.setEmailVerified(false);
            comp.setVerificationStatus("PENDING");
            comp.setVerifiedAt(null);
            comp.setOtpHash(finalHash);
            comp.setOtpSalt(finalSalt);
            comp.setOtpExpiry(expiryLdt);
            comp.setOtpAttemptCount(0);
            companyRepository.save(comp);
        }

        if (otpCodeToEmail != null && emailService != null) {
            String subject = "[GH Virudhachalam E-Tender] 6-Digit Email Verification OTP";
            String textBody = "Dear " + companyName + ",\n\n"
                    + "Your 6-Digit One-Time Password (OTP) for E-Tender Email Verification is:\n\n"
                    + "OTP: " + otpCodeToEmail + "\n\n"
                    + "Company ID: " + normalizeCompanyIdKey(rawCompId) + "\n"
                    + "Email ID: " + email + "\n"
                    + "OTP Validity: 5 Minutes (Single-Use Only, Max 5 Attempts)\n\n"
                    + "Regards,\nGovernment Hospital, Virudhachalam - E-Tender Cell";
            emailService.sendSimpleEmail(email, subject, textBody);
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("sent", true);
        resp.put("company_id", normalizeCompanyIdKey(rawCompId));
        resp.put("company_email", email);
        resp.put("email_verified", false);
        resp.put("verification_status", "PENDING");
        resp.put("salt", finalSalt);
        resp.put("otpHash", finalHash);
        resp.put("expiresAt", expiresAtEpochMs);
        resp.put("otp_attempt_count", 0);
        resp.put("validitySeconds", 300);
        resp.put("stage", stage);
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/email-otp/verify")
    public ResponseEntity<?> verifyCompanyEmailOtp(@RequestBody Map<String, Object> body) {
        Object rawCompId = body.get("companyId") != null ? body.get("companyId") : body.get("company_id");
        String email = body.get("companyEmail") != null
                ? String.valueOf(body.get("companyEmail")).trim().toLowerCase()
                : (body.get("email") != null ? String.valueOf(body.get("email")).trim().toLowerCase() : "");
        String enteredOtp = body.get("enteredOtp") != null ? String.valueOf(body.get("enteredOtp")).replaceAll("\\D", "").trim() : "";
        boolean alreadyVerifiedByServer = Boolean.TRUE.equals(body.get("verifiedByServer"));

        if (email.isEmpty() || !email.contains("@")) {
            return ResponseEntity.badRequest().body(Map.of("verified", false, "error", "Valid companyEmail is required."));
        }

        Optional<Company> compOpt = findCompanyByFlexibleId(rawCompId);
        if (compOpt.isPresent()) {
            Company comp = compOpt.get();
            String dbEmail = comp.getEmailId() != null ? comp.getEmailId().trim().toLowerCase() : "";

            if (!alreadyVerifiedByServer) {
                if (enteredOtp.length() != 6) {
                    return ResponseEntity.badRequest().body(Map.of("verified", false, "error", "6-digit OTP is required."));
                }
                if (!dbEmail.isEmpty() && !dbEmail.equalsIgnoreCase(email)) {
                    return ResponseEntity.status(403).body(Map.of(
                        "verified", false,
                        "error", "OTP Email mismatch: OTP was not generated for this Company ID and Email ID."
                    ));
                }
                int attempts = comp.getOtpAttemptCount() != null ? comp.getOtpAttemptCount() : 0;
                if (attempts >= MAX_OTP_ATTEMPTS) {
                    return ResponseEntity.status(429).body(Map.of(
                        "verified", false,
                        "error", "Maximum 5 incorrect OTP attempts exceeded. Please click Resend OTP."
                    ));
                }
                if (comp.getOtpHash() == null || comp.getOtpHash().isBlank() || comp.getOtpSalt() == null) {
                    return ResponseEntity.status(400).body(Map.of(
                        "verified", false,
                        "error", "OTP has already been used or not yet generated. Please click Send OTP / Resend OTP."
                    ));
                }
                if (comp.getOtpExpiry() != null) {
                    long expiryEpoch = comp.getOtpExpiry().toInstant(ZoneOffset.UTC).toEpochMilli();
                    if (System.currentTimeMillis() > expiryEpoch) {
                        return ResponseEntity.status(400).body(Map.of(
                            "verified", false,
                            "error", "OTP has expired (5-minute limit). Please click Resend OTP."
                        ));
                    }
                    String expectedHash = computeEmailOtpSha256(enteredOtp, comp.getOtpSalt(), email, expiryEpoch, comp.getId());
                    if (!expectedHash.equalsIgnoreCase(comp.getOtpHash())) {
                        int nextAttempts = attempts + 1;
                        comp.setOtpAttemptCount(nextAttempts);
                        comp.setEmailVerified(false);
                        comp.setVerificationStatus("PENDING");
                        if (nextAttempts >= MAX_OTP_ATTEMPTS) {
                            comp.setOtpHash(null);
                            comp.setOtpSalt(null);
                        }
                        companyRepository.save(comp);
                        return ResponseEntity.status(400).body(Map.of(
                            "verified", false,
                            "otp_attempt_count", nextAttempts,
                            "error", "Invalid OTP! Attempt " + nextAttempts + " of " + MAX_OTP_ATTEMPTS + "."
                        ));
                    }
                }
            }

            // Valid! Mark single-use OTP consumed and set email_verified = true, verification_status = VERIFIED
            comp.setEmailId(email);
            comp.setCompanyEmail(email);
            comp.setEmailVerified(true);
            comp.setVerificationStatus("VERIFIED");
            comp.setVerifiedAt(LocalDateTime.now());
            comp.setOtpHash(null);
            comp.setOtpSalt(null);
            comp.setOtpAttemptCount(0);
            Company saved = companyRepository.save(comp);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("verified", true);
            resp.put("company_id", saved.getId());
            resp.put("company_email", saved.getCompanyEmail());
            resp.put("email_verified", true);
            resp.put("verification_status", "VERIFIED");
            resp.put("verified_at", saved.getVerifiedAt());
            return ResponseEntity.ok(resp);
        }

        Map<String, Object> fallbackResp = new LinkedHashMap<>();
        fallbackResp.put("verified", alreadyVerifiedByServer);
        fallbackResp.put("company_id", normalizeCompanyIdKey(rawCompId));
        fallbackResp.put("company_email", email);
        fallbackResp.put("email_verified", alreadyVerifiedByServer);
        fallbackResp.put("verification_status", alreadyVerifiedByServer ? "VERIFIED" : "PENDING");
        fallbackResp.put("verified_at", alreadyVerifiedByServer ? LocalDateTime.now() : null);
        return ResponseEntity.ok(fallbackResp);
    }

    @GetMapping("/email-otp/status")
    public ResponseEntity<?> getCompanyEmailVerificationStatus(
            @RequestParam(required = false) String companyId,
            @RequestParam(required = false) String companyEmail) {
        String cleanEmail = companyEmail != null ? companyEmail.trim().toLowerCase() : "";
        Optional<Company> compOpt = findCompanyByFlexibleId(companyId);
        if (compOpt.isEmpty() && !cleanEmail.isEmpty()) {
            compOpt = companyRepository.findAll().stream()
                    .filter(c -> c != null && c.getEmailId() != null && c.getEmailId().trim().equalsIgnoreCase(cleanEmail))
                    .findFirst();
        }
        if (compOpt.isEmpty()) {
            return ResponseEntity.ok(Map.of(
                "found", false,
                "company_id", normalizeCompanyIdKey(companyId),
                "company_email", cleanEmail,
                "email_verified", false,
                "verification_status", "PENDING",
                "isStrictlyVerified", false
            ));
        }

        Company comp = compOpt.get();
        String dbEmail = comp.getEmailId() != null ? comp.getEmailId().trim().toLowerCase() : "";
        boolean emailMatches = !cleanEmail.isEmpty() && dbEmail.equalsIgnoreCase(cleanEmail);
        boolean strictlyVerified = Boolean.TRUE.equals(comp.getEmailVerified())
                && "VERIFIED".equalsIgnoreCase(comp.getVerificationStatus())
                && emailMatches;

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("found", true);
        resp.put("company_id", comp.getId());
        resp.put("company_email", dbEmail);
        resp.put("email_verified", strictlyVerified);
        resp.put("verification_status", strictlyVerified ? "VERIFIED" : "PENDING");
        resp.put("otp_expiry", comp.getOtpExpiry());
        resp.put("otp_attempt_count", comp.getOtpAttemptCount());
        resp.put("verified_at", comp.getVerifiedAt());
        resp.put("isStrictlyVerified", strictlyVerified);
        return ResponseEntity.ok(resp);
    }
}
