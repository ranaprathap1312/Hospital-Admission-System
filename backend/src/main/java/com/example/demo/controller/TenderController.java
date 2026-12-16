package com.example.demo.controller;

import com.example.demo.entity.*;
import com.example.demo.repository.*;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import jakarta.annotation.PostConstruct;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/tenders")
public class TenderController {

    @Autowired
    private TenderUserRepository userRepository;

    @Autowired
    private QuarterMasterRepository quarterRepository;

    @Autowired
    private VendorMasterRepository vendorRepository;

    @Autowired
    private IndentRequestRepository indentRepository;

    @Autowired
    private QuotationReceivedRepository quotationRepository;

    @Autowired
    private SupplyOrderRepository supplyOrderRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtUtils jwtUtils;

    @PostConstruct
    public void seedData() {
        // 1. Seed Predefined Single Login if not present
        if (userRepository.findByUsername("tender").isEmpty()) {
            TenderUser user = new TenderUser();
            user.setUsername("tender");
            user.setPassword(passwordEncoder.encode("tender123"));
            user.setRole("TENDER_OFFICER");
            user.setName("Tender Officer");
            user.setPhone("9876543210");
            user.setEmail("tender@ghvdm.gov.in");
            user.setStatus("APPROVED");
            userRepository.save(user);
        }

        // 2. Seed Quarter Master Table
        if (quarterRepository.count() == 0) {
            List<QuarterMaster> quarters = Arrays.asList(
                new QuarterMaster(1, LocalDate.of(2023, 10, 1), LocalDate.of(2023, 12, 31), LocalDate.of(2023, 9, 11), LocalDate.of(2023, 9, 28), LocalDate.of(2023, 9, 29)),
                new QuarterMaster(2, LocalDate.of(2024, 1, 1), LocalDate.of(2024, 3, 31), LocalDate.of(2024, 12, 11), LocalDate.of(2023, 12, 28), LocalDate.of(2023, 12, 29)),
                new QuarterMaster(3, LocalDate.of(2024, 4, 1), LocalDate.of(2024, 6, 30), LocalDate.of(2024, 3, 11), LocalDate.of(2024, 3, 28), LocalDate.of(2024, 3, 29)),
                new QuarterMaster(4, LocalDate.of(2024, 7, 1), LocalDate.of(2024, 9, 30), LocalDate.of(2024, 6, 11), LocalDate.of(2024, 6, 27), LocalDate.of(2024, 6, 28)),
                new QuarterMaster(5, LocalDate.of(2024, 10, 1), LocalDate.of(2024, 12, 31), LocalDate.of(2024, 9, 11), LocalDate.of(2024, 9, 27), LocalDate.of(2024, 9, 30)),
                new QuarterMaster(6, LocalDate.of(2025, 1, 1), LocalDate.of(2025, 3, 31), LocalDate.of(2024, 12, 11), LocalDate.of(2024, 12, 30), LocalDate.of(2024, 12, 31)),
                new QuarterMaster(7, LocalDate.of(2025, 4, 1), LocalDate.of(2025, 6, 30), LocalDate.of(2025, 3, 11), LocalDate.of(2025, 3, 28), LocalDate.of(2025, 3, 31)),
                new QuarterMaster(8, LocalDate.of(2025, 7, 1), LocalDate.of(2025, 9, 30), LocalDate.of(2025, 6, 11), LocalDate.of(2025, 6, 27), LocalDate.of(2025, 6, 30)),
                new QuarterMaster(9, LocalDate.of(2025, 10, 1), LocalDate.of(2025, 12, 31), LocalDate.of(2025, 9, 11), LocalDate.of(2025, 9, 29), LocalDate.of(2025, 9, 30)),
                new QuarterMaster(10, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 3, 31), LocalDate.of(2025, 12, 11), LocalDate.of(2025, 12, 30), LocalDate.of(2025, 12, 31)),
                new QuarterMaster(11, LocalDate.of(2026, 4, 1), LocalDate.of(2026, 6, 30), LocalDate.of(2026, 3, 11), LocalDate.of(2026, 3, 27), LocalDate.of(2026, 3, 30))
            );
            quarterRepository.saveAll(quarters);
        }

