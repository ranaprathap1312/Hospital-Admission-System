package com.example.demo.service;

import com.example.demo.entity.NewBillDetail;

public class DuplicateInvoiceException extends RuntimeException {
    private final String companyCode;
    private final String invoiceNo;
    private final String location;
    private final String existingBillRegisterNo;

    public DuplicateInvoiceException(String message, String companyCode, String invoiceNo, String location, String existingBillRegisterNo) {
        super(message);
        this.companyCode = companyCode;
        this.invoiceNo = invoiceNo;
        this.location = location;
        this.existingBillRegisterNo = existingBillRegisterNo;
    }

    public DuplicateInvoiceException(String message, NewBillDetail existing, String location) {
        this(message,
             existing != null ? existing.getCompanyCode() : "",
             existing != null ? existing.getInvoiceNo() : "",
             location,
             existing != null ? existing.getBillRegisterNo() : "");
    }

    public String getCompanyCode() { return companyCode; }
    public String getInvoiceNo() { return invoiceNo; }
    public String getLocation() { return location; }
    public String getExistingBillRegisterNo() { return existingBillRegisterNo; }
}
