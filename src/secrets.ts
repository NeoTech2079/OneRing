import crypto from 'crypto';
import { getDatabase } from './db';

// Encryption configuration
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 12; // 96 bits for GCM
const SALT_LENGTH = 32;
const ITERATIONS = 600000; // PBKDF2 iterations (OWASP 2023+ recommendation)

// Validation configuration
const SECRET_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
const SECRET_NAME_MAX_LENGTH = 128;
const RESERVED_SECRET_NAMES = Object.freeze([
  'ADMIN_TOKEN',
  'SECRETS_MASTER_PASSWORD',
  'DB_PATH',
  'NODE_ENV',
  'PORT',
  'ALLOWED_ORIGINS',
] as const);

// Audit log levels
export enum AuditAction {
  SECRET_CREATED = 'SECRET_CREATED',
  SECRET_ACCESSED = 'SECRET_ACCESSED',
  SECRET_UPDATED = 'SECRET_UPDATED',
  SECRET_DELETED = 'SECRET_DELETED',
  SECRET_ROTATED = 'SECRET_ROTATED',
}

export interface Secret {
  id: string;
  name: string;
  encrypted_value: string;
  iv: string;
  auth_tag: string;
  salt: string;
  description?: string;
  created_at: string;
  updated_at: string;
  rotated_at?: string;
}

export interface DecryptedSecret {
  id: string;
  name: string;
  value: string;
  description?: string;
  created_at: string;
  updated_at: string;
  rotated_at?: string;
}

export interface CreateSecretInput {
  name: string;
  value: string;
  description?: string;
}

/**
 * Derives an encryption key from the master password using PBKDF2
 *
 * Performance Note: With 600,000 iterations (OWASP 2023+ recommendation),
 * this operation takes approximately 300-500ms on modern hardware.
 * Consider caching derived keys if performance becomes an issue,
 * but never cache the master password itself.
 *
 * @param masterPassword - The master password to derive the key from
 * @param salt - Cryptographic salt for key derivation
 * @returns Derived encryption key
 */
function deriveKey(masterPassword: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(
    masterPassword,
    salt,
    ITERATIONS,
    KEY_LENGTH,
    'sha256'
  );
}

/**
 * Encrypts a secret value using AES-256-GCM
 */
export function encryptSecret(
  value: string,
  masterPassword: string
): { encrypted: string; iv: string; authTag: string; salt: string } {
  // Generate random salt for key derivation
  const salt = crypto.randomBytes(SALT_LENGTH);

  // Derive encryption key from master password
  const key = deriveKey(masterPassword, salt);

  // Generate random IV
  const iv = crypto.randomBytes(IV_LENGTH);

  // Create cipher
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  // Encrypt the value
  let encrypted = cipher.update(value, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  // Get authentication tag
  const authTag = cipher.getAuthTag();

  return {
    encrypted,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    salt: salt.toString('hex'),
  };
}

/**
 * Decrypts a secret value using AES-256-GCM
 */
export function decryptSecret(
  encrypted: string,
  iv: string,
  authTag: string,
  salt: string,
  masterPassword: string
): string {
  // Derive the same key from master password and stored salt
  const key = deriveKey(masterPassword, Buffer.from(salt, 'hex'));

  // Create decipher
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, 'hex')
  );

  // Set authentication tag
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));

  // Decrypt the value
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Gets the master password from environment
 */
function getMasterPassword(): string {
  const masterPassword = process.env.SECRETS_MASTER_PASSWORD;

  if (!masterPassword) {
    throw new Error('SECRETS_MASTER_PASSWORD environment variable not set');
  }

  if (masterPassword.length < 32) {
    throw new Error('SECRETS_MASTER_PASSWORD must be at least 32 characters for security');
  }

  return masterPassword;
}

/**
 * Validates a secret name according to security policies
 * @throws Error if validation fails
 */
