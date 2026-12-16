package com.example.demo.security;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    @Autowired
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(csrf -> csrf.disable())
            .headers(headers -> headers.frameOptions(frameOptions -> frameOptions.sameOrigin()))
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/bills/clear-all", "/api/bills/clear-all/**").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/accounts/admin/purge-all-transactions").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/admin/user-login-details", "/api/admin/user-login-details/**").hasAnyRole("SUPER_ADMIN", "ADMIN")
                .requestMatchers(
                    "/",
                    "/health",
                    "/api/auth/**",
                    "/api/*/login",
                    "/api/*/*/login",
                    "/api/*/register",
                    "/api/*/*/register",
                    "/api/*/generate-otp",
                    "/api/*/verify-otp",
                    "/api/admin/official/**",
                    "/uploads/**",
                    "/api/form16/**",
                    "/api/accounts",
                    "/api/accounts/*",
                    "/api/accounts/**",
                    "/api/accounts-access/**",
                    "/api/assistant-access/**",
                    "/api/assistant-bills/**",
                    "/api/assistant-tables/**",
                    "/api/assistant-db/**",
                    "/api/bill-register-access/**",
                    "/api/bill-section/**",
                    "/api/bill-section-officer/**",
                    "/api/bills",
                    "/api/bills/*",
                    "/api/bills/**",
                    "/api/deleted-bills",
                    "/api/deleted-bills/*",
                    "/api/deleted-bills/**",
                    "/api/companies",
                    "/api/companies/*",
                    "/api/companies/**",
                    "/api/patients/**",
                    "/api/letters/**",
                    "/api/manual-edit-control/**",
                    "/api/record-room/**",
                    "/api/record-room-inventory",
                    "/api/record-room-inventory/**",
                    "/api/cmchis-salary",
                    "/api/cmchis-salary/**",
                    "/api/records/**",
                    "/api/stock-items/**",
                    "/api/stock-officer-access/**",
                    "/api/stock-officer-bills/**",
                    "/api/stock-received-access/**",
                    "/api/stock-transactions/**",
                    "/api/tenders/**",
                    "/api/paid-bills/**",
                    "/api/old-inpatients/**",
                    "/api/discharge/**",
                    "/api/upload/**",
                    "/api/diet/**",
                    "/api/server-time",
                    "/error"
                ).permitAll()
                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(Arrays.asList("*"));
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList("*"));
        configuration.setAllowCredentials(true);
        
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
