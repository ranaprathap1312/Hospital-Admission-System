package com.example.demo.repository;

import com.example.demo.entity.OldInpatientRecord;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface OldInpatientRecordRepository extends JpaRepository<OldInpatientRecord, Long> {

    long countByRecordType(String recordType);

    @Modifying
    @Query("DELETE FROM OldInpatientRecord r WHERE UPPER(r.recordType) = UPPER(:recordType)")
    int deleteAllByRecordType(@Param("recordType") String recordType);

    Page<OldInpatientRecord> findByRecordTypeOrderByIdDesc(String recordType, Pageable pageable);

    Page<OldInpatientRecord> findAllByOrderByIdDesc(Pageable pageable);

    @Query("SELECT r FROM OldInpatientRecord r WHERE " +
           "(TRIM(COALESCE(r.ipNumber, '')) <> '' OR TRIM(COALESCE(r.patientName, '')) <> '') AND " +
           "(:recordType IS NULL OR :recordType = '' OR :recordType = 'ALL' OR UPPER(r.recordType) = UPPER(:recordType)) AND " +
           "(:year IS NULL OR :year = '' OR " +
           "COALESCE(r.ipYear, '') = :year OR " +
           "LOWER(COALESCE(r.admissionDate, '')) LIKE LOWER(CONCAT('%', :year, '%')) OR " +
           "LOWER(COALESCE(r.admissionDate, '')) LIKE LOWER(CONCAT('%-', SUBSTRING(:year, 3, 2))) OR " +
           "LOWER(COALESCE(r.dischargeDate, '')) LIKE LOWER(CONCAT('%', :year, '%')) OR " +
           "LOWER(COALESCE(r.rawRowJson, '')) LIKE LOWER(CONCAT('%', :year, '%'))) AND " +
           "(:ipNo IS NULL OR :ipNo = '' OR " +
           "LOWER(COALESCE(r.ipNumber, '')) LIKE LOWER(CONCAT('%', :ipNo, '%')) OR " +
           "LOWER(COALESCE(r.rawRowJson, '')) LIKE LOWER(CONCAT('%', :ipNo, '%'))) AND " +
           "(:q IS NULL OR :q = '' OR " +
           "LOWER(COALESCE(r.ipNumber, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.patientName, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.mobileNumber, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.wardName, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.diagnosis, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.address, '')) LIKE LOWER(CONCAT('%', :q, '%')) OR " +
           "LOWER(COALESCE(r.rawRowJson, '')) LIKE LOWER(CONCAT('%', :q, '%'))) " +
           "ORDER BY r.id DESC")
    Page<OldInpatientRecord> searchRecords(
            @Param("recordType") String recordType,
            @Param("year") String year,
            @Param("ipNo") String ipNo,
            @Param("q") String q,
            Pageable pageable);
}
