package com.example.demo.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "old_inpatient_records", indexes = {
        @Index(name = "idx_old_ip_record_type", columnList = "recordType"),
        @Index(name = "idx_old_ip_number", columnList = "ipNumber"),
        @Index(name = "idx_old_ip_patient_name", columnList = "patientName")
})
public class OldInpatientRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 40)
    private String recordType; // MASTER or DISCHARGE

    @Column(length = 120)
    private String ipNumber;

    @Column(length = 255)
    private String patientName;

    @Column(length = 50)
    private String age;

    @Column(length = 40)
    private String gender;

    @Column(length = 255)
    private String relationName;

    @Column(length = 80)
    private String mobileNumber;

    @Column(length = 160)
    private String wardName;

    @Column(length = 100)
    private String admissionDate;

    @Column(length = 100)
    private String dischargeDate;

    @Column(length = 500)
    private String diagnosis;

    @Column(length = 500)
    private String address;

    @Column(length = 120)
    private String caseType;

    @Column(length = 120)
    private String opNumber;

    @Column(length = 500)
    private String remarks;

    @Column(length = 255)
    private String sourceFileName;

    @Column(columnDefinition = "TEXT")
    private String rawRowJson;

    private LocalDateTime uploadedAt = LocalDateTime.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getRecordType() { return recordType; }
    public void setRecordType(String recordType) { this.recordType = recordType; }

    public String getIpNumber() { return ipNumber; }
    public void setIpNumber(String ipNumber) { this.ipNumber = ipNumber; }

    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }

    public String getAge() { return age; }
    public void setAge(String age) { this.age = age; }

    public String getGender() { return gender; }
    public void setGender(String gender) { this.gender = gender; }

    public String getRelationName() { return relationName; }
    public void setRelationName(String relationName) { this.relationName = relationName; }

    public String getMobileNumber() { return mobileNumber; }
    public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }

    public String getWardName() { return wardName; }
    public void setWardName(String wardName) { this.wardName = wardName; }

    public String getAdmissionDate() { return admissionDate; }
    public void setAdmissionDate(String admissionDate) { this.admissionDate = admissionDate; }

    public String getDischargeDate() { return dischargeDate; }
    public void setDischargeDate(String dischargeDate) { this.dischargeDate = dischargeDate; }

    public String getDiagnosis() { return diagnosis; }
    public void setDiagnosis(String diagnosis) { this.diagnosis = diagnosis; }

    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }

    public String getCaseType() { return caseType; }
    public void setCaseType(String caseType) { this.caseType = caseType; }

    public String getOpNumber() { return opNumber; }
    public void setOpNumber(String opNumber) { this.opNumber = opNumber; }

    public String getRemarks() { return remarks; }
    public void setRemarks(String remarks) { this.remarks = remarks; }

    public String getSourceFileName() { return sourceFileName; }
    public void setSourceFileName(String sourceFileName) { this.sourceFileName = sourceFileName; }

    public String getRawRowJson() { return rawRowJson; }
    public void setRawRowJson(String rawRowJson) { this.rawRowJson = rawRowJson; }

    public LocalDateTime getUploadedAt() { return uploadedAt; }
    public void setUploadedAt(LocalDateTime uploadedAt) { this.uploadedAt = uploadedAt; }
}
