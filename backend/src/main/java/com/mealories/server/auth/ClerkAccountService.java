package com.mealories.server.auth;

import com.mealories.server.user.User;
import com.mealories.server.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class ClerkAccountService {

    private final UserRepository userRepository;
    private final TransactionTemplate transactionTemplate;

    public Optional<User> resolve(ClerkIdentity identity) {
        Optional<User> linked = userRepository.findByClerkUserId(identity.userId());
        if (linked.isPresent()) {
            return linked;
        }
        if (!identity.emailVerified() || identity.email() == null || identity.email().isBlank()) {
            return Optional.empty();
        }
        try {
            return transactionTemplate.execute(status -> linkOrCreate(identity));
        } catch (DataIntegrityViolationException e) {
            return userRepository.findByClerkUserId(identity.userId());
        }
    }

    private Optional<User> linkOrCreate(ClerkIdentity identity) {
        List<User> matches = userRepository.findAllByEmailIgnoreCase(identity.email().trim());
        if (matches.size() > 1) {
            return Optional.empty();
        }
        if (matches.size() == 1) {
            User existing = matches.getFirst();
            if (existing.getClerkUserId() != null) {
                return Optional.empty();
            }
            existing.setClerkUserId(identity.userId());
            existing.setPasswordHash(null);
            return Optional.of(userRepository.saveAndFlush(existing));
        }
        User created = new User();
        created.setEmail(identity.email().trim());
        created.setClerkUserId(identity.userId());
        return Optional.of(userRepository.saveAndFlush(created));
    }
}
