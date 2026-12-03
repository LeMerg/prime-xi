-- Messages privés : destinataire du message (NULL = salon public)
ALTER TABLE chat ADD COLUMN to_id TEXT;
CREATE INDEX chat_to ON chat(to_id, id);