function validateSecretName(name: string): void {
  // Check for empty name
  if (!name || name.trim().length === 0) {
    throw new Error('Secret name is required');
  }

  // Enforce strict naming convention (alphanumeric, underscore, hyphen only)
  if (!SECRET_NAME_PATTERN.test(name)) {
    throw new Error('Secret name must contain only alphanumeric characters, hyphens, and underscores');
  }

  // Enforce length limits
  if (name.length > SECRET_NAME_MAX_LENGTH) {
    throw new Error(`Secret name must not exceed ${SECRET_NAME_MAX_LENGTH} characters`);
  }

  // Prevent reserved names
  if (RESERVED_SECRET_NAMES.includes(name.toUpperCase() as any)) {
    throw new Error('Secret name conflicts with reserved system variables');
  }
}

/**
 * Logs secret access for audit trail
 */
function logAudit(action: AuditAction, secretName: string, details?: string): void {
  const db = getDatabase();

  const stmt = db.prepare(`
    INSERT INTO secret_audit_log (action, secret_name, details, timestamp)
    VALUES (?, ?, ?, datetime('now'))
  `);

  stmt.run(action, secretName, details || null);

  // Log to console (never log decrypted values)
  console.log(`[Secrets Audit] ${action}: ${secretName}${details ? ` - ${details}` : ''}`);
}

/**
 * Creates a new secret
 */
export function createSecret(input: CreateSecretInput): Secret {
  const db = getDatabase();
  const masterPassword = getMasterPassword();

  // Validate secret name
  validateSecretName(input.name);

  // Validate secret value
  if (!input.value || input.value.trim().length === 0) {
    throw new Error('Secret value is required');
  }

  // Check if secret already exists
  const existing = db.prepare('SELECT id FROM secrets WHERE name = ?').get(input.name);
  if (existing) {
    throw new Error(`Secret with name "${input.name}" already exists`);
  }

  // Generate unique ID
  const id = crypto.randomUUID();

  // Encrypt the secret value
  const { encrypted, iv, authTag, salt } = encryptSecret(input.value, masterPassword);

  // Store in database
  const stmt = db.prepare(`
    INSERT INTO secrets (id, name, encrypted_value, iv, auth_tag, salt, description, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `);

  stmt.run(id, input.name, encrypted, iv, authTag, salt, input.description || null);

  // Audit log
  logAudit(AuditAction.SECRET_CREATED, input.name, `ID: ${id}`);

  // Return the created secret (without decrypted value)
  return db.prepare('SELECT * FROM secrets WHERE id = ?').get(id) as Secret;
}

/**
 * Gets a decrypted secret by name
 */
export function getSecret(name: string): DecryptedSecret | null {
  const db = getDatabase();
  const masterPassword = getMasterPassword();

  const secret = db.prepare('SELECT * FROM secrets WHERE name = ?').get(name) as Secret | undefined;

  if (!secret) {
    return null;
  }

  // Decrypt the value
  const decryptedValue = decryptSecret(
    secret.encrypted_value,
    secret.iv,
    secret.auth_tag,
    secret.salt,
    masterPassword
  );

  // Audit log (never log the decrypted value)
  logAudit(AuditAction.SECRET_ACCESSED, name, `ID: ${secret.id}`);

  return {
    id: secret.id,
    name: secret.name,
    value: decryptedValue,
    description: secret.description,
    created_at: secret.created_at,
    updated_at: secret.updated_at,
    rotated_at: secret.rotated_at,
  };
}

/**
 * Gets a secret by ID (for internal use)
 */
export function getSecretById(id: string): DecryptedSecret | null {
  const db = getDatabase();
  const masterPassword = getMasterPassword();

  const secret = db.prepare('SELECT * FROM secrets WHERE id = ?').get(id) as Secret | undefined;

  if (!secret) {
    return null;
  }

  // Decrypt the value
  const decryptedValue = decryptSecret(
    secret.encrypted_value,
    secret.iv,
    secret.auth_tag,
    secret.salt,
    masterPassword
  );

  // Audit log
  logAudit(AuditAction.SECRET_ACCESSED, secret.name, `ID: ${id}`);

  return {
    id: secret.id,
    name: secret.name,
    value: decryptedValue,
    description: secret.description,
    created_at: secret.created_at,
    updated_at: secret.updated_at,
    rotated_at: secret.rotated_at,
  };
}

/**
 * Lists all secrets (without decrypted values)
 */
