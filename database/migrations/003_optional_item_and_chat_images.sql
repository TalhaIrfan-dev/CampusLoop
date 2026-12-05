-- CampusLoop Migration 003
-- Optional wanted-item and offered-item images, plus image messages.
-- Run once on an existing campusloop_db after backing up the database.

USE campusloop_db;

ALTER TABLE listings
    ADD COLUMN wanted_item_description TEXT DEFAULT NULL AFTER image_path,
    ADD COLUMN wanted_item_image_path VARCHAR(255) DEFAULT NULL AFTER wanted_item_description;

ALTER TABLE offers
    ADD COLUMN offered_item_image_path VARCHAR(255) DEFAULT NULL AFTER offered_item_description;

ALTER TABLE request_responses
    ADD COLUMN proposed_item_image_path VARCHAR(255) DEFAULT NULL AFTER proposed_item_condition;

ALTER TABLE messages
    ADD COLUMN message_type ENUM('text', 'image') NOT NULL DEFAULT 'text' AFTER message_text,
    ADD COLUMN image_path VARCHAR(255) DEFAULT NULL AFTER message_type;

-- Existing text messages retain message_type='text'.
-- Image messages store an empty message_text and a non-null image_path.
SHOW COLUMNS FROM listings LIKE 'wanted_item%';
SHOW COLUMNS FROM offers LIKE 'offered_item_image_path';
SHOW COLUMNS FROM request_responses LIKE 'proposed_item_image_path';
SHOW COLUMNS FROM messages;
