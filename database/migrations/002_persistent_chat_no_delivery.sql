-- CampusLoop Migration 002
-- Add contact information and persistent private chat.
-- Run once on an existing campusloop_db after creating a backup.
-- Existing users, listings, offers, transactions and history are preserved.

USE campusloop_db;

ALTER TABLE transactions
    ADD COLUMN contact_method ENUM('phone', 'email') DEFAULT NULL AFTER agreed_amount,
    ADD COLUMN contact_value VARCHAR(255) DEFAULT NULL AFTER contact_method,
    ADD COLUMN contact_provided_by INT UNSIGNED DEFAULT NULL AFTER contact_value;

ALTER TABLE transactions
    ADD CONSTRAINT fk_transactions_contact_provider
    FOREIGN KEY (contact_provided_by) REFERENCES users(user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE transactions
    DROP COLUMN fulfillment_method;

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

-- Verify:
SHOW COLUMNS FROM transactions;
SHOW TABLES LIKE 'conversations';
SHOW COLUMNS FROM conversations;
SHOW TABLES LIKE 'messages';
SHOW COLUMNS FROM messages;
