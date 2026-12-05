package com.example.demo.repository;

import com.example.demo.entity.NewBillDetail;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.List;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

@Repository
public interface NewBillDetailRepository extends JpaRepository<NewBillDetail, Long> {
    Optional<NewBillDetail> findByBillRegisterNo(String billRegisterNo);

    Optional<NewBillDetail> findTopByOrderByIdDesc();

    org.springframework.data.domain.Page<NewBillDetail> findAll(org.springframework.data.domain.Pageable pageable);
    
    org.springframework.data.domain.Page<NewBillDetail> findAllByOrderByIdDesc(org.springframework.data.domain.Pageable pageable);
    
    org.springframework.data.domain.Page<NewBillDetail> findByBillStatusOrderByIdDesc(String billStatus, org.springframework.data.domain.Pageable pageable);
    
    org.springframework.data.domain.Page<NewBillDetail> findByBillStatusNotOrderByIdDesc(String billStatus, org.springframework.data.domain.Pageable pageable);

    List<NewBillDetail> findByBillStatusOrderByIdDesc(String billStatus);

    @Query("SELECT b FROM NewBillDetail b WHERE (b.route1Status IS NULL OR b.route1Status = 'PENDING') AND (b.billStatus = 'REGISTERING' OR b.billStatus IS NULL OR b.currentStage = 'BILLING_ENTRY' OR b.currentStage = 'REGISTERING' OR b.billStatus = 'PENDING' OR b.billStatus LIKE '%Billing Entry%') AND (b.billStatus NOT IN ('ROUTED_TO_OS', 'FORWARDED_TO_STOCK', 'FORWARDED_TO_RECORD_CLERK', 'FORWARDED_TO_DISTRIBUTE', 'FORWARDED_TO_JAO', 'PAID_CLOSED', 'CANCELLED')) ORDER BY b.id DESC")
    org.springframework.data.domain.Page<NewBillDetail> findRegisteringBills(org.springframework.data.domain.Pageable pageable);

    @Query("SELECT COUNT(b) > 0 FROM NewBillDetail b WHERE LOWER(b.invoiceNo) = LOWER(:invoiceNo) AND (LOWER(b.companyNameAndAddress) = LOWER(:companyName) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ',%')))")
    boolean existsByInvoiceNoAndCompanyNameAndAddress(@Param("invoiceNo") String invoiceNo, @Param("companyName") String companyNameAndAddress);

    @Query("SELECT COUNT(b) > 0 FROM NewBillDetail b WHERE LOWER(b.invoiceNo) = LOWER(:invoiceNo) AND (LOWER(b.companyNameAndAddress) = LOWER(:companyName) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ', %')) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ',%')))")
    boolean existsByInvoiceNoAndCompanyName(@Param("invoiceNo") String invoiceNo, @Param("companyName") String companyName);

    @Query("SELECT b FROM NewBillDetail b WHERE LOWER(b.invoiceNo) = LOWER(:invoiceNo) AND (LOWER(b.companyNameAndAddress) = LOWER(:companyName) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ', %')) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ',%')))")
    List<NewBillDetail> findByInvoiceNoAndCompanyName(@Param("invoiceNo") String invoiceNo, @Param("companyName") String companyName);

    List<NewBillDetail> findByInvoiceNoIgnoreCase(String invoiceNo);

    List<NewBillDetail> findByTargetStockOfficerIgnoreCaseAndBillStatusIgnoreCase(String targetStockOfficer, String billStatus);

    @Query("SELECT COUNT(b) > 0 FROM NewBillDetail b WHERE b.id != :id AND LOWER(b.invoiceNo) = LOWER(:invoiceNo) AND (LOWER(b.companyNameAndAddress) = LOWER(:companyName) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ', %')) OR LOWER(b.companyNameAndAddress) LIKE LOWER(CONCAT(:companyName, ',%')))")
    boolean existsByInvoiceNoAndCompanyNameAndIdNot(@Param("invoiceNo") String invoiceNo, @Param("companyName") String companyName, @Param("id") Long id);

    Optional<NewBillDetail> findByIdempotencyKey(String idempotencyKey);

    Optional<NewBillDetail> findByTransactionId(String transactionId);

    @Query("SELECT b FROM NewBillDetail b WHERE " +
           "COALESCE(b.isLiveDbMaster, true) = true AND " +
           "COALESCE(b.isDeleted, false) = false AND " +
           "COALESCE(b.isArchived, false) = false AND " +
           "COALESCE(b.isHistorical, false) = false AND " +
           "COALESCE(b.isHidden, false) = false AND " +
           "b.companyCode IS NOT NULL AND UPPER(TRIM(b.companyCode)) = UPPER(TRIM(:companyCode)) AND " +
           "b.invoiceNo IS NOT NULL AND UPPER(TRIM(b.invoiceNo)) = UPPER(TRIM(:invoiceNo)) " +
           "ORDER BY b.id DESC")
    List<NewBillDetail> findLiveDuplicatesByCompanyCodeAndInvoiceNo(@Param("companyCode") String companyCode, @Param("invoiceNo") String invoiceNo);
}
