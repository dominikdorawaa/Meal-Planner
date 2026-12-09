package com.mealories.server.filter;

import com.mealories.server.auth.ClerkAccountService;
import com.mealories.server.auth.ClerkTokenVerifier;
import com.mealories.server.user.User;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
@RequiredArgsConstructor
public class ClerkAuthFilter extends OncePerRequestFilter {

    private final ClerkTokenVerifier clerkTokenVerifier;
    private final ClerkAccountService clerkAccountService;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            clerkTokenVerifier.verify(authHeader.substring(7))
                    .flatMap(clerkAccountService::resolve)
                    .ifPresent(ClerkAuthFilter::authenticate);
        }

        filterChain.doFilter(request, response);
    }

    private static void authenticate(User user) {
        UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                user.getEmail(), null, List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
        authentication.setDetails(user.getId().toString());
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }
}
