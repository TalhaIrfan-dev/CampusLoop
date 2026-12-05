CREATE DATABASE IF NOT EXISTS campusloop_db
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE campusloop_db;

CREATE TABLE users (
    user_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    student_id VARCHAR(50) NOT NULL UNIQUE,
    department VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    terms_accepted_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE listings (
    listing_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    title VARCHAR(150) NOT NULL,
    category VARCHAR(100) NOT NULL,
    \`condition\` VARCHAR(50),
    description TEXT NOT NULL,
    listing_type ENUM('sell', 'exchange', 'donate', 'request') NOT NULL,
    price DECIMAL(10, 2) DEFAULT NULL,
    request_budget DECIMAL(10, 2) DEFAULT NULL,
    weight_kg DECIMAL(8, 2),
    item_size VARCHAR(50),
    is_fragile BOOLEAN DEFAULT FALSE,
    image_path VARCHAR(255),
    wanted_item_description TEXT DEFAULT NULL,
    wanted_item_image_path VARCHAR(255) DEFAULT NULL,
    status ENUM('active', 'reserved', 'sold', 'exchanged', 'donated', 'fulfilled', 'expired', 'removed') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_listings_user FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_listing_user (user_id),
    INDEX idx_listing_category (category),
    INDEX idx_listing_type (listing_type),
    INDEX idx_listing_status (status)
) ENGINE=InnoDB;

CREATE TABLE offers (
    offer_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    listing_id INT UNSIGNED NOT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    proposed_amount DECIMAL(10, 2) DEFAULT NULL,
    offered_listing_id INT UNSIGNED DEFAULT NULL,
    offered_item_title VARCHAR(150) DEFAULT NULL,
    offered_item_description TEXT DEFAULT NULL,
    offered_item_image_path VARCHAR(255) DEFAULT NULL,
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

CREATE TABLE request_responses (
    response_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_listing_id INT UNSIGNED NOT NULL,
    responder_user_id INT UNSIGNED NOT NULL,
    response_type ENUM('existing_listing', 'proposed_item') NOT NULL,
    offered_listing_id INT UNSIGNED DEFAULT NULL,
    proposed_item_title VARCHAR(150) DEFAULT NULL,
    proposed_item_description TEXT DEFAULT NULL,
    proposed_item_condition VARCHAR(50) DEFAULT NULL,
    proposed_item_image_path VARCHAR(255) DEFAULT NULL,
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

CREATE TABLE transactions (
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
    contact_method ENUM('phone', 'email') DEFAULT NULL,
    contact_value VARCHAR(255) DEFAULT NULL,
    contact_provided_by INT UNSIGNED DEFAULT NULL,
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
    CONSTRAINT fk_transactions_contact_provider FOREIGN KEY (contact_provided_by) REFERENCES users(user_id)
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

CREATE TABLE transaction_status_history (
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


CREATE TABLE conversations (
    conversation_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    transaction_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_message_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT uq_conversations_transaction UNIQUE (transaction_id),
    CONSTRAINT fk_conversations_transaction FOREIGN KEY (transaction_id)
        REFERENCES transactions(transaction_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_conversations_last_message (last_message_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
    message_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT UNSIGNED NOT NULL,
    sender_user_id INT UNSIGNED NOT NULL,
    message_text TEXT NOT NULL,
    message_type ENUM('text', 'image') NOT NULL DEFAULT 'text',
    image_path VARCHAR(255) DEFAULT NULL,
    read_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id)
        REFERENCES conversations(conversation_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_messages_sender FOREIGN KEY (sender_user_id)
        REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_messages_conversation_time (conversation_id, created_at),
    INDEX idx_messages_unread (conversation_id, read_at),
    INDEX idx_messages_sender (sender_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
