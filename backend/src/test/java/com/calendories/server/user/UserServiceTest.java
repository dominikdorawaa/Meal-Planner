package com.calendories.server.user;

import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.userdetails.UsernameNotFoundException;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class UserServiceTest {

    private static final String EMAIL = "cook@example.com";

    private final UserRepository userRepository = mock(UserRepository.class);
    private final UserService userService = new UserService(userRepository);

    private User user() {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(EMAIL);
        return user;
    }

    @Test
    void returnsSignedInUser() {
        User user = user();
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));

        assertThat(userService.requireUser(EMAIL)).isSameAs(user);
        assertThat(userService.findUserId(EMAIL)).isEqualTo(user.getId());
    }

    @Test
    void requiresAuthentication() {
        assertThatThrownBy(() -> userService.requireUser(null))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        assertThat(userService.findUserId(null)).isNull();
    }

    @Test
    void rejectsUnknownUser() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> userService.requireUser(EMAIL)).isInstanceOf(UsernameNotFoundException.class);
        assertThat(userService.findUserId(EMAIL)).isNull();
    }
}
