package com.calendories.server.push;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, UUID> {

    List<PushSubscription> findByUserId(UUID userId);

    @Query(nativeQuery = true, value = "SELECT id FROM app_users WHERE id = :userId FOR NO KEY UPDATE")
    UUID lockUser(UUID userId);

    @Modifying
    @Query(nativeQuery = true, value = """
            INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, updated_at)
            VALUES (:id, :userId, :endpoint, :p256dh, :auth, :now)
            ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
                auth = excluded.auth, updated_at = excluded.updated_at
            """)
    void upsert(UUID id, UUID userId, String endpoint, String p256dh, String auth, Instant now);

    @Modifying
    @Query(nativeQuery = true, value = """
            DELETE FROM push_subscriptions WHERE id IN (
                SELECT id FROM push_subscriptions WHERE user_id = :userId ORDER BY updated_at DESC OFFSET :kept)
            """)
    void deleteOldest(UUID userId, int kept);

    @Modifying
    @Transactional
    @Query("delete from PushSubscription subscription where subscription.id = :id")
    void remove(UUID id);
}
