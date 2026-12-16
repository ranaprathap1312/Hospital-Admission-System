package com.example.demo.controller;

import com.example.demo.entity.*;
import com.example.demo.security.AdditionalAdminAuthHelper;
import com.example.demo.security.JwtUtils;
import com.example.demo.service.LetterService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/letters")
public class LetterController {

    @Autowired
    private LetterService letterService;

    @Autowired
    private JwtUtils jwtUtils;

    private final String UPLOAD_DIR = "uploads/";

    public LetterController() {
        File dir = new File(UPLOAD_DIR);
        if (!dir.exists()) {
            dir.mkdirs();
        }
    }

    private String saveFile(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) return null;
        String filename = UUID.randomUUID().toString() + "_" + file.getOriginalFilename();
        Path path = Paths.get(UPLOAD_DIR + filename);
        Files.write(path, file.getBytes());
        return "/uploads/" + filename; // URL path mapping needed in config
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> credentials) {
        try {
            String requestedRole = credentials.get("role");
            String username = credentials.get("username");
            String password = credentials.get("password");
            if (AdditionalAdminAuthHelper.isAdditionalAdmin(username, password)) {
                String effectiveRole = (requestedRole != null && !requestedRole.isEmpty() && !"ALL".equalsIgnoreCase(requestedRole))
                        ? requestedRole
                        : "ADMIN";
                String token = jwtUtils.generateToken("ADMIN", effectiveRole);
                return ResponseEntity.ok(Map.of(
                        "success", true,
                        "token", token,
                        "username", "ADMIN",
                        "role", effectiveRole
                ));
            }
            LetterAccess access = letterService.login(username, password);
            if (access != null) {
                String effectiveRole = access.getRole();
                if ("ALL".equalsIgnoreCase(effectiveRole) && requestedRole != null && !requestedRole.isEmpty() && !"ALL".equalsIgnoreCase(requestedRole)) {
                    effectiveRole = requestedRole;
                }
                String token = jwtUtils.generateToken(access.getUsername(), effectiveRole);
                return ResponseEntity.ok(Map.of(
                        "success", true,
                        "token", token,
                        "username", access.getUsername(),
                        "role", effectiveRole
                ));
            } else {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Invalid Username or Password"));
            }
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // --- Official Dashboard Endpoints ---

    // ✅ Returns only PENDING users that the caller's role is authorized to approve
    @GetMapping("/pending-approvals")
    @PreAuthorize("hasAnyRole('OS','MO','ADMIN')")
    public ResponseEntity<?> getPendingApprovals() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        String callerRole = auth.getAuthorities().iterator().next().getAuthority().replace("ROLE_", "");
        return ResponseEntity.ok(Map.of("success", true, "data", letterService.getPendingUsersByRoles(callerRole)));
    }

    @GetMapping("/pending")
    public ResponseEntity<List<LetterAccess>> getPendingUsers() {
        return ResponseEntity.ok(letterService.getPendingUsers());
    }

    @GetMapping("/granted")
    public ResponseEntity<List<LetterAccess>> getGrantedUsers() {
        return ResponseEntity.ok(letterService.getGrantedUsers());
    }

    // ✅ Approve a registration — enforced by hierarchy in service layer
    @PostMapping("/approve-user/{id}")
    @PreAuthorize("hasAnyRole('OS','MO','ADMIN')")
    public ResponseEntity<?> approveUser(@PathVariable Long id) {
        try {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            String callerRole = auth.getAuthorities().iterator().next().getAuthority().replace("ROLE_", "");
            String callerUsername = auth.getName();
            LetterAccess approved = letterService.approveUser(id, callerRole, callerUsername);
            return ResponseEntity.ok(Map.of("success", true, "message", "User approved successfully", "username", approved.getUsername()));
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // ✅ Reject a registration — enforced by hierarchy in service layer
    @PostMapping("/reject-user/{id}")
    @PreAuthorize("hasAnyRole('OS','MO','ADMIN')")
    public ResponseEntity<?> rejectUser(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            String callerRole = auth.getAuthorities().iterator().next().getAuthority().replace("ROLE_", "");
            String callerUsername = auth.getName();
            String reason = payload.getOrDefault("reason", "No reason provided");
            LetterAccess rejected = letterService.rejectUser(id, callerRole, callerUsername, reason);
            return ResponseEntity.ok(Map.of("success", true, "message", "User rejected", "username", rejected.getUsername()));
        } catch (RuntimeException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    /**
     * Registers a new Letters department user.
     * Accessible by anyone (permitAll) to request registration.
     */
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> payload) {
        try {
            LetterAccess saved = letterService.register(
                payload.get("username"), payload.get("password"), payload.get("role"),
                payload.get("name"), payload.get("section"), payload.get("email"), payload.get("phone")
            );
            return ResponseEntity.ok(Map.of("success", true, "message", "Registration submitted. Awaiting approval from your higher official.", "username", saved.getUsername()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<?> updateStatus(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            letterService.updateStatus(id, payload.get("status"));
            return ResponseEntity.ok(Map.of("success", true, "message", "Status updated"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PutMapping("/toggle-pause/{id}")
    public ResponseEntity<?> togglePause(@PathVariable Long id) {
        try {
            letterService.togglePause(id);
            return ResponseEntity.ok(Map.of("success", true, "message", "Pause toggled"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @DeleteMapping("/remove/{id}")
    public ResponseEntity<?> removeUser(@PathVariable Long id) {
        try {
            letterService.removeUser(id);
            return ResponseEntity.ok(Map.of("success", true, "message", "User removed"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    // --- Core Workflow Endpoints (JWT Role Enforced via @PreAuthorize) ---

    @PreAuthorize("hasRole('CLERK')")
    @PostMapping("/create")
    public ResponseEntity<?> createLetter(
            @RequestParam(value = "letterNo", required = false) String letterNo,
            @RequestParam(value = "date", required = false) @org.springframework.format.annotation.DateTimeFormat(pattern="dd-MM-yyyy") java.time.LocalDate date,
            @RequestParam("subject") String subject,
            @RequestParam(value = "receivedFromAddress", required = false) String receivedFromAddress,
            @RequestParam(value = "referenceNo", required = false) String referenceNo,
            @RequestParam(value = "referenceDate", required = false) @org.springframework.format.annotation.DateTimeFormat(pattern="dd-MM-yyyy") java.time.LocalDate referenceDate,
            @RequestParam(value = "remarks", required = false) String remarks,
            @RequestParam(value = "receiverAddress", required = false) String receiverAddress,
            @RequestParam(value = "copyToAddress", required = false) String copyToAddress,
            @RequestParam(value = "suggestedDepartment", required = false) String suggestedDepartment,
            @RequestParam(value = "letterType", required = false) String letterType,
            @RequestParam(value = "priority", required = false) String priority,
            @RequestParam(value = "suggestedReplyDraft", required = false) String suggestedReplyDraft,
            @RequestParam("username") String username,
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "photo", required = false) MultipartFile photo) {
        try {
            HospitalLetter letter = new HospitalLetter();
            letter.setLetterNo(letterNo);
            if (date != null) {
                letter.setDate(date);
            }
            letter.setSubject(subject);
            letter.setReceivedFromAddress(receivedFromAddress);
            letter.setReferenceNo(referenceNo);
            if (referenceDate != null) {
                letter.setReferenceDate(referenceDate);
            }
            letter.setRemarks(remarks);
            letter.setReceiverAddress(receiverAddress);
            letter.setCopyToAddress(copyToAddress);
            letter.setSuggestedDepartment(suggestedDepartment);
            letter.setLetterType(letterType);
            letter.setPriority(priority);
            letter.setSuggestedReplyDraft(suggestedReplyDraft);
            
            letter.setUploadedFileUrl(saveFile(file));
            letter.setPhotoUrl(saveFile(photo));

            HospitalLetter created = letterService.createLetter(letter, username);
            return ResponseEntity.ok(Map.of("success", true, "data", created));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('CLERK','ALL','ADMIN')")
    @PatchMapping("/{id}/forward-os")
    public ResponseEntity<?> forwardToOs(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            return ResponseEntity.ok(Map.of("success", true, "data", letterService.forwardToOs(id, payload.get("username"))));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('OS','ALL','ADMIN')")
    @PatchMapping("/{id}/assign")
    public ResponseEntity<?> assignAssistant(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            return ResponseEntity.ok(Map.of("success", true, "data", 
                letterService.assignAssistant(id, payload.get("assignedAssistant"), payload.get("remarks"), payload.get("username"))));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('ASSISTANT_A1','ASSISTANT_A2','ASSISTANT_A3','ASSISTANT_A4','ALL','ADMIN')")
    @PostMapping("/{id}/draft")
    public ResponseEntity<?> saveDraftReply(@PathVariable Long id, @RequestBody Map<String, Object> payload) {
        try {
            ReplyLetter reply = new ReplyLetter();
            reply.setSection((String) payload.get("section"));
            reply.setReceiverAddress((String) payload.get("receiverAddress"));
            reply.setCopyTo((String) payload.get("copyTo"));
            
            java.util.List<java.util.Map<String, String>> emailCopiesMap = (java.util.List<java.util.Map<String, String>>) payload.get("emailCopies");
            java.util.List<EmailRecipient> emailCopies = new java.util.ArrayList<>();
            if (emailCopiesMap != null) {
                for (java.util.Map<String, String> ecMap : emailCopiesMap) {
                    EmailRecipient ec = new EmailRecipient();
                    ec.setName(ecMap.get("name"));
                    ec.setDesignation(ecMap.get("designation"));
                    ec.setEmail(ecMap.get("email"));
                    emailCopies.add(ec);
                }
            }
            reply.setEmailCopies(emailCopies);

            reply.setSubject((String) payload.get("subject"));
            reply.setRegarding((String) payload.get("regarding"));
            reply.setReference((String) payload.get("reference"));
            reply.setBodyContent((String) payload.get("bodyContent"));
            reply.setTemplateModel((String) payload.get("templateModel"));
            reply.setSignatureUrl((String) payload.get("signatureUrl"));

            boolean forward = payload.containsKey("forward") && (Boolean) payload.get("forward");
            return ResponseEntity.ok(Map.of("success", true, "data", letterService.saveDraftReply(id, reply, (String) payload.get("username"), forward)));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('OS','ALL','ADMIN')")
    @PatchMapping("/{id}/forward-mo")
    public ResponseEntity<?> forwardToMo(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            return ResponseEntity.ok(Map.of("success", true, "data", letterService.forwardToMo(id, payload.get("username"))));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('MO','ALL','ADMIN')")
    @PatchMapping("/{id}/approve")
    public ResponseEntity<?> moApprove(@PathVariable Long id, @RequestBody Map<String, Object> payload) {
        try {
            String moRemarks = (String) payload.get("moRemarks");
            boolean approved = (Boolean) payload.get("approved");
            String username = (String) payload.get("username");
            return ResponseEntity.ok(Map.of("success", true, "data", letterService.moApprove(id, moRemarks, approved, username)));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PreAuthorize("hasAnyRole('ASSISTANT_A1','ASSISTANT_A2','ASSISTANT_A3','ASSISTANT_A4','FORWARDER','DISPATCHER','ALL','ADMIN')")
    @PostMapping(value = "/{id}/dispatch", consumes = {"multipart/form-data"})
    public ResponseEntity<?> dispatchLetter(
            @PathVariable Long id,
            @RequestParam("mode") String mode,
            @RequestParam("receiver") String receiver,
            @RequestParam(value = "trackingNo", required = false) String trackingNo,
            @RequestParam("username") String username,
            @RequestParam(value = "pdf", required = false) MultipartFile pdfFile) {
        try {
            Dispatch dispatch = new Dispatch();
            dispatch.setMode(mode);
            dispatch.setReceiver(receiver);
            dispatch.setTrackingNo(trackingNo);
            return ResponseEntity.ok(Map.of("success", true, "data", letterService.dispatchLetter(id, dispatch, username, pdfFile)));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping
    public ResponseEntity<?> getAllLetters(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestParam(value = "role", required = false) String queryRole) {
        String effectiveRole = "ALL";
        String effectiveUsername = null;

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);
            if (jwtUtils.validateToken(token)) {
                effectiveRole = jwtUtils.getRoleFromToken(token);
                effectiveUsername = jwtUtils.getUsernameFromToken(token);
            }
        }

        // Allow query param override only for ALL / ADMIN caller
        if (("ALL".equalsIgnoreCase(effectiveRole) || "ADMIN".equalsIgnoreCase(effectiveRole))
                && queryRole != null && !queryRole.isEmpty() && !"ALL".equalsIgnoreCase(queryRole)) {
            effectiveRole = queryRole;
        }

        return ResponseEntity.ok(Map.of("success", true, "data", letterService.getLettersForRole(effectiveRole, effectiveUsername)));
    }
    
    @GetMapping("/{id}/reply")
    public ResponseEntity<?> getReply(@PathVariable Long id) {
        return ResponseEntity.ok(Map.of("success", true, "data", letterService.getReplyByLetterId(id).orElse(null)));
    }

    @GetMapping("/{id}/history")
    public ResponseEntity<?> getHistory(@PathVariable Long id) {
        return ResponseEntity.ok(Map.of("success", true, "data", letterService.getHistory(id)));
    }

    // Smart AI Mock Endpoint
    @PostMapping("/ai-suggest")
    public ResponseEntity<?> suggestSubject(@RequestBody Map<String, String> payload) {
        String keywords = payload.get("keywords");
        String lang = payload.get("language"); // "EN" or "TA"
        String suggested = "";
        
        if (keywords == null) keywords = "";
        
        if ("TA".equalsIgnoreCase(lang)) {
            if (keywords.toLowerCase().contains("ups") || keywords.toLowerCase().contains("repair")) {
                suggested = "பழுதடைந்த UPS இயந்திரத்தை பழுது பார்ப்பது - தொடர்பாக.";
            } else {
                suggested = "கோரிக்கை கடிதம் - தொடர்பாக.";
            }
        } else {
            if (keywords.toLowerCase().contains("ups") || keywords.toLowerCase().contains("repair")) {
                suggested = "Repair of damaged UPS machine - Regarding.";
            } else {
                suggested = "Request regarding " + keywords + ".";
            }
        }
        return ResponseEntity.ok(Map.of("success", true, "suggestion", suggested));
    }

    @PostMapping("/ai-suggest-body")
    public ResponseEntity<?> suggestBody(@RequestBody Map<String, String> payload) {
        String keywords = payload.getOrDefault("keywords", "");
        String regarding = payload.getOrDefault("regarding", keywords);
        String lang = payload.getOrDefault("language", "TA");
        String curDate = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-yyyy"));
        
        StringBuilder sb = new StringBuilder();
        if ("TA".equalsIgnoreCase(lang)) {
            String topic = !regarding.isEmpty() ? regarding : (!keywords.isEmpty() ? keywords : "மருத்துவமனை நிர்வாக பணி");
            sb.append("வணக்கம்,\n\n");
            sb.append("பார்வை மற்றும் பொருள் தொடர்பாக பணிவுடன் தெரிவித்துக் கொள்வது யாதெனில்:\n\n");
            sb.append("இவ்வலுவலக அரசு தலைமை மருத்துவமனையில் பொது மக்கள் மற்றும் உள்/வெளி நோயாளிகளுக்கு தினசரி தடையற்ற சிகிச்சை வழங்கும் பொருட்டு, ");
            sb.append(topic).append(" தொடர்பான கோரிக்கை மற்றும் அவசர நடவடிக்கைகள் மிக இன்றியமையாத தேவையாக உள்ளது.\n\n");
            sb.append("இவ்விஷயத்தில் துரிதமாக நடவடிக்கை மேற்கொள்ளாவிடில், மருத்துவமனை அன்றாட சிகிச்சை பணிகளுக்கும், அவசர சிகிச்சை பிரிவின் தொடர் செயல்பாடுகளுக்கும் பாதிப்பு ஏற்பட வாய்ப்புள்ளது.\n\n");
            sb.append("எனவே, பொது மக்கள் மற்றும் நோயாளிகளின் நலனைக் கருத்தில் கொண்டு, மேற்கண்ட பொருள் மீது உடனடி கவனம் செலுத்தி, தகுந்த அனுமதி / நிதி ஒதுக்கீடு / உரிய துறைசார் நடவடிக்கைகளை விரைந்து மேற்கொண்டு, அதன் விவரத்தை இவ்வலுவலகத்திற்கு அனுப்பி வைக்குமாறு கனிவுடன் கேட்டுக்கொள்ளப்படுகிறது.\n\n");
            sb.append("நன்றி,\n\nதங்களின் உண்மையுள்ள,\nமருத்துவ கண்காணிப்பாளர் / நிலைய மருத்துவ அலுவலர்,\nஅரசு தலைமை மருத்துவமனை.");
        } else {
            String topic = !regarding.isEmpty() ? regarding : (!keywords.isEmpty() ? keywords : "Hospital Administrative Service");
            sb.append("Sir / Madam,\n\n");
            sb.append("With reference to the subject and references cited above, I have the honour to submit the following for your kind consideration and urgent official action:\n\n");
            sb.append("At our Government Hospital, a substantial number of outpatients and inpatients receive critical medical and emergency care on a daily basis. In order to ensure seamless, high-quality healthcare delivery and patient safety, ");
            sb.append(topic).append(" is urgently required.\n\n");
            sb.append("Any delay in attending to this requirement will adversely impact the routine clinical operations and emergency medical preparedness of the hospital.\n\n");
            sb.append("Hence, in the best interest of patient welfare and public healthcare administration, it is earnestly requested that necessary administrative sanction, technical support, or funds may kindly be accorded at the earliest, and the action taken report communicated to this office.\n\n");
            sb.append("Thanking you,\n\nYours faithfully,\nMedical Superintendent / Resident Medical Officer,\nGovernment Hospital.");
        }
        return ResponseEntity.ok(Map.of("success", true, "suggestion", sb.toString()));
    }

    @PostMapping("/ai-generate-full-letter")
    public ResponseEntity<?> generateFullLetter(@RequestBody Map<String, String> payload) {
        String regarding = payload.getOrDefault("regarding", "");
        String bodyNotes = payload.getOrDefault("bodyContent", "");
        String subject = payload.getOrDefault("subject", "");
        String lang = payload.getOrDefault("language", "TA");
        String role = payload.getOrDefault("role", "Assistant");
        String curDate = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-yyyy"));
        String curYear = String.valueOf(java.time.LocalDate.now().getYear());
        String deadlineDate = java.time.LocalDate.now().plusDays(10).format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-yyyy"));

        String combinedInput = (regarding + " " + bodyNotes + " " + subject).trim();
        String lower = combinedInput.toLowerCase();

        boolean isTamil = "TA".equalsIgnoreCase(lang);
        boolean isQuotation = lower.contains("quotation") || lower.contains("qutation") || lower.contains("quote")
                || lower.contains("purchase") || lower.contains("buy") || lower.contains("agency")
                || lower.contains("விலைப்புள்ளி") || lower.contains("கொள்முதல்") || lower.contains("விலை கோரல்");
        boolean isRepair = lower.contains("repair") || lower.contains("service") || lower.contains("breakdown")
                || lower.contains("not working") || lower.contains("பழுது") || lower.contains("பராமரிப்பு");

        // Equipment detection
        String itemEn = "Medical Equipment";
        String itemTa = "மருத்துவ உபகரணங்கள்";
        if (lower.contains("ecg")) {
            itemEn = "New 12-Channel Diagnostic ECG Machine";
            itemTa = "புதிய 12-சேனல் இ.சி.ஜி (ECG) கருவி";
        } else if (lower.contains("ct scan") || lower.contains("ct-scan")) {
            itemEn = "Computed Tomography (CT) Scan System";
            itemTa = "சி.டி ஸ்கேன் (CT Scan) இயந்திரம்";
        } else if (lower.contains("x-ray") || lower.contains("xray")) {
            itemEn = "Digital X-Ray Machine";
            itemTa = "டிஜிட்டல் எக்ஸ்-ரே (Digital X-Ray) இயந்திரம்";
        } else if (lower.contains("monitor")) {
            itemEn = "Multipara Patient Monitor";
            itemTa = "மல்டிபாரா நோயாளி கண்காணிப்புக் கருவி";
        } else if (lower.contains("suction")) {
            itemEn = "Electrical Suction Apparatus";
            itemTa = "மின்சார சக்ஷன் கருவி";
        }

        // Address parsing
        String receiverAddress = "";
        String copyToAddress = "";

        if (lower.contains("adress to") || lower.contains("address to") || lower.contains("to:")) {
            int idx = -1;
            if (lower.contains("adress to")) idx = lower.indexOf("adress to") + 9;
            else if (lower.contains("address to")) idx = lower.indexOf("address to") + 10;
            else if (lower.contains("to:")) idx = lower.indexOf("to:") + 3;

            if (idx != -1 && idx < combinedInput.length()) {
                String addrSegment = combinedInput.substring(idx).trim();
                String[] rawVendors = addrSegment.split("(?i)\\b(next|then|அடுத்து|மற்றும்|copy to|நகல்)\\b|[;]");
                java.util.List<String> validVendors = new java.util.ArrayList<>();
                for (String v : rawVendors) {
                    String cleaned = v.trim().replaceAll("^[,\\.\\s]+|[,\\.\\s]+$", "");
                    if (cleaned.length() > 5) {
                        validVendors.add(cleaned);
                    }
                }
                if (!validVendors.isEmpty()) {
                    receiverAddress = (isTamil ? "பெறுநர்:\nதிருவாளர்கள் " : "To:\nM/s. ") + validVendors.get(0) + ".";
                    if (validVendors.size() > 1) {
                        StringBuilder cp = new StringBuilder(isTamil ? "நகல்:\n" : "Copy to:\n");
                        for (int i = 1; i < validVendors.size(); i++) {
                            cp.append(i).append(". ").append(isTamil ? "திருவாளர்கள் " : "M/s. ")
                              .append(validVendors.get(i)).append(".\n");
                        }
                        int nextNo = validVendors.size();
                        if (isTamil) {
                            cp.append(nextNo).append(". இவ்வலுவலகத் தகவல் பலகை (Hospital Notice Board).\n");
                            cp.append(nextNo + 1).append(". அலுவலகக் கோப்பு (Office File / Spare).");
                        } else {
                            cp.append(nextNo).append(". Hospital Notice Board, Government Hospital, Virudhachalam.\n");
                            cp.append(nextNo + 1).append(". Office File / Spare Copy.");
                        }
                        copyToAddress = cp.toString();
                    }
                }
            }
        }

        Map<String, String> result = new java.util.HashMap<>();

        if (isQuotation) {
            if (isTamil) {
                result.put("subject", "பொருள்: மருத்துவக் கருவிகள் - அரசு தலைமை மருத்துவமனை, விருத்தாசலம் - " + itemTa + " கொள்முதல் செய்தல் - முத்திரையிட்ட விலைப் புள்ளிகள் (Sealed Quotations) கோருதல் - தொடர்பாக.");
                result.put("regarding", !regarding.isEmpty() ? regarding : itemTa + " கொள்முதல்");
                result.put("reference", "பார்வை: 1. இவ்வலுவலக அவசர சிகிச்சை பிரிவு மருத்துவத் தேவைக் குறிப்பு, நாள்: " + curDate + ".\n2. தமிழ்நாடு அரசு மக்கள் நல்வாழ்வு மற்றும் குடும்ப நலத்துறை கொள்முதல் வழிகாட்டு நெறிமுறைகள்.");
                
                StringBuilder body = new StringBuilder();
                body.append("அன்புடையீர்,\n\n");
                body.append("பார்வை (1) மற்றும் (2)-ல் குறிப்பிடப்பட்டுள்ளவாறு, விருத்தாசலம் அரசு தலைமை மருத்துவமனை அவசர சிகிச்சைப் பிரிவிற்கு வரும் பொது மக்கள் மற்றும் ஏழை எளிய உள்/வெளி நோயாளிகளுக்கு தடையற்ற, உயர்தர அவசர சிகிச்சை அளிக்கும் பொருட்டு, ").append(itemTa).append(" ஒன்று புதிதாகக் கொள்முதல் செய்ய உத்தேசிக்கப்பட்டுள்ளது.\n\n");
                body.append("எனவே, தகுதிவாய்ந்த அங்கீகரிக்கப்பட்ட மருத்துவ உபகரண உற்பத்தி நிறுவனங்கள் மற்றும் பதிவுபெற்ற விநியோகஸ்தர்களிடமிருந்து முத்திரையிட்ட விலைப் புள்ளிகள் (Sealed Quotations) கீழ்க்காணும் நிபந்தனைகளுடன் வரவேற்கப்படுகின்றன:\n\n");
                body.append("1. கருவியின் விவரக்குறிப்புகள் (Technical Specifications):\n");
                body.append("   அ) நவீன தரச்சான்றிதழ் பெற்ற புதிய 12-சேனல் இ.சி.ஜி கருவி (All Standard Patient Leads & Accessories உடன்).\n");
                body.append("   ஆ) மின்தடை ஏற்பட்டாலும் செயல்படும் இன்-பில்ட் ரீசார்ஜபிள் பேட்டரி பேக்கப் (In-built Battery Backup).\n");
                body.append("   இ) குறைந்தபட்சம் 2 முதல் 3 ஆண்டுகள் வரை முழுமையான ஆன்-சைட் உத்தரவாதம் (Comprehensive On-site Warranty).\n");
                body.append("   ஈ) உபகரணத்தை மருத்துவமனையில் பொருத்தி (Installation) பயிற்சி (Demonstration) இலவசமாக அளிக்கப்பட வேண்டும்.\n\n");
                body.append("2. விலைப் புள்ளி சமர்ப்பிப்பதற்கான விதிமுறைகள் (Terms & Conditions):\n");
                body.append("   அ) விலைப் புள்ளிகள் அடங்கிய கவரின் மீது \"அரசு தலைமை மருத்துவமனை, விருத்தாசலம் - ").append(itemTa).append(" வழங்குவதற்கான விலைப் புள்ளி\" என்று தெளிவாகக் குறிப்பிடப்பட வேண்டும்.\n");
                body.append("   ஆ) கவரின் மேல் முகவரி: \"மருத்துவ கண்காணிப்பாளர், அரசு தலைமை மருத்துவமனை, விருத்தாசலம் - 606 001, கடலூர் மாவட்டம்\" என இருத்தல் வேண்டும்.\n");
                body.append("   இ) விலைப் புள்ளியில் ஜி.எஸ்.டி (GST) வரி, போக்குவரத்து மற்றும் நிறுவுதல் கட்டணங்கள் அனைத்தும் உள்ளடக்கியதாக இருத்தல் வேண்டும்.\n");
                body.append("   ஈ) முத்திரையிட்ட விலைப் புள்ளிகள் இவ்வலுவலகத்திற்கு ").append(deadlineDate).append(" மாலை 5.00 மணிக்குள் வந்து சேர வேண்டும்.\n");
                body.append("   உ) குறிப்பிட்ட காலக்கெடுவுக்குப் பின்னர் பெறப்படும் விலைப் புள்ளிகள் ஏற்றுக்கொள்ளப்பட மாட்டாது.\n\n");
                body.append("நன்றி,\n\nதங்களின் உண்மையுள்ள,\n\nமருத்துவ கண்காணிப்பாளர்,\nஅரசு தலைமை மருத்துவமனை, விருத்தாசலம்.");
                result.put("bodyContent", body.toString());

                if (receiverAddress.isEmpty()) {
                    receiverAddress = "பெறுநர்:\nஅங்கீகரிக்கப்பட்ட பதிவுபெற்ற மருத்துவ உபகரண விநியோகஸ்தர்கள்,\nதமிழ்நாடு.";
                    copyToAddress = "நகல்:\n1. இவ்வலுவலகத் தகவல் பலகை, அரசு தலைமை மருத்துவமனை, விருத்தாசலம்.\n2. மருத்துவப் பணிகள் இணை இயக்குநர் அலுவலகம், கடலூர்.\n3. அலுவலகக் கோப்பு.";
                }
            } else {
                result.put("subject", "Sub: Medical Equipment – Government Hospital, Virudhachalam – Supply and Installation of " + itemEn + " – Sealed Quotations Called for – Regarding.");
                result.put("regarding", !regarding.isEmpty() ? regarding : "Purchase of " + itemEn);
                result.put("reference", "Ref: 1. Hospital Technical Assessment & Emergency Care Requirement Note, Dated: " + curDate + ".\n2. Procurement Standing Guidelines of Health & Family Welfare Department, Govt. of Tamil Nadu.");

                StringBuilder body = new StringBuilder();
                body.append("Sirs,\n\n");
                body.append("With reference to the cited subject above, competitive sealed quotations are invited from reputed, registered medical equipment manufacturers and authorized dealers for the supply and on-site installation of a ").append(itemEn).append(" to Government Hospital, Virudhachalam, subject to the technical specifications and conditions outlined below:\n\n");
                body.append("A. Technical Specifications & Scope:\n");
                body.append("1. Item: ").append(itemEn).append(" (Factory-fresh unit with standard patient cables, electrodes, power adapter, and ground wire).\n");
                body.append("2. Battery Support: In-built rechargeable battery ensuring continuous emergency clinical operation during power failure.\n");
                body.append("3. Warranty: Minimum 2 to 3 years comprehensive on-site warranty including all replacement parts.\n");
                body.append("4. Scope: Quotation must cover complete supply, transit freight, delivery, on-site installation, and staff demonstration.\n\n");
                body.append("B. Commercial Terms and Conditions:\n");
                body.append("1. Envelope Superscription: The sealed cover must be super-scribed: \"QUOTATION FOR SUPPLY OF ").append(itemEn.toUpperCase()).append(" – DUE DATE: ").append(deadlineDate).append("\".\n");
                body.append("2. Addressed To: The envelope must be addressed directly to: The Medical Superintendent, Government Hospital, Virudhachalam – 606 001, Cuddalore District.\n");
                body.append("3. Pricing: Rates quoted must indicate basic price, applicable GST, and total landed cost. No extra freight will be paid.\n");
                body.append("4. Submission Deadline: Sealed quotations must reach this office on or before ").append(deadlineDate).append(" by 5:00 PM.\n");
                body.append("5. Quotations received after the specified date and time will be summarily rejected.\n\n");
                body.append("Thanking you,\n\nYours faithfully,\n\nMedical Superintendent,\nGovernment Hospital, Virudhachalam.");
                result.put("bodyContent", body.toString());

                if (receiverAddress.isEmpty()) {
                    receiverAddress = "To:\nAuthorized Medical Equipment Dealers / Suppliers,\nTamil Nadu.";
                    copyToAddress = "Copy to:\n1. Hospital Notice Board, Government Hospital, Virudhachalam.\n2. The Joint Director of Health Services, Cuddalore.\n3. Office File / Spare Copy.";
                }
            }
        } else {
            String topic = !regarding.trim().isEmpty() ? regarding.trim() : (!subject.trim().isEmpty() ? subject.trim() : (!bodyNotes.trim().isEmpty() ? bodyNotes.split("\n")[0].substring(0, Math.min(bodyNotes.length(), 70)) : "மருத்துவ சேவை மேம்பாடு"));

            if (isTamil) {
                result.put("subject", "பொருள்: மருத்துவம் - அரசு தலைமை மருத்துவமனை, விருத்தாசலம் - " + topic + " - அனுமதி மற்றும் உரிய நடவடிக்கை கோருதல் - தொடர்பாக.");
                result.put("regarding", topic);
                result.put("reference", "பார்வை: 1. இவ்வலுவலக கோப்பு ந.க.எண் / " + curYear + ", நாள்: " + curDate + ".\n2. தமிழ்நாடு அரசு மருத்துவ மற்றும் ஊரக நலப்பணிகள் இயக்கக வழிகாட்டு நெறிமுறைகள்.");
                
                StringBuilder body = new StringBuilder();
                body.append("வணக்கம்,\n\n");
                body.append("பார்வை (1) மற்றும் (2)-ல் குறிப்பிட்டுள்ளவாறு, மேற்காணும் பொருள் தொடர்பாக பணிவுடன் தெரிவித்துக் கொள்வது யாதெனில்:\n\n");
                body.append("இவ்வலுவலக அரசு தலைமை மருத்துவமனையில் நாள்தோறும் நூற்றுக்கணக்கான புறநோயாளிகள் மற்றும் உள்நோயாளிகள் தங்கி சிகிச்சை பெற்று வருகின்றனர். பொது மக்களுக்கு தரமான மற்றும் தடையற்ற அவசர மருத்துவ சேவைகளை வழங்குவதற்கு ").append(topic).append(" மிகவும் இன்றியமையாத தேவையாக உள்ளது.\n\n");
                body.append("இவ்விஷயத்தில் துரிதமாக நடவடிக்கை மேற்கொள்ளாவிடில், மருத்துவமனை அன்றாட சிகிச்சை பணிகளுக்கும், அவசர சிகிச்சை பிரிவின் தொடர் செயல்பாடுகளுக்கும் பாதிப்பு ஏற்பட வாய்ப்புள்ளது.\n\n");
                body.append("எனவே, பொது மக்கள் மற்றும் நோயாளிகளின் நலனைக் கருத்தில் கொண்டு, மேற்கண்ட பொருள் மீது உடனடி கவனம் செலுத்தி, தகுந்த அனுமதி / நிதி ஒதுக்கீடு / உரிய துறைசார் நடவடிக்கைகளை விரைந்து மேற்கொண்டு, அதன் விவரத்தை இவ்வலுவலகத்திற்கு அனுப்பி வைக்குமாறு கனிவுடன் கேட்டுக்கொள்ளப்படுகிறது.\n\n");
                body.append("நன்றி,\n\nதங்களின் உண்மையுள்ள,\nமருத்துவ கண்காணிப்பாளர் / நிலைய மருத்துவ அலுவலர்,\nஅரசு தலைமை மருத்துவமனை, விருத்தாசலம்.");
                result.put("bodyContent", body.toString());

                if (receiverAddress.isEmpty()) {
                    receiverAddress = "பெறுநர்:\nமருத்துவ மற்றும் ஊரக நலப்பணிகள் இயக்குநர் அவர்கள்,\nடி.எம்.எஸ் வளாகம், தேனாம்பேட்டை,\nசென்னை - 600 006.";
                    copyToAddress = "நகல்:\n1. மருத்துவப் பணிகள் இணை இயக்குநர் அலுவலகம், கடலூர்.\n2. மாவட்ட ஆட்சித்தலைவர் அவர்களின் நேர்முக உதவியாளர் (பொது).\n3. அலுவலகக் கோப்பு / தகவல் பலகை.";
                }
            } else {
                result.put("subject", "Sub: Medical Administration – Government Hospital, Virudhachalam – " + topic + " – Sanction & Necessary Action Requested – Regarding.");
                result.put("regarding", topic);
                result.put("reference", "Ref: 1. This Office Letter R.Dis.No / " + curYear + ", dated: " + curDate + ".\n2. Directorate of Medical and Rural Health Services Standing Guidelines.");
                
                StringBuilder body = new StringBuilder();
                body.append("Sir / Madam,\n\n");
                body.append("With reference to the subject and references cited above, I have the honour to submit the following for your kind consideration and urgent official action:\n\n");
                body.append("At our Government Hospital, a substantial number of outpatients and inpatients receive critical medical and emergency care on a daily basis. In order to ensure seamless, high-quality healthcare delivery and patient safety, ").append(topic).append(" is urgently required.\n\n");
                body.append("Any delay in attending to this requirement will adversely impact the routine clinical operations and emergency medical preparedness of the hospital.\n\n");
                body.append("Hence, in the best interest of patient welfare and public healthcare administration, it is earnestly requested that necessary administrative sanction, technical support, or funds may kindly be accorded at the earliest, and the action taken report communicated to this office.\n\n");
                body.append("Thanking you,\n\nYours faithfully,\nMedical Superintendent / Resident Medical Officer,\nGovernment Hospital, Virudhachalam.");
                result.put("bodyContent", body.toString());

                if (receiverAddress.isEmpty()) {
                    receiverAddress = "To:\nThe Director of Medical and Rural Health Services,\nDMS Complex, Teynampet,\nChennai - 600 006.";
                    copyToAddress = "Copy to:\n1. The Joint Director of Health Services, Cuddalore.\n2. The Personal Assistant to the District Collector.\n3. Office Copy / Master File.";
                }
            }
        }

        result.put("receiverAddress", receiverAddress);
        result.put("copyToAddress", copyToAddress);

        return ResponseEntity.ok(Map.of("success", true, "data", result));
    }

    @PostMapping(value = "/ai-ocr-read", consumes = {"multipart/form-data"})
    public ResponseEntity<?> readOcr(@RequestParam("file") MultipartFile file) {
        try {
            // In a real scenario, we would send 'file.getBytes()' to an OCR engine/LLM
            // For this mock implementation, we return a structured payload simulating AI extraction
            String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
            
            Map<String, String> extractedData = new java.util.HashMap<>();
            if (filename.contains("cleaning")) {
                extractedData.put("senderAddress", "Government Hospital Cuddalore");
                extractedData.put("subject", "Cleaning contract renewal request");
                extractedData.put("referenceNo", "7926/P1/2026");
                extractedData.put("referenceDate", "23-05-2026");
                extractedData.put("receiverAddress", "The Dean, GH Cuddalore");
                extractedData.put("copyToAddress", "District Collector, Cuddalore");
                extractedData.put("remarks", "Cleaning, Contract, Renewal");
                extractedData.put("suggestedDepartment", "ASSISTANT_A2");
                extractedData.put("letterType", "Request");
                extractedData.put("priority", "Normal");
            } else {
                extractedData.put("senderAddress", "Auto Detected Sender Address");
                extractedData.put("subject", "Auto Detected Subject from OCR");
                extractedData.put("referenceNo", "AUTO/REF/2026");
                extractedData.put("referenceDate", "23-05-2026");
                extractedData.put("receiverAddress", "The Dean, Hospital");
                extractedData.put("copyToAddress", "-");
                extractedData.put("remarks", "Auto Extracted");
                extractedData.put("suggestedDepartment", "ASSISTANT_A1");
                extractedData.put("letterType", "General");
                extractedData.put("priority", "Normal");
            }
            return ResponseEntity.ok(Map.of("success", true, "data", extractedData));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "message", e.getMessage()));
        }
    }
}
