-- CampusLoop migration: item requests, offers, and transactions.
-- Apply once to an existing campusloop_db installation after taking a backup.
USE campusloop_db;

ALTER TABLE listings
    ADD COLUMN request_budget DECIMAL(10, 2) DEFAULT NULL AFTER price,
    MODIFY COLUMN status ENUM(
        'active', 'reserved', 'sold', 'exchanged', 'donated',
        'fulfilled', 'expired', 'removed'
    ) DEFAULT 'active';

CREATE TABLE IF NOT EXISTS offers (
    offer_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    listing_id INT UNSIGNED NOT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    proposed_amount DECIMAL(10, 2) DEFAULT NULL,
    offered_listing_id INT UNSIGNED DEFAULT NULL,
    offered_item_title VARCHAR(150) DEFAULT NULL,
    offered_item_description TEXT DEFAULT NULL,
    message TEXT DEFAULT NULL,
    status ENUM('pending', 'accepted', 'rejected', 'withdrawn', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_offers_listing FOREIGN KEY (listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_offers_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_offers_offered_listing FOREIGN KEY (offered_listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_offers_listing_status (listing_id, status),
    INDEX idx_offers_buyer (buyer_user_id),
    INDEX idx_offers_offered_listing (offered_listing_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_responses (
    response_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_listing_id INT UNSIGNED NOT NULL,
    responder_user_id INT UNSIGNED NOT NULL,
    response_type ENUM('existing_listing', 'proposed_item') NOT NULL,
    offered_listing_id INT UNSIGNED DEFAULT NULL,
    proposed_item_title VARCHAR(150) DEFAULT NULL,
    proposed_item_description TEXT DEFAULT NULL,
    proposed_item_condition VARCHAR(50) DEFAULT NULL,
    fulfillment_type ENUM('sale', 'exchange', 'donation') NOT NULL,
    proposed_amount DECIMAL(10, 2) DEFAULT NULL,
    message TEXT DEFAULT NULL,
    status ENUM('pending', 'accepted', 'rejected', 'withdrawn', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_request_responses_request FOREIGN KEY (request_listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_request_responses_responder FOREIGN KEY (responder_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_request_responses_offered_listing FOREIGN KEY (offered_listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_request_responses_request_status (request_listing_id, status),
    INDEX idx_request_responses_responder (responder_user_id),
    INDEX idx_request_responses_offered_listing (offered_listing_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    offer_id INT UNSIGNED DEFAULT NULL,
    response_id INT UNSIGNED DEFAULT NULL,
    listing_id INT UNSIGNED DEFAULT NULL,
    request_listing_id INT UNSIGNED DEFAULT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    seller_user_id INT UNSIGNED NOT NULL,
    transaction_type ENUM('sale', 'exchange', 'donation') NOT NULL,
    item_title_snapshot VARCHAR(150) NOT NULL,
    agreed_amount DECIMAL(10, 2) DEFAULT NULL,
    fulfillment_method ENUM('pickup', 'delivery') NOT NULL DEFAULT 'pickup',
    status ENUM('pending', 'in_progress', 'completed', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_transactions_offer FOREIGN KEY (offer_id) REFERENCES offers(offer_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_response FOREIGN KEY (response_id) REFERENCES request_responses(response_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_listing FOREIGN KEY (listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_request FOREIGN KEY (request_listing_id) REFERENCES listings(listing_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_seller FOREIGN KEY (seller_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    UNIQUE KEY uq_transactions_offer (offer_id),
    UNIQUE KEY uq_transactions_response (response_id),
    INDEX idx_transactions_buyer (buyer_user_id),
    INDEX idx_transactions_seller (seller_user_id),
    INDEX idx_transactions_status (status),
    INDEX idx_transactions_listing (listing_id),
    INDEX idx_transactions_request (request_listing_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS transaction_status_history (
    history_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    transaction_id INT UNSIGNED NOT NULL,
    old_status ENUM('pending', 'in_progress', 'completed', 'cancelled') DEFAULT NULL,
    new_status ENUM('pending', 'in_progress', 'completed', 'cancelled') NOT NULL,
    changed_by_user_id INT UNSIGNED NOT NULL,
    note VARCHAR(500) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_transaction_history_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_transaction_history_user FOREIGN KEY (changed_by_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_transaction_history_transaction (transaction_id, created_at),
    INDEX idx_transaction_history_user (changed_by_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Verify the migration with SHOW TABLES and SHOW COLUMNS FROM listings.
