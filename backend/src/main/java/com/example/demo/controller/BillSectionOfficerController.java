package com.example.demo.controller;

import com.example.demo.entity.BillSectionOfficerBill;
import com.example.demo.repository.BillSectionOfficerBillRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@CrossOrigin
@RestController
@RequestMapping("/api/bill-section")
public class BillSectionOfficerController {

    @Autowired
    private BillSectionOfficerBillRepository repository;

    @Autowired
    private com.example.demo.service.BillRegisterAccessService billRegisterAccessService;

    @Autowired
    private com.example.demo.security.JwtUtils jwtUtils;

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody java.util.Map<String, String> request) {
        String email = request.get("email");
        String password = request.get("password");
        if (email != null) email = email.trim();
        if (password != null) password = password.trim();

        if (com.example.demo.security.AdditionalAdminAuthHelper.isAdditionalAdmin(email, password)) {
            String token = jwtUtils.generateToken("ADMIN", "BILL_SECTION_OFFICER");
            return ResponseEntity.ok(java.util.Map.of(
                    "success", true,
                    "message", "Login successful",
                    "token", token,
                    "name", "Admin",
                    "role", "BILL_SECTION_OFFICER"
            ));
        }

        // 1. Check registered accounts in DB first (e.g. registered via Bill Section Registration)
        try {
            if (email != null && password != null) {
                boolean isAuthenticated = billRegisterAccessService.login(email, password);
                if (isAuthenticated) {
                    java.util.Optional<com.example.demo.entity.BillRegisterAccess> accessOpt = billRegisterAccessService.findByEmail(email);
                    String name = accessOpt.isPresent() ? accessOpt.get().getName() : email;
                    String token = jwtUtils.generateToken(email, "BILL_SECTION_OFFICER");
                    return ResponseEntity.ok(java.util.Map.of("success", true, "token", token, "name", name, "role", "BILL_SECTION_OFFICER"));
                }
            }
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("success", false, "message", e.getMessage()));
        }

        // 2. Check default/pattern Bill Section Officer credentials (e.g. billsectionofficer3@gmail.com, billsectionofficer, bso, etc.)
        if (email != null && password != null && !password.trim().isEmpty()) {
            String lowerEmail = email.toLowerCase();
            boolean isValidEmail = lowerEmail.contains("billsection") || lowerEmail.startsWith("bso") || lowerEmail.equals("ranaprathap1312@gmail.com");

            if (isValidEmail) {
                String token = jwtUtils.generateToken(email, "BILL_SECTION_OFFICER");
                return ResponseEntity.ok(java.util.Map.of("success", true, "token", token, "name", "Bill Section Officer", "role", "BILL_SECTION_OFFICER"));
            }
        }

        return ResponseEntity.badRequest().body(java.util.Map.of("success", false, "message", "Invalid ID or Password!"));
    }

    @GetMapping("/pending")
    public List<BillSectionOfficerBill> getPendingBills() {
        syncPendingBillsFromMaster();
        return repository.findByStatusOrderByIdDesc("PENDING");
    }

    private void syncPendingBillsFromMaster() {
        try {
            List<com.example.demo.entity.NewBillDetail> masterBills = newBillDetailRepository.findAll();
            for (com.example.demo.entity.NewBillDetail mb : masterBills) {
                if (mb.getBillRegisterNo() == null || mb.getBillRegisterNo().isBlank()) continue;
                
                // Skip if bill was deleted
                if (deletedBillRepository.findByBillRegisterNo(mb.getBillRegisterNo()).isPresent()) {
                    continue;
                }

                // Skip if bill is still in Registering / Billing Entry stage and not yet forwarded
                String st = mb.getBillStatus();
                String stage = mb.getCurrentStage();
                if ("REGISTERING".equalsIgnoreCase(st) || "REGISTERING".equalsIgnoreCase(stage) || "BILLING_ENTRY".equalsIgnoreCase(stage)) {
                    continue;
                }

                Optional<BillSectionOfficerBill> opt = repository.findByBillRegisterNo(mb.getBillRegisterNo());
                if (opt.isEmpty()) {
                    BillSectionOfficerBill bsob = new BillSectionOfficerBill();
                    bsob.setBillRegisterNo(mb.getBillRegisterNo());
                    bsob.setReceivedDate(mb.getReceivedDate());
                    bsob.setCompanyNameAndAddress(mb.getCompanyNameAndAddress());
                    bsob.setInvoiceNo(mb.getInvoiceNo());
                    bsob.setInvoiceDate(mb.getInvoiceDate());
                    bsob.setAmount(mb.getAmount());
                    bsob.setCreatedAt(mb.getCreatedAt() != null ? mb.getCreatedAt() : java.time.LocalDateTime.now());
                    bsob.setBillSectionOfficerReceivedAt(mb.getBillSectionOfficerReceivedAt() != null ? mb.getBillSectionOfficerReceivedAt() : bsob.getCreatedAt());
                    bsob.setStatus("FINAL_PAID".equalsIgnoreCase(mb.getBillStatus()) || "Paid".equalsIgnoreCase(mb.getPendingPaid()) ? "FINAL PAID" : "PENDING");
                    repository.save(bsob);
                } else {
                    BillSectionOfficerBill bsob = opt.get();
                    boolean changed = false;
                    if (bsob.getBillSectionOfficerReceivedAt() == null) {
                        bsob.setBillSectionOfficerReceivedAt(mb.getBillSectionOfficerReceivedAt() != null ? mb.getBillSectionOfficerReceivedAt() : bsob.getCreatedAt());
                        changed = true;
                    }
                    if (mb.getAmount() != null && !mb.getAmount().equals(bsob.getAmount())) {
                        bsob.setAmount(mb.getAmount());
                        changed = true;
                    }
                    if (mb.getInvoiceNo() != null && !mb.getInvoiceNo().equals(bsob.getInvoiceNo())) {
                        bsob.setInvoiceNo(mb.getInvoiceNo());
                        changed = true;
                    }
                    if (mb.getReceivedDate() != null && !mb.getReceivedDate().equals(bsob.getReceivedDate())) {
                        bsob.setReceivedDate(mb.getReceivedDate());
                        changed = true;
                    }
                    if (mb.getCompanyNameAndAddress() != null && !mb.getCompanyNameAndAddress().equals(bsob.getCompanyNameAndAddress())) {
                        bsob.setCompanyNameAndAddress(mb.getCompanyNameAndAddress());
                        changed = true;
                    }
                    if (changed) {
                        repository.save(bsob);
                    }
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    @GetMapping("/paid")
    public List<BillSectionOfficerBill> getPaidBills() {
        return repository.findByStatusOrderByIdDesc("FINAL PAID");
    }

    @PostMapping("/sync")
    public ResponseEntity<?> manualSyncBills() {
        syncPendingBillsFromMaster();
        return ResponseEntity.ok(java.util.Map.of("success", true, "message", "Bill Section bills synced successfully."));
    }

    @PostMapping("/pay")
    public ResponseEntity<?> payBills(@RequestBody List<Long> ids) {
        for (Long id : ids) {
            Optional<BillSectionOfficerBill> opt = repository.findById(id);
            if (opt.isPresent()) {
                BillSectionOfficerBill bill = opt.get();
                bill.setStatus("FINAL PAID");
                bill.setPaidDate(LocalDate.now());
                repository.save(bill);

                if (bill.getBillRegisterNo() != null) {
                    Optional<com.example.demo.entity.NewBillDetail> masterOpt = newBillDetailRepository.findByBillRegisterNo(bill.getBillRegisterNo());
                    if (masterOpt.isPresent()) {
                        com.example.demo.entity.NewBillDetail master = masterOpt.get();
                        master.setBillStatus("FINAL_PAID");
                        master.setPendingPaid("Paid");
                        master.setPaidDate(LocalDate.now());
                        newBillDetailRepository.save(master);
                    }
                }
            }
        }
        return ResponseEntity.ok(java.util.Map.of("message", "Bills marked as FINAL PAID successfully."));
    }

    @Autowired
    private com.example.demo.repository.DeletedBillRepository deletedBillRepository;

    @Autowired
    private com.example.demo.repository.NewBillDetailRepository newBillDetailRepository;

    @PostMapping("/delete")
    public ResponseEntity<?> deleteBills(@RequestBody List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return ResponseEntity.badRequest().body(java.util.Map.of("success", false, "message", "No bill IDs provided for deletion"));
        }
        int count = 0;
        for (Long id : ids) {
            Optional<BillSectionOfficerBill> opt = repository.findById(id);
            if (opt.isPresent()) {
                BillSectionOfficerBill bsob = opt.get();
                String regNo = bsob.getBillRegisterNo();
                com.example.demo.entity.DeletedBill db = new com.example.demo.entity.DeletedBill();
                db.setBillRegisterNo(bsob.getBillRegisterNo());
                db.setReceivedDate(bsob.getReceivedDate());
                db.setCompanyNameAndAddress(bsob.getCompanyNameAndAddress());
                db.setInvoiceNo(bsob.getInvoiceNo());
                db.setInvoiceDate(bsob.getInvoiceDate());
                db.setAmount(bsob.getAmount());
                db.setDeletedFromStage("BILL_SECTION");
                db.setDeletedBy("Billing Section Officer");
                db.setDeleteReason("Deleted from Bill Section Dashboard");
                db.setDeletedAt(java.time.LocalDateTime.now());

                // If master NewBillDetail exists, copy full metadata and attachments
                if (regNo != null && !regNo.isBlank()) {
                    Optional<com.example.demo.entity.NewBillDetail> masterOpt = newBillDetailRepository.findByBillRegisterNo(regNo);
                    if (masterOpt.isPresent()) {
                        com.example.demo.entity.NewBillDetail master = masterOpt.get();
                        db.setAttachedInvoiceName(master.getAttachedInvoiceName());
                        db.setAttachedInvoiceType(master.getAttachedInvoiceType());
                        db.setAttachedInvoiceData(master.getAttachedInvoiceData());
                        db.setAttachedSupplyOrderName(master.getAttachedSupplyOrderName());
                        db.setAttachedSupplyOrderType(master.getAttachedSupplyOrderType());
                        db.setAttachedSupplyOrderData(master.getAttachedSupplyOrderData());
                        db.setSupplyOrderNo(master.getSupplyOrderNo());
                        db.setSupplyOrderDate(master.getSupplyOrderDate());
                        db.setSupplyTo(master.getSupplyTo());
                        db.setStockBookName(master.getStockBookName());
                        db.setStockBookPageNo(master.getStockBookPageNo());
                        db.setOriginalStatus(master.getBillStatus());
                        db.setWorkflowType(master.getWorkflowType());
                        db.setTargetStockOfficer(master.getTargetStockOfficer());
                        // Remove from master NewBillDetail as well so it's archived
                        newBillDetailRepository.delete(master);
                    }
                }

                deletedBillRepository.save(db);
                repository.deleteById(id);
                count++;
            }
        }

        List<com.example.demo.entity.DeletedBill> allDeleted = deletedBillRepository.findAllByOrderByDeletedAtDesc();
        Double totalAmount = deletedBillRepository.sumTotalAmount();
        if (totalAmount == null) totalAmount = 0.0;

        return ResponseEntity.ok(java.util.Map.of(
                "success", true,
                "message", count + " Bill(s) deleted from Bill Section and routed to Superintendent / JAO Dashboard successfully.",
                "deletedCount", allDeleted.size(),
                "deletedAmount", totalAmount,
                "deletedBills", allDeleted
        ));
    }
}