export function listSecrets(): Omit<Secret, 'encrypted_value' | 'iv' | 'auth_tag' | 'salt'>[] {
  const db = getDatabase();

  const secrets = db.prepare(`
    SELECT id, name, description, created_at, updated_at, rotated_at
    FROM secrets
    ORDER BY name ASC
  `).all() as Omit<Secret, 'encrypted_value' | 'iv' | 'auth_tag' | 'salt'>[];

  return secrets;
}

/**
 * Updates a secret value (rotation)
 */
export function updateSecret(name: string, newValue: string, description?: string): Secret {
  const db = getDatabase();
  const masterPassword = getMasterPassword();

  // Check if secret exists
  const existing = db.prepare('SELECT * FROM secrets WHERE name = ?').get(name) as Secret | undefined;

  if (!existing) {
    throw new Error(`Secret "${name}" not found`);
  }

  // Encrypt the new value with new salt and IV
  const { encrypted, iv, authTag, salt } = encryptSecret(newValue, masterPassword);

  // Update in database
  const stmt = db.prepare(`
    UPDATE secrets
    SET encrypted_value = ?,
        iv = ?,
        auth_tag = ?,
        salt = ?,
        description = COALESCE(?, description),
        rotated_at = datetime('now'),
        updated_at = datetime('now')
    WHERE name = ?
  `);

  stmt.run(encrypted, iv, authTag, salt, description || null, name);

  // Audit log
  logAudit(AuditAction.SECRET_ROTATED, name, `ID: ${existing.id}`);

  // Return updated secret
  return db.prepare('SELECT * FROM secrets WHERE name = ?').get(name) as Secret;
}

/**
 * Deletes a secret
 */
export function deleteSecret(name: string): boolean {
  const db = getDatabase();

  const secret = db.prepare('SELECT id FROM secrets WHERE name = ?').get(name) as { id: string } | undefined;

  if (!secret) {
    return false;
  }

  // Delete from database
  const stmt = db.prepare('DELETE FROM secrets WHERE name = ?');
  const result = stmt.run(name);

  // Audit log
  logAudit(AuditAction.SECRET_DELETED, name, `ID: ${secret.id}`);

  return result.changes > 0;
}

/**
 * Substitutes ${SECRET_NAME} placeholders with actual secret values
 */
export function substituteSecrets(text: string): string {
  const secretPattern = /\$\{([A-Za-z0-9_-]+)\}/g;

  return text.replace(secretPattern, (match, secretName) => {
    try {
      const secret = getSecret(secretName);
      if (!secret) {
        console.warn(`[Secrets] Warning: Secret "${secretName}" not found, keeping placeholder`);
        return match; // Keep the placeholder if secret not found
      }
      return secret.value;
    } catch (error) {
      console.error(`[Secrets] Error substituting secret "${secretName}":`, error);
      return match; // Keep the placeholder on error
    }
  });
}

/**
 * Gets audit log entries
 */
export function getAuditLog(limit: number = 100): Array<{
  id: number;
  action: string;
  secret_name: string;
  details: string | null;
  timestamp: string;
}> {
  const db = getDatabase();

  const logs = db.prepare(`
    SELECT id, action, secret_name, details, timestamp
    FROM secret_audit_log
    ORDER BY timestamp DESC
    LIMIT ?
  `).all(limit);

  return logs as Array<{
    id: number;
    action: string;
    secret_name: string;
    details: string | null;
    timestamp: string;
  }>;
}

/**
 * Initializes the secrets database tables
 */
export function initSecretsDatabase(): void {
  const db = getDatabase();

  // Create secrets table
  db.exec(`
    CREATE TABLE IF NOT EXISTS secrets (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      encrypted_value TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      salt TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      rotated_at TEXT
    )
  `);

  // Create index on name for faster lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_secrets_name ON secrets(name)
  `);

  // Create audit log table
  db.exec(`
    CREATE TABLE IF NOT EXISTS secret_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      secret_name TEXT NOT NULL,
      details TEXT,
      timestamp TEXT NOT NULL
    )
  `);

  // Create index on timestamp for faster queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON secret_audit_log(timestamp DESC)
  `);

  console.log('[Secrets] Database tables initialized');
}
