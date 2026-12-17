package com.example.demo.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "old_inpatient_records", indexes = {
        @Index(name = "idx_old_ip_record_type", columnList = "recordType"),
        @Index(name = "idx_old_ip_number", columnList = "inpatient_number"),
        @Index(name = "idx_old_ip_patient_name", columnList = "patient_name")
})
public class OldInpatientRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 40)
    private String recordType; // MASTER or DISCHARGE

    @Column(name = "inpatient_number", length = 120)
    private String ipNumber;

    @Column(name = "ip_year", length = 10)
    private String ipYear;

    @Column(name = "patient_name", length = 255)
    private String patientName;

    @Column(name = "ward_name", length = 160)
    private String wardName;

    @Column(name = "discharge_status", length = 120)
    private String dischargeStatus;

    @Column(name = "medico_legal_status", length = 120)
    private String medicoLegalStatus;

    @Column(name = "discharge_date", length = 100)
    private String dischargeDate;

    @Column(name = "case_sheet_status", length = 120)
    private String caseSheetStatus;

    @Column(name = "death_status", length = 120)
    private String deathStatus;

    @Column(name = "inpatient_id", length = 120)
    private String inpatientId;

    @Column(name = "outpatient_number", length = 120)
    private String opNumber;

    @Column(name = "admission_date", length = 100)
    private String admissionDate;

    @Column(name = "admission_time", length = 80)
    private String admissionTime;

    @Column(name = "medico_legal_number", length = 120)
    private String medicoLegalNumber;

    @Column(name = "accident_register_number", length = 120)
    private String accidentRegisterNumber;

    @Column(name = "mother_name", length = 255)
    private String motherName;

    @Column(name = "age", length = 50)
    private String age;

    @Column(name = "gender", length = 40)
    private String gender;

    @Column(name = "occupation", length = 160)
    private String occupation;

    @Column(name = "annual_income", length = 100)
    private String annualIncome;

    @Column(name = "care_of", length = 255)
    private String relationName;

    @Column(name = "street_name", length = 255)
    private String streetName;

    @Column(name = "village_name", length = 255)
    private String villageName;

    @Column(name = "taluk_name", length = 160)
    private String talukName;

    @Column(name = "district_name", length = 160)
    private String districtName;

    @Column(name = "residential_ward_name", length = 160)
    private String residentialWardName;

    @Column(name = "mobile_number", length = 80)
    private String mobileNumber;

    @Column(name = "aadhaar_number", length = 80)
    private String aadhaarNumber;

    @Column(length = 500)
    private String diagnosis;

    @Column(length = 500)
    private String address;

    @Column(length = 120)
    private String caseType;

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

    public String getIpYear() { return ipYear; }
    public void setIpYear(String ipYear) { this.ipYear = ipYear; }

    public String getPatientName() { return patientName; }
    public void setPatientName(String patientName) { this.patientName = patientName; }

    public String getWardName() { return wardName; }
    public void setWardName(String wardName) { this.wardName = wardName; }

    public String getDischargeStatus() { return dischargeStatus; }
    public void setDischargeStatus(String dischargeStatus) { this.dischargeStatus = dischargeStatus; }

    public String getMedicoLegalStatus() { return medicoLegalStatus; }
    public void setMedicoLegalStatus(String medicoLegalStatus) { this.medicoLegalStatus = medicoLegalStatus; }

    public String getDischargeDate() { return dischargeDate; }
    public void setDischargeDate(String dischargeDate) { this.dischargeDate = dischargeDate; }

    public String getCaseSheetStatus() { return caseSheetStatus; }
    public void setCaseSheetStatus(String caseSheetStatus) { this.caseSheetStatus = caseSheetStatus; }

    public String getDeathStatus() { return deathStatus; }
    public void setDeathStatus(String deathStatus) { this.deathStatus = deathStatus; }

    public String getInpatientId() { return inpatientId; }
    public void setInpatientId(String inpatientId) { this.inpatientId = inpatientId; }

    public String getOpNumber() { return opNumber; }
    public void setOpNumber(String opNumber) { this.opNumber = opNumber; }

    public String getAdmissionDate() { return admissionDate; }
    public void setAdmissionDate(String admissionDate) { this.admissionDate = admissionDate; }

    public String getAdmissionTime() { return admissionTime; }
    public void setAdmissionTime(String admissionTime) { this.admissionTime = admissionTime; }

    public String getMedicoLegalNumber() { return medicoLegalNumber; }
    public void setMedicoLegalNumber(String medicoLegalNumber) { this.medicoLegalNumber = medicoLegalNumber; }

    public String getAccidentRegisterNumber() { return accidentRegisterNumber; }
    public void setAccidentRegisterNumber(String accidentRegisterNumber) { this.accidentRegisterNumber = accidentRegisterNumber; }

    public String getMotherName() { return motherName; }
    public void setMotherName(String motherName) { this.motherName = motherName; }

    public String getAge() { return age; }
    public void setAge(String age) { this.age = age; }

    public String getGender() { return gender; }
    public void setGender(String gender) { this.gender = gender; }

    public String getOccupation() { return occupation; }
    public void setOccupation(String occupation) { this.occupation = occupation; }

    public String getAnnualIncome() { return annualIncome; }
    public void setAnnualIncome(String annualIncome) { this.annualIncome = annualIncome; }

    public String getRelationName() { return relationName; }
    public void setRelationName(String relationName) { this.relationName = relationName; }

    public String getStreetName() { return streetName; }
    public void setStreetName(String streetName) { this.streetName = streetName; }

    public String getVillageName() { return villageName; }
    public void setVillageName(String villageName) { this.villageName = villageName; }

    public String getTalukName() { return talukName; }
    public void setTalukName(String talukName) { this.talukName = talukName; }

    public String getDistrictName() { return districtName; }
    public void setDistrictName(String districtName) { this.districtName = districtName; }

    public String getResidentialWardName() { return residentialWardName; }
    public void setResidentialWardName(String residentialWardName) { this.residentialWardName = residentialWardName; }

    public String getMobileNumber() { return mobileNumber; }
    public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }

    public String getAadhaarNumber() { return aadhaarNumber; }
    public void setAadhaarNumber(String aadhaarNumber) { this.aadhaarNumber = aadhaarNumber; }

    public String getDiagnosis() { return diagnosis; }
    public void setDiagnosis(String diagnosis) { this.diagnosis = diagnosis; }

    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }

    public String getCaseType() { return caseType; }
    public void setCaseType(String caseType) { this.caseType = caseType; }

    public String getRemarks() { return remarks; }
    public void setRemarks(String remarks) { this.remarks = remarks; }

    public String getSourceFileName() { return sourceFileName; }
    public void setSourceFileName(String sourceFileName) { this.sourceFileName = sourceFileName; }

    public String getRawRowJson() { return rawRowJson; }
    public void setRawRowJson(String rawRowJson) { this.rawRowJson = rawRowJson; }

    public LocalDateTime getUploadedAt() { return uploadedAt; }
    public void setUploadedAt(LocalDateTime uploadedAt) { this.uploadedAt = uploadedAt; }
}
