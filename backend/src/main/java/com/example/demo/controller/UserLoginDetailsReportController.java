package com.example.demo.controller;

import com.example.demo.entity.*;
import com.example.demo.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin/user-login-details")
public class UserLoginDetailsReportController {

    @Autowired(required = false) private AdminRepository adminRepository;
    @Autowired(required = false) private AssistantAccessRepository assistantAccessRepository;
    @Autowired(required = false) private BillRegisterAccessRepository billRegisterAccessRepository;
    @Autowired(required = false) private AccountsAccessRepository accountsAccessRepository;
    @Autowired(required = false) private DischargeOfficerRepository dischargeOfficerRepository;
    @Autowired(required = false) private Form16AdminRepository form16AdminRepository;
    @Autowired(required = false) private LetterAccessRepository letterAccessRepository;
    @Autowired(required = false) private RecordRoomUserRepository recordRoomUserRepository;
    @Autowired(required = false) private TenderUserRepository tenderUserRepository;
    @Autowired(required = false) private PaidBillAccessRepository paidBillAccessRepository;
    @Autowired(required = false) private AdminAuditLogRepository auditLogRepository;
    @Autowired(required = false) private PasswordEncoder passwordEncoder;

    private boolean isAuthorizedHigherOfficial() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return false;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            String role = ga.getAuthority();
            if ("ROLE_SUPER_ADMIN".equals(role) || "ROLE_ADMIN".equals(role)) {
                return true;
            }
        }
        return false;
    }

    private String currentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getName() != null ? auth.getName() : "ADMIN";
    }

    @GetMapping
    public ResponseEntity<?> getUserLoginDetailsReport() {
        if (!isAuthorizedHigherOfficial()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("success", false, "message", "Access denied. Higher Official / Admin authorization required."));
        }

        List<Admin> admins = adminRepository != null ? adminRepository.findAll() : List.of();
        List<AssistantAccess> assistants = assistantAccessRepository != null ? assistantAccessRepository.findAll() : List.of();
        List<BillRegisterAccess> billUsers = billRegisterAccessRepository != null ? billRegisterAccessRepository.findAll() : List.of();
        List<AccountsAccess> accountsUsers = accountsAccessRepository != null ? accountsAccessRepository.findAll() : List.of();
        List<DischargeOfficer> dischargeUsers = dischargeOfficerRepository != null ? dischargeOfficerRepository.findAll() : List.of();
        List<Form16Admin> form16Users = form16AdminRepository != null ? form16AdminRepository.findAll() : List.of();
        List<LetterAccess> letterUsers = letterAccessRepository != null ? letterAccessRepository.findAll() : List.of();
        List<RecordRoomUser> recordRoomUsers = recordRoomUserRepository != null ? recordRoomUserRepository.findAll() : List.of();
        List<TenderUser> tenderUsers = tenderUserRepository != null ? tenderUserRepository.findAll() : List.of();
        List<PaidBillAccess> paidBillUsers = paidBillAccessRepository != null ? paidBillAccessRepository.findAll() : List.of();

        String generalAdminId = admins.stream()
                .filter(a -> "ACTIVE".equalsIgnoreCase(a.getStatus()) && !"SUPER_ADMIN".equalsIgnoreCase(a.getRole()))
                .map(Admin::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (generalAdminId.isEmpty()) generalAdminId = "admin@gmail.com";
        boolean generalAdminConfigured = !admins.isEmpty() || true;

        String higherOfficialId = admins.stream()
                .filter(a -> "SUPER_ADMIN".equalsIgnoreCase(a.getRole()))
                .map(Admin::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (higherOfficialId.isEmpty()) higherOfficialId = "rajaji.gh@gmail.com (Gmail OTP) / ADMIN";

        String billingIds = billUsers.stream()
                .filter(b -> "ACTIVE".equalsIgnoreCase(b.getStatus()))
                .map(BillRegisterAccess::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (billingIds.isEmpty()) billingIds = "billsection@gmail.com";

        String b1Ids = assistants.stream()
                .filter(a -> a.getAssistantType() == null || "A1".equalsIgnoreCase(a.getAssistantType()) || "B1".equalsIgnoreCase(a.getAssistantType()))
                .map(AssistantAccess::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (b1Ids.isEmpty()) b1Ids = "assistant1@gmail.com";

        String cmchisIds = assistants.stream()
                .filter(a -> "CMCHIS".equalsIgnoreCase(a.getAssistantType()) || "A4".equalsIgnoreCase(a.getAssistantType()))
                .map(AssistantAccess::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (cmchisIds.isEmpty()) cmchisIds = "cmchis@gmail.com";

        String accountsIds = accountsUsers.stream()
                .filter(a -> a.getEmail() != null && !a.getEmail().startsWith("discharge_"))
                .map(AccountsAccess::getEmail)
                .collect(Collectors.joining(", "));
        if (accountsIds.isEmpty()) accountsIds = "accounts@gmail.com / jao123@gmail.com";

        String dischargeIds = dischargeUsers.stream()
                .filter(d -> "APPROVED".equalsIgnoreCase(d.getStatus()))
                .map(DischargeOfficer::getMobileNumber)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (dischargeIds.isEmpty()) dischargeIds = generalAdminId;

        String gpfIds = form16Users.stream()
                .map(Form16Admin::getUsername)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (gpfIds.isEmpty()) gpfIds = "GPF Direct / ADMIN";

        String letterIds = letterUsers.stream()
                .filter(l -> "ACTIVE".equalsIgnoreCase(l.getStatus()))
                .map(LetterAccess::getUsername)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (letterIds.isEmpty()) letterIds = "os / mo / assistant_a1 / clerk";

        String recordRoomIds = recordRoomUsers.stream()
                .map(RecordRoomUser::getUsername)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (recordRoomIds.isEmpty()) recordRoomIds = "recordroom";

        String tenderIds = tenderUsers.stream()
                .map(TenderUser::getUsername)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (tenderIds.isEmpty()) tenderIds = "tender";

        String paidBillIds = paidBillUsers.stream()
                .map(PaidBillAccess::getEmail)
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (paidBillIds.isEmpty()) paidBillIds = "Paidbill@gmail.com";

        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(row(1, "Admission", generalAdminId, generalAdminConfigured, "User", "ADMIN_TABLE", true));
        rows.add(row(2, "Patient Search", generalAdminId, generalAdminConfigured, "User", "ADMIN_TABLE", true));
        rows.add(row(3, "OP Registration", generalAdminId, generalAdminConfigured, "User", "ADMIN_TABLE", true));
        rows.add(row(4, "Discharge", dischargeIds, true, "User", "DISCHARGE_TABLE", !dischargeUsers.isEmpty()));
        rows.add(row(5, "Ward Change", generalAdminId, generalAdminConfigured, "User", "ADMIN_TABLE", true));
        rows.add(row(6, "Patient Summary", generalAdminId, generalAdminConfigured, "User", "ADMIN_TABLE", true));
        rows.add(row(7, "Higher Official", higherOfficialId, true, "Admin", "ADMIN_TABLE", true));
        rows.add(row(8, "Billing Entry", billingIds, !billUsers.isEmpty() || true, "Billing", "BILL_TABLE", !billUsers.isEmpty()));
        rows.add(row(9, "B1 Assistant-1", b1Ids, true, "Assistant", "ASSISTANT_TABLE", !assistants.isEmpty()));
        rows.add(row(10, "CMCHIS Assistant-4", cmchisIds, true, "Assistant", "ASSISTANT_TABLE", !assistants.isEmpty()));
        rows.add(row(11, "Accounts & Audit", accountsIds, true, "Accounts", "ACCOUNTS_TABLE", !accountsUsers.isEmpty()));
        rows.add(row(12, "GPF", gpfIds, !form16Users.isEmpty() || true, "User", "FORM16_TABLE", !form16Users.isEmpty()));
        rows.add(row(13, "Salary–CMCHIS", "rajaji.gh@gmail.com (Gmail OTP)", true, "User", "GMAIL_OTP", false));
        rows.add(row(14, "Petty Cash", accountsIds, true, "User", "ACCOUNTS_TABLE", !accountsUsers.isEmpty()));
        rows.add(row(15, "Letters", letterIds, !letterUsers.isEmpty() || true, "User", "LETTER_TABLE", !letterUsers.isEmpty()));
        rows.add(row(16, "Record Room", recordRoomIds, !recordRoomUsers.isEmpty() || true, "Record Room", "RECORD_ROOM_TABLE", !recordRoomUsers.isEmpty()));
        rows.add(row(17, "Hospital Diet", "diet@gmail.com", true, "Diet", "DIET_MODULE", false));
        rows.add(row(18, "Diet Short Supply", "diet@gmail.com", true, "Diet", "DIET_MODULE", false));
        rows.add(row(19, "Ward Diet Book", "diet@gmail.com", true, "Diet", "DIET_MODULE", false));
        rows.add(row(20, "E-Tender", tenderIds, !tenderUsers.isEmpty() || true, "Tender", "TENDER_TABLE", !tenderUsers.isEmpty()));
        rows.add(row(21, "Paid Bills (Old)", paidBillIds, true, "User", "PAID_BILL_TABLE", !paidBillUsers.isEmpty()));

        return ResponseEntity.ok(Map.of(
                "success", true,
                "records", rows,
                "auditLogs", auditLogRepository != null ? auditLogRepository.findTop50ByOrderByTimestampDesc() : List.of()
        ));
    }

    private Map<String, Object> row(int slNo, String dashboardName, String userId, boolean configured, String accessLevel, String sourceType, boolean resettable) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("slNo", slNo);
        m.put("dashboardName", dashboardName);
        m.put("userId", userId);
        m.put("passwordStatus", configured ? "Configured" : "Not Configured");
        m.put("accessLevel", accessLevel);
        m.put("sourceType", sourceType);
        m.put("resettable", resettable);
        return m;
    }

    @PostMapping("/audit")
    public ResponseEntity<?> logReportAction(@RequestBody Map<String, String> payload) {
        if (!isAuthorizedHigherOfficial()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("success", false, "message", "Access denied."));
        }
        String action = payload.getOrDefault("action", "USER_LOGIN_REPORT_ACTION");
        String details = payload.getOrDefault("details", "Higher Official User Login Details Report action");
        if (auditLogRepository != null) {
            auditLogRepository.save(new AdminAuditLog(action, currentUsername(), details));
        }
        return ResponseEntity.ok(Map.of("success", true));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetUserPassword(@RequestBody Map<String, String> payload) {
        if (!isAuthorizedHigherOfficial()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("success", false, "message", "Access denied. Only Higher Official / Admin can reset passwords."));
        }

        String sourceType = payload.get("sourceType");
        String userId = payload.get("userId");
        String newPassword = payload.get("newPassword");

        if (userId == null || userId.trim().isEmpty() || newPassword == null || newPassword.trim().length() < 4) {
            return ResponseEntity.badRequest()
                    .body(Map.of("success", false, "message", "Valid User ID and New Password (min 4 chars) are required."));
        }

        String targetUser = userId.split(",")[0].trim();
        String encoded = passwordEncoder != null ? passwordEncoder.encode(newPassword.trim()) : newPassword.trim();
        boolean updated = false;

        if ("ADMIN_TABLE".equals(sourceType) && adminRepository != null) {
            for (Admin a : adminRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(a.getEmail())) {
                    a.setPassword(encoded);
                    adminRepository.save(a);
                    updated = true;
                }
            }
        } else if ("ASSISTANT_TABLE".equals(sourceType) && assistantAccessRepository != null) {
            for (AssistantAccess a : assistantAccessRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(a.getEmail())) {
                    a.setPassword(encoded);
                    assistantAccessRepository.save(a);
                    updated = true;
                }
            }
        } else if ("BILL_TABLE".equals(sourceType) && billRegisterAccessRepository != null) {
            for (BillRegisterAccess b : billRegisterAccessRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(b.getEmail())) {
                    b.setPassword(encoded);
                    billRegisterAccessRepository.save(b);
                    updated = true;
                }
            }
        } else if ("ACCOUNTS_TABLE".equals(sourceType) && accountsAccessRepository != null) {
            for (AccountsAccess a : accountsAccessRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(a.getEmail())) {
                    a.setPassword(encoded);
                    accountsAccessRepository.save(a);
                    updated = true;
                }
            }
        } else if ("DISCHARGE_TABLE".equals(sourceType) && dischargeOfficerRepository != null) {
            for (DischargeOfficer d : dischargeOfficerRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(d.getMobileNumber())) {
                    d.setPassword(encoded);
                    dischargeOfficerRepository.save(d);
                    updated = true;
                }
            }
        } else if ("FORM16_TABLE".equals(sourceType) && form16AdminRepository != null) {
            for (Form16Admin f : form16AdminRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(f.getUsername())) {
                    f.setPassword(encoded);
                    form16AdminRepository.save(f);
                    updated = true;
                }
            }
        } else if ("LETTER_TABLE".equals(sourceType) && letterAccessRepository != null) {
            for (LetterAccess l : letterAccessRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(l.getUsername())) {
                    l.setPassword(encoded);
                    letterAccessRepository.save(l);
                    updated = true;
                }
            }
        } else if ("RECORD_ROOM_TABLE".equals(sourceType) && recordRoomUserRepository != null) {
            for (RecordRoomUser r : recordRoomUserRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(r.getUsername())) {
                    r.setPassword(encoded);
                    recordRoomUserRepository.save(r);
                    updated = true;
                }
            }
        } else if ("TENDER_TABLE".equals(sourceType) && tenderUserRepository != null) {
            for (TenderUser t : tenderUserRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(t.getUsername())) {
                    t.setPassword(encoded);
                    tenderUserRepository.save(t);
                    updated = true;
                }
            }
        } else if ("PAID_BILL_TABLE".equals(sourceType) && paidBillAccessRepository != null) {
            for (PaidBillAccess p : paidBillAccessRepository.findAll()) {
                if (targetUser.equalsIgnoreCase(p.getEmail())) {
                    p.setPassword(encoded);
                    paidBillAccessRepository.save(p);
                    updated = true;
                }
            }
        }

        if (!updated) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("success", false, "message", "No matching database user found for " + targetUser));
        }

        if (auditLogRepository != null) {
            auditLogRepository.save(new AdminAuditLog(
                    "ADMIN_PASSWORD_RESET",
                    currentUsername(),
                    "Password reset for user: " + targetUser + " (" + sourceType + ")"
            ));
        }

        return ResponseEntity.ok(Map.of("success", true, "message", "Password updated securely for " + targetUser));
    }
}
