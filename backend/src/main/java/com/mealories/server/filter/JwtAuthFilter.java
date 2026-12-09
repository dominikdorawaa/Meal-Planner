package com.mealories.server.filter;

import com.mealories.server.auth.ClerkAccountService;
import com.mealories.server.auth.ClerkTokenVerifier;
import com.mealories.server.auth.JwtService;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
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
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final ClerkTokenVerifier clerkTokenVerifier;
    private final ClerkAccountService clerkAccountService;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);

            if (jwtService.isTokenValid(token)) {
                userRepository.findByEmail(jwtService.getEmail(token))
                        .filter(user -> user.getClerkUserId() == null)
                        .ifPresent(user -> authenticate(user, jwtService.getUserId(token)));
            } else {
                clerkTokenVerifier.verify(token)
                        .flatMap(clerkAccountService::resolve)
                        .ifPresent(user -> authenticate(user, user.getId().toString()));
            }
        }

        filterChain.doFilter(request, response);
    }

    private static void authenticate(User user, String userId) {
        UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                user.getEmail(), null, List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
        authentication.setDetails(userId);
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }
}