        // 3. Seed Vendor Master
        if (vendorRepository.count() == 0) {
            List<VendorMaster> vendors = Arrays.asList(
                new VendorMaster("ABC Medical", "No. 12, Mount Road, Thousand Lights, Chennai - 600006", "9840123456"),
                new VendorMaster("XYZ Healthcare", "No. 45, G.S.T. Road, Tambaram, Chennai - 600045", "9840234567"),
                new VendorMaster("Medisagar", "No. 89, D.B. Road, R.S. Puram, Coimbatore - 641002", "9840345678"),
                new VendorMaster("Dialysis Care", "No. 102, K.K. Road, Villupuram - 605602", "9840456789"),
                new VendorMaster("SR Traders", "No. 67, Nethaji Road, Cuddalore - 607001", "9840567890")
            );
            vendorRepository.saveAll(vendors);
        }
    }

    // --- AUTHENTICATION ---
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        String username = credentials.get("username");
        String password = credentials.get("password");

        if (AdditionalAdminAuthHelper.isAdditionalAdmin(username, password)) {
            String token = jwtUtils.generateToken("ADMIN", "ADMIN");
            return ResponseEntity.ok(Map.of(
                    "message", "Login successful",
                    "success", true,
                    "token", token,
                    "username", "ADMIN",
                    "role", "ADMIN",
                    "name", "Admin"
            ));
        }

        try {
            String cleanUser = username != null ? username.trim().toLowerCase() : "";
            String cleanPass = password != null ? password.trim() : "";
            Optional<TenderUser> userOpt = userRepository.findByUsername(cleanUser);
            if (userOpt.isPresent()) {
                TenderUser user = userOpt.get();
                boolean matches = passwordEncoder.matches(cleanPass, user.getPassword())
                        || passwordEncoder.matches(cleanPass.toLowerCase(), user.getPassword())
                        || passwordEncoder.matches(cleanPass.toUpperCase(), user.getPassword());
                if (matches) {
                    String token = jwtUtils.generateToken(user.getUsername(), user.getRole());
                    return ResponseEntity.ok(Map.of(
                        "message", "Login successful",
                        "success", true,
                        "token", token,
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

    // --- WORKFLOW GENERATION (ONE CLICK) ---
    @PostMapping("/generate")
    @PreAuthorize("hasRole('TENDER_OFFICER')")
    public ResponseEntity<?> generateWorkflow(@RequestBody Map<String, Object> payload) {
        try {
            LocalDate indentDate = LocalDate.parse((String) payload.get("indentDate"));
            String unitName = (String) payload.getOrDefault("unitName", "Dialysis Unit");
            String itemName = (String) payload.get("itemName");
            Integer quantity = Integer.parseInt(payload.get("quantity").toString());
            String remarks = (String) payload.get("remarks");
            String requestedBy = (String) payload.get("requestedBy");
            Integer quarterId = Integer.parseInt(payload.get("quarterId").toString());
            Double baseRate = Double.parseDouble(payload.get("baseRate").toString());

            // 1. Fetch Quarter
            Optional<QuarterMaster> quarterOpt = quarterRepository.findById(quarterId);
            if (quarterOpt.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid Quarter ID"));
            }
            QuarterMaster quarter = quarterOpt.get();

            // 2. Fetch all 5 vendors (we assume there are at least 5 seeded)
            List<VendorMaster> vendors = vendorRepository.findAll();
            if (vendors.size() < 5) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Need at least 5 vendors in database. Please seed them."));
            }
            
            // Sort vendors so "ABC Medical" is first, to ensure it gets the lowest rate as per requirements
            vendors.sort((v1, v2) -> {
                if ("ABC Medical".equals(v1.getCompanyName())) return -1;
                if ("ABC Medical".equals(v2.getCompanyName())) return 1;
                return v1.getCompanyName().compareTo(v2.getCompanyName());
            });

            // 3. Save Indent Request
            IndentRequest indent = new IndentRequest();
            indent.setIndentDate(indentDate);
            indent.setUnitName(unitName);
            indent.setItemName(itemName);
            indent.setQuantity(quantity);
            indent.setRemarks(remarks);
            indent.setRequestedBy(requestedBy);
            indent.setQuarterId(quarterId);
            IndentRequest savedIndent = indentRepository.save(indent);

            // 4. Generate Quotation Received
            List<Map<String, Object>> quotesDetails = new ArrayList<>();
            List<QuotationReceived> quotesToSave = new ArrayList<>();

            double[] rateOffsets = {0, 2, 3, 4, 5}; // Lowest is baseRate, next are +2, +3, +4, +5
            for (int i = 0; i < 5; i++) {
                VendorMaster vendor = vendors.get(i);
                double finalRate = baseRate + rateOffsets[i];
                
                // Received date is set to the last date of quotation submission
                QuotationReceived quote = new QuotationReceived(savedIndent.getIndentId(), vendor.getVendorId(), finalRate, quarter.getLastDate());
                quotesToSave.add(quote);
            }
            List<QuotationReceived> savedQuotes = quotationRepository.saveAll(quotesToSave);

            // Structure quotes details with vendor details for UI
            for (int i = 0; i < 5; i++) {
                Map<String, Object> qMap = new HashMap<>();
                qMap.put("quoteId", savedQuotes.get(i).getQuoteId());
                qMap.put("rate", savedQuotes.get(i).getRate());
                qMap.put("dateReceived", savedQuotes.get(i).getDateReceived());
                qMap.put("vendor", vendors.get(i));
                quotesDetails.add(qMap);
            }

            // 5. Generate Supply Order for Lowest Vendor (first vendor in list, ABC Medical)
            VendorMaster lowestVendor = vendors.get(0);
            double totalAmount = baseRate * quantity;
            SupplyOrder order = new SupplyOrder(savedIndent.getIndentId(), lowestVendor.getVendorId(), quarter.getOpenDate().plusDays(2), totalAmount);
            SupplyOrder savedOrder = supplyOrderRepository.save(order);

            Map<String, Object> orderDetails = new HashMap<>();
            orderDetails.put("supplyOrderId", savedOrder.getSupplyOrderId());
            orderDetails.put("orderDate", savedOrder.getOrderDate());
            orderDetails.put("amount", savedOrder.getAmount());
            orderDetails.put("vendor", lowestVendor);

            // 6. Construct Response
            Map<String, Object> response = new HashMap<>();
            response.put("success", true);
            response.put("indent", savedIndent);
            response.put("quarter", quarter);
            response.put("quotations", quotesDetails);
            response.put("supplyOrder", orderDetails);
            response.put("vendors", vendors);

            return ResponseEntity.ok(response);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // --- GET LIST/HISTORY ---
    @GetMapping("/history")
    @PreAuthorize("hasRole('TENDER_OFFICER')")
    public ResponseEntity<?> getHistory() {
        try {
            List<IndentRequest> indents = indentRepository.findAll();
            // Sort by ID descending
            indents.sort((i1, i2) -> i2.getIndentId().compareTo(i1.getIndentId()));
            return ResponseEntity.ok(Map.of("success", true, "data", indents));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // --- GET DETAILS ---
    @GetMapping("/detail/{indentId}")
    @PreAuthorize("hasRole('TENDER_OFFICER')")
    public ResponseEntity<?> getDetail(@PathVariable Long indentId) {
        try {
            Optional<IndentRequest> indentOpt = indentRepository.findById(indentId);
            if (indentOpt.isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("success", false, "message", "Indent not found"));
            }
            IndentRequest indent = indentOpt.get();

            Optional<QuarterMaster> quarterOpt = quarterRepository.findById(indent.getQuarterId());
            QuarterMaster quarter = quarterOpt.orElse(null);

            List<QuotationReceived> quotes = quotationRepository.findByIndentId(indentId);
            List<VendorMaster> vendors = vendorRepository.findAll();

            List<Map<String, Object>> quotesDetails = new ArrayList<>();
            for (QuotationReceived q : quotes) {
                Map<String, Object> qMap = new HashMap<>();
                qMap.put("quoteId", q.getQuoteId());
                qMap.put("rate", q.getRate());
                qMap.put("dateReceived", q.getDateReceived());
                
                VendorMaster v = vendors.stream()
                        .filter(vendor -> vendor.getVendorId().equals(q.getVendorId()))
                        .findFirst()
                        .orElse(null);
                qMap.put("vendor", v);
                quotesDetails.add(qMap);
            }

            // Sort quotes details so ABC Medical (lowest) is first
            quotesDetails.sort((q1, q2) -> {
                VendorMaster v1 = (VendorMaster) q1.get("vendor");
                VendorMaster v2 = (VendorMaster) q2.get("vendor");
                if (v1 != null && "ABC Medical".equals(v1.getCompanyName())) return -1;
                if (v2 != null && "ABC Medical".equals(v2.getCompanyName())) return 1;
                Double r1 = (Double) q1.get("rate");
                Double r2 = (Double) q2.get("rate");
                return r1.compareTo(r2);
            });

            Optional<SupplyOrder> orderOpt = supplyOrderRepository.findByIndentId(indentId);
            Map<String, Object> orderDetails = null;
            if (orderOpt.isPresent()) {
                SupplyOrder order = orderOpt.get();
                orderDetails = new HashMap<>();
                orderDetails.put("supplyOrderId", order.getSupplyOrderId());
                orderDetails.put("orderDate", order.getOrderDate());
                orderDetails.put("amount", order.getAmount());
                
                VendorMaster v = vendors.stream()
                        .filter(vendor -> vendor.getVendorId().equals(order.getVendorId()))
                        .findFirst()
                        .orElse(null);
                orderDetails.put("vendor", v);
            }

            return ResponseEntity.ok(Map.of(
                "success", true,
                "indent", indent,
                "quarter", quarter,
                "quotations", quotesDetails,
                "supplyOrder", orderDetails,
                "vendors", vendors
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // --- DELETE WORKFLOW ---
    @DeleteMapping("/delete/{indentId}")
    @PreAuthorize("hasRole('TENDER_OFFICER')")
    public ResponseEntity<?> deleteWorkflow(@PathVariable Long indentId) {
        try {
            // Delete associated supply order
            Optional<SupplyOrder> orderOpt = supplyOrderRepository.findByIndentId(indentId);
            orderOpt.ifPresent(supplyOrder -> supplyOrderRepository.delete(supplyOrder));

            // Delete associated quotations
            List<QuotationReceived> quotes = quotationRepository.findByIndentId(indentId);
            quotationRepository.deleteAll(quotes);

            // Delete indent request
            indentRepository.deleteById(indentId);

            return ResponseEntity.ok(Map.of("success", true, "message", "Workflow deleted successfully"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }
}
