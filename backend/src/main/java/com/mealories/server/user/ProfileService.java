package com.mealories.server.user;

import com.mealories.server.handler.ApiException;
import com.mealories.server.handler.InputChecks;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class ProfileService {

    static final String HEALTH_CONSENT_VERSION = "2026-12-09";
    static final String HEALTH_CONSENT_REQUIRED = "profile.health-consent-required";

    private final UserProfileRepository profileRepository;
    private final UserRepository userRepository;

    @Transactional
    public Optional<UserProfile> getProfileByEmail(String email) {
        return userRepository.findByEmail(email)
                .map(user -> profileRepository.findById(user.getId())
                        .orElseGet(() -> {
                            UserProfile defaultProfile = new UserProfile();
                            defaultProfile.setUser(user);
                            defaultProfile.setId(user.getId());
                            defaultProfile.setNewProfile(true);
                            return profileRepository.save(defaultProfile);
                        }));
    }

    @Transactional
    public UserProfile saveProfile(String email, UserProfile updatedProfile) {
        validate(updatedProfile);
        UserProfile existing = profileOf(requireUser(email));
        if (existing.getHealthConsentAt() == null && hasHealthData(updatedProfile)) {
            throw new ApiException(HttpStatus.CONFLICT, HEALTH_CONSENT_REQUIRED);
        }
        if (updatedProfile.getDisplayName() != null) {
            String d = updatedProfile.getDisplayName().trim();
            existing.setDisplayName(d.isEmpty() ? null : d);
        }
        if (updatedProfile.getGender() != null) existing.setGender(updatedProfile.getGender());
        if (updatedProfile.getAge() != null) existing.setAge(updatedProfile.getAge());
        if (updatedProfile.getWeight() != null) existing.setWeight(updatedProfile.getWeight());
        if (updatedProfile.getHeight() != null) existing.setHeight(updatedProfile.getHeight());
        if (updatedProfile.getTargetWeight() != null) existing.setTargetWeight(updatedProfile.getTargetWeight());
        if (updatedProfile.getLifestyleActivity() != null) existing.setLifestyleActivity(updatedProfile.getLifestyleActivity());
        if (updatedProfile.getExerciseActivity() != null) existing.setExerciseActivity(updatedProfile.getExerciseActivity());
        if (updatedProfile.getActivity() != null) existing.setActivity(updatedProfile.getActivity());
        if (updatedProfile.getGoal() != null) existing.setGoal(updatedProfile.getGoal());
        if (updatedProfile.getChangeSpeed() != null) existing.setChangeSpeed(updatedProfile.getChangeSpeed());
        if (updatedProfile.getIsManualMacros() != null) existing.setIsManualMacros(updatedProfile.getIsManualMacros());
        if (updatedProfile.getTargetKcal() != null) existing.setTargetKcal(updatedProfile.getTargetKcal());
        if (updatedProfile.getTargetProtein() != null) existing.setTargetProtein(updatedProfile.getTargetProtein());
        if (updatedProfile.getTargetFat() != null) existing.setTargetFat(updatedProfile.getTargetFat());
        if (updatedProfile.getTargetCarbs() != null) existing.setTargetCarbs(updatedProfile.getTargetCarbs());
        if (updatedProfile.getTargetProteinMin() != null) existing.setTargetProteinMin(updatedProfile.getTargetProteinMin());
        if (updatedProfile.getTargetProteinMax() != null) existing.setTargetProteinMax(updatedProfile.getTargetProteinMax());
        if (updatedProfile.getTargetFatMin() != null) existing.setTargetFatMin(updatedProfile.getTargetFatMin());
        if (updatedProfile.getTargetFatMax() != null) existing.setTargetFatMax(updatedProfile.getTargetFatMax());
        if (updatedProfile.getTargetCarbsMin() != null) existing.setTargetCarbsMin(updatedProfile.getTargetCarbsMin());
        if (updatedProfile.getTargetCarbsMax() != null) existing.setTargetCarbsMax(updatedProfile.getTargetCarbsMax());
        if (updatedProfile.getMealConfig() != null) existing.setMealConfig(updatedProfile.getMealConfig());
        if (updatedProfile.getVisibleMeals() != null) existing.setVisibleMeals(updatedProfile.getVisibleMeals());

        return profileRepository.save(existing);
    }

    @Transactional
    public UserProfile giveHealthConsent(String email) {
        UserProfile profile = profileOf(requireUser(email));
        profile.setHealthConsentAt(Instant.now());
        profile.setHealthConsentVersion(HEALTH_CONSENT_VERSION);
        return profileRepository.save(profile);
    }

    @Transactional
    public UserProfile withdrawHealthConsent(String email) {
        UserProfile profile = profileOf(requireUser(email));
        profile.setHealthConsentAt(null);
        profile.setHealthConsentVersion(null);
        profile.setGender(null);
        profile.setAge(null);
        profile.setWeight(null);
        profile.setHeight(null);
        profile.setTargetWeight(null);
        profile.setLifestyleActivity(null);
        profile.setExerciseActivity(null);
        profile.setActivity(null);
        profile.setGoal(null);
        profile.setChangeSpeed(null);
        profile.setIsManualMacros(false);
        profile.setTargetKcal(null);
        profile.setTargetProtein(null);
        profile.setTargetFat(null);
        profile.setTargetCarbs(null);
        profile.setTargetProteinMin(null);
        profile.setTargetProteinMax(null);
        profile.setTargetFatMin(null);
        profile.setTargetFatMax(null);
        profile.setTargetCarbsMin(null);
        profile.setTargetCarbsMax(null);
        return profileRepository.save(profile);
    }

    private User requireUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));
    }

    private UserProfile profileOf(User user) {
        return profileRepository.findLockedById(user.getId())
                .orElseGet(() -> {
                    UserProfile profile = new UserProfile();
                    profile.setUser(user);
                    profile.setId(user.getId());
                    profile.setNewProfile(true);
                    return profile;
                });
    }

    private static boolean hasHealthData(UserProfile profile) {
        return Stream.of(profile.getGender(), profile.getAge(), profile.getWeight(), profile.getHeight(),
                        profile.getTargetWeight(), profile.getLifestyleActivity(), profile.getExerciseActivity(),
                        profile.getActivity(), profile.getGoal(), profile.getChangeSpeed())
                .anyMatch(Objects::nonNull);
    }

    private static void validate(UserProfile profile) {
        InputChecks.requireNameLength(profile.getDisplayName());
        InputChecks.requireNotNegative("validation.profile.negative", profile.getAge(), profile.getWeight(),
                profile.getTargetWeight(), profile.getHeight());
        InputChecks.requireNutrition(profile.getTargetKcal(), profile.getTargetProtein(), profile.getTargetFat(),
                profile.getTargetCarbs(), profile.getTargetProteinMin(), profile.getTargetProteinMax(),
                profile.getTargetFatMin(), profile.getTargetFatMax(), profile.getTargetCarbsMin(),
                profile.getTargetCarbsMax());
    }
}
