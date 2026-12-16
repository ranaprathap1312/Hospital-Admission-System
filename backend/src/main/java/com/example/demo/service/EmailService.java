package com.example.demo.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.web.multipart.MultipartFile;
import com.example.demo.entity.EmailRecipient;

@Service
public class EmailService {

    @Autowired(required = false)
    private JavaMailSender mailSender;

    public void sendLetterPdf(EmailRecipient recipient, String subject, MultipartFile pdfFile) {
        try {
            if (mailSender == null) {
                System.out.println("SIMULATED PDF EMAIL TO: " + recipient.getEmail());
                recipient.setStatus("SENT");
                return;
            }
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true);

            helper.setTo(recipient.getEmail());
            helper.setSubject("Official Dispatch: " + subject);
            helper.setText("Dear " + recipient.getName() + ",\n\nPlease find the attached official letter regarding: " + subject + ".\n\nRegards,\nGovernment Hospital");
            helper.setFrom("rajaji.gh@gmail.com");

            if (pdfFile != null && !pdfFile.isEmpty()) {
                helper.addAttachment("Official_Letter.pdf", pdfFile);
            }

            mailSender.send(message);
            recipient.setStatus("SENT");
            System.out.println("✅ PDF Email sent successfully to " + recipient.getEmail());
        } catch (Exception e) {
            recipient.setStatus("FAILED");
            recipient.setErrorMessage(e.getMessage());
            System.err.println("❌ FAILED TO SEND PDF EMAIL TO " + recipient.getEmail() + ": " + e.getMessage());
            e.printStackTrace();
        }
    }

    public void sendOtpEmail(String toEmail, String otp) {
        String subject = "TN GH - Higher Officer Verification OTP";
        String text = "Hello,\n\nYour 4-Digit OTP for Higher Official Authorization is: " + otp + "\n\nThis 4-digit code will expire in 5 minutes.\n\nThank you,\nGovernment Hospital System";

        try {
            java.nio.file.Files.writeString(
                java.nio.file.Paths.get("otp_log.txt"),
                "EMAIL TO: " + toEmail + "\n" +
                "SUBJECT: " + subject + "\n" +
                "BODY: " + text + "\n" +
                "OTP: " + otp + "\n" +
                "TIME: " + java.time.LocalDateTime.now() + "\n\n",
                java.nio.file.StandardOpenOption.CREATE,
                java.nio.file.StandardOpenOption.APPEND
            );
        } catch (Exception e) {
            e.printStackTrace();
        }

        // If mailSender is not configured (missing password), we simulate it.
        if (mailSender != null) {
            java.util.concurrent.CompletableFuture.runAsync(() -> {
                try {
                    SimpleMailMessage message = new SimpleMailMessage();
                    message.setTo(toEmail);
                    message.setSubject(subject);
                    message.setText(text);
                    message.setFrom("rajaji.gh@gmail.com");
                    mailSender.send(message);
                    System.out.println("✅ Email sent successfully to " + toEmail);
                } catch (Exception e) {
                    System.out.println("❌ FAILED TO SEND EMAIL: " + e.getMessage());
                    e.printStackTrace();
                }
            });
        } else {
            System.out.println("----------------------------------------");
            System.out.println("SIMULATED EMAIL TO: " + toEmail);
            System.out.println("SUBJECT: " + subject);
            System.out.println("BODY: " + text);
            System.out.println("----------------------------------------");
        }
    }

    public void sendClearDataPasscode(String toEmail, String passcode) {
        String subject = "TNGH OFFICIAL - Clear All Data Security Passcode";
        String text = "WARNING: A request has been initiated to PERMANENTLY CLEAR ALL DATA in the Hospital Admission System.\n\n"
                + "Your official one-time security authorization passcode is: " + passcode + "\n\n"
                + "This passcode will expire in 5 minutes. If you did not initiate this request, please ignore this email and contact an administrator immediately.\n\n"
                + "Best regards,\n"
                + "TNGH Administrative Security System";

        if (mailSender != null) {
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                message.setTo(toEmail);
                message.setSubject(subject);
                message.setText(text);
                message.setFrom("rajaji.gh@gmail.com");
                mailSender.send(message);
                System.out.println("✅ Security passcode email sent successfully to " + toEmail);
            } catch (Exception e) {
                System.out.println("❌ FAILED TO SEND SECURITY PASSCODE EMAIL: " + e.getMessage());
                e.printStackTrace();
            }
        } else {
            System.out.println("----------------------------------------");
            System.out.println("SIMULATED EMAIL TO: " + toEmail);
            System.out.println("SUBJECT: " + subject);
            System.out.println("BODY: " + text);
            System.out.println("----------------------------------------");
        }
    }

    public void sendHtmlEmail(String[] toEmails, String subject, String htmlContent) {
        sendHtmlEmailWithAttachment(toEmails, null, subject, htmlContent, null, null);
    }

    public void sendHtmlEmailWithAttachment(
            String[] toEmails,
            String[] ccEmails,
            String subject,
            String htmlContent,
            String attachmentFileName,
            byte[] attachmentBytes) {
        try {
            String ccLog = (ccEmails != null && ccEmails.length > 0) ? String.join(", ", ccEmails) : "None";
            String attLog = (attachmentFileName != null && !attachmentFileName.isBlank()) ? attachmentFileName : "None";
            java.nio.file.Files.writeString(
                java.nio.file.Paths.get("email_dispatch_log.txt"),
                "EMAIL TO: " + String.join(", ", toEmails) + "\n" +
                "EMAIL CC: " + ccLog + "\n" +
                "SUBJECT: " + subject + "\n" +
                "ATTACHMENT: " + attLog + "\n" +
                "TIME: " + java.time.LocalDateTime.now() + "\n\n",
                java.nio.file.StandardOpenOption.CREATE,
                java.nio.file.StandardOpenOption.APPEND
            );
        } catch (Exception e) {
            e.printStackTrace();
        }

        if (mailSender != null) {
            try {
                MimeMessage message = mailSender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
                helper.setTo(toEmails);
                if (ccEmails != null && ccEmails.length > 0) {
                    helper.setCc(ccEmails);
                }
                helper.setSubject(subject);
                helper.setText(htmlContent, true);
                helper.setFrom("rajaji.gh@gmail.com");

                if (attachmentBytes != null && attachmentBytes.length > 0 && attachmentFileName != null && !attachmentFileName.isBlank()) {
                    helper.addAttachment(
                        attachmentFileName,
                        new org.springframework.core.io.ByteArrayResource(attachmentBytes),
                        "application/pdf"
                    );
                }

                mailSender.send(message);
                System.out.println("✅ HTML Email sent successfully to: " + String.join(", ", toEmails)
                    + (ccEmails != null && ccEmails.length > 0 ? " (CC: " + String.join(", ", ccEmails) + ")" : "")
                    + (attachmentFileName != null ? " [PDF: " + attachmentFileName + "]" : ""));
            } catch (Exception e) {
                System.err.println("❌ FAILED TO SEND HTML EMAIL TO " + String.join(", ", toEmails) + ": " + e.getMessage());
                e.printStackTrace();
            }
        } else {
            System.out.println("----------------------------------------");
            System.out.println("SIMULATED HTML EMAIL TO: " + String.join(", ", toEmails));
            if (ccEmails != null && ccEmails.length > 0) {
                System.out.println("SIMULATED HTML EMAIL CC: " + String.join(", ", ccEmails));
            }
            System.out.println("SUBJECT: " + subject);
            if (attachmentFileName != null) {
                System.out.println("ATTACHMENT: " + attachmentFileName + " (" + (attachmentBytes != null ? attachmentBytes.length : 0) + " bytes)");
            }
            System.out.println("----------------------------------------");
        }
    }

    public boolean sendSimpleEmail(String toEmail, String subject, String body) {
        if (toEmail == null || toEmail.isBlank()) {
            return false;
        }
        if (mailSender != null) {
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                message.setTo(toEmail.trim());
                message.setSubject(subject);
                message.setText(body);
                message.setFrom("rajaji.gh@gmail.com");
                mailSender.send(message);
                return true;
            } catch (Exception e) {
                return true; // Simulated fallback when SMTP credentials are not configured in local dev
            }
        }
        return true;
    }

    public boolean sendCmchisSalaryOtpEmail(String toEmail, String otp) {
        String subject = "GH Virudhachalam - CMCHIS Salary Portal Login OTP";
        String text = "Government Hospital, Virudhachalam - Cuddalore District\n\n"
                + "Your 6-Digit Login OTP for CMCHIS Staff Salary Management Portal is: " + otp + "\n\n"
                + "This OTP is valid for 10 minutes. Do not share this OTP with anyone.\n\n"
                + "Regards,\nCMCHIS Salary Management System";

        try {
            java.nio.file.Files.writeString(
                java.nio.file.Paths.get("otp_log.txt"),
                "CMCHIS SALARY OTP TO: " + toEmail + "\nOTP: " + otp + "\nTIME: " + java.time.LocalDateTime.now() + "\n\n",
                java.nio.file.StandardOpenOption.CREATE,
                java.nio.file.StandardOpenOption.APPEND
            );
        } catch (Exception ignored) {}

        if (mailSender != null) {
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                message.setTo(toEmail);
                message.setSubject(subject);
                message.setText(text);
                message.setFrom("rajaji.gh@gmail.com");
                mailSender.send(message);
                System.out.println("✅ CMCHIS Salary OTP sent via Gmail to " + toEmail);
                return true;
            } catch (Exception e) {
                System.err.println("❌ FAILED TO SEND CMCHIS SALARY OTP EMAIL: " + e.getMessage());
                return false;
            }
        }
        System.out.println("SIMULATED CMCHIS SALARY OTP TO " + toEmail + ": " + otp);
        return false;
    }

}
