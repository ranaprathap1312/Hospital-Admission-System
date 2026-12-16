package com.example.demo.security;

/**
 * Independent Additional Admin Login helper (Username: ADMIN, Password: ADMIN).
 * Never modifies, deletes, or replaces any existing user records or password hashes.
 */
public final class AdditionalAdminAuthHelper {
    private AdditionalAdminAuthHelper() {}

    public static boolean isAdditionalAdmin(String username, String password) {
        if (username == null || password == null) {
            return false;
        }
        return "ADMIN".equalsIgnoreCase(username.trim()) && "ADMIN".equals(password.trim());
    }
}
