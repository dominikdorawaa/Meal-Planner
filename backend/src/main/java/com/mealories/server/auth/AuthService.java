package com.mealories.server.auth;

import com.mealories.server.handler.ApiException;
import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "auth.email-taken");
        }

        User user = new User();
        user.setEmail(request.getEmail());
        user.setName(request.getName());
        user.setPasswordHash(passwordEncoder.encode(request.getPassword()));

        return issueSession(userRepository.save(user));
    }

    public AuthResponse login(LoginRequest request) {
        User user = userRepository.findByEmail(request.getEmail())
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "auth.invalid-credentials"));

        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "auth.invalid-credentials");
        }

        return issueSession(user);
    }

    public AuthResponse refresh(String email, String userId) {
        User user = userRepository.findByEmail(email)
                .filter(found -> found.getId().toString().equals(userId))
                .filter(found -> found.getClerkUserId() == null)
                .orElseThrow(() -> new AuthenticationCredentialsNotFoundException("Token does not match an existing user"));

        return issueSession(user);
    }

    public CurrentUserResponse currentUser(String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new AuthenticationCredentialsNotFoundException("Authenticated user no longer exists"));
        return new CurrentUserResponse(user.getId().toString(), user.getEmail(), user.getName(), user.getRole().name());
    }

    private AuthResponse issueSession(User user) {
        String token = jwtService.generateToken(user.getId(), user.getEmail());
        return new AuthResponse(token, user.getId().toString(), user.getEmail(), user.getName(), user.getRole().name());
    }
}
