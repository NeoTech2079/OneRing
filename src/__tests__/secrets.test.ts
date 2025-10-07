import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import Database from 'better-sqlite3';
import * as secrets from '../secrets';
import * as db from '../db';

// Mock database for testing
let testDb: Database.Database;

describe('Secrets Management', () => {
  beforeEach(() => {
    // Set test master password
    process.env.SECRETS_MASTER_PASSWORD = 'test-master-password-with-at-least-32-chars-for-security';

    // Initialize in-memory test database
    testDb = new Database(':memory:');
    testDb.pragma('journal_mode = WAL');

    // Mock getDatabase to return test database
    jest.spyOn(db, 'getDatabase').mockReturnValue(testDb);

    // Initialize secrets tables
    secrets.initSecretsDatabase();
  });

  afterEach(() => {
    testDb.close();
    delete process.env.SECRETS_MASTER_PASSWORD;
    jest.restoreAllMocks();
  });

  describe('Encryption/Decryption', () => {
    it('should encrypt and decrypt a value correctly', () => {
      const masterPassword = 'test-password-with-32-characters!!';
      const plaintext = 'my-secret-api-key-12345';

      const encrypted = secrets.encryptSecret(plaintext, masterPassword);

      expect(encrypted.encrypted).toBeTruthy();
      expect(encrypted.iv).toBeTruthy();
      expect(encrypted.authTag).toBeTruthy();
      expect(encrypted.salt).toBeTruthy();

      const decrypted = secrets.decryptSecret(
        encrypted.encrypted,
        encrypted.iv,
        encrypted.authTag,
        encrypted.salt,
        masterPassword
      );

      expect(decrypted).toBe(plaintext);
    });

    it('should fail decryption with wrong password', () => {
      const plaintext = 'my-secret-api-key';
      const correctPassword = 'correct-password-32-characters!!!';
      const wrongPassword = 'wrong-password-32-characters!!!!';

      const encrypted = secrets.encryptSecret(plaintext, correctPassword);

      expect(() => {
        secrets.decryptSecret(
          encrypted.encrypted,
          encrypted.iv,
          encrypted.authTag,
          encrypted.salt,
          wrongPassword
        );
      }).toThrow();
    });

    it('should fail decryption with tampered ciphertext', () => {
      const masterPassword = 'test-password-with-32-characters!!';
      const plaintext = 'my-secret-api-key';

      const encrypted = secrets.encryptSecret(plaintext, masterPassword);

      // Tamper with the encrypted value
      const tamperedEncrypted = encrypted.encrypted.slice(0, -2) + 'XX';

      expect(() => {
        secrets.decryptSecret(
          tamperedEncrypted,
          encrypted.iv,
          encrypted.authTag,
          encrypted.salt,
          masterPassword
        );
      }).toThrow();
    });

    it('should produce different ciphertexts for same plaintext', () => {
      const masterPassword = 'test-password-with-32-characters!!';
      const plaintext = 'same-value';

      const encrypted1 = secrets.encryptSecret(plaintext, masterPassword);
      const encrypted2 = secrets.encryptSecret(plaintext, masterPassword);

      // Different IV and salt should produce different ciphertexts
      expect(encrypted1.encrypted).not.toBe(encrypted2.encrypted);
      expect(encrypted1.iv).not.toBe(encrypted2.iv);
      expect(encrypted1.salt).not.toBe(encrypted2.salt);

      // Both should decrypt to same value
      const decrypted1 = secrets.decryptSecret(
        encrypted1.encrypted,
        encrypted1.iv,
        encrypted1.authTag,
        encrypted1.salt,
        masterPassword
      );
      const decrypted2 = secrets.decryptSecret(
        encrypted2.encrypted,
        encrypted2.iv,
        encrypted2.authTag,
        encrypted2.salt,
        masterPassword
      );

      expect(decrypted1).toBe(plaintext);
      expect(decrypted2).toBe(plaintext);
    });
  });

  describe('Secret CRUD Operations', () => {
    it('should create a secret', () => {
      const secret = secrets.createSecret({
        name: 'TEST_API_KEY',
        value: 'secret-value-123',
        description: 'Test API key',
      });

      expect(secret.id).toBeTruthy();
      expect(secret.name).toBe('TEST_API_KEY');
      expect(secret.description).toBe('Test API key');
      expect(secret.encrypted_value).toBeTruthy();
      expect(secret.iv).toBeTruthy();
      expect(secret.auth_tag).toBeTruthy();
      expect(secret.salt).toBeTruthy();
    });

    it('should retrieve and decrypt a secret', () => {
      secrets.createSecret({
        name: 'TEST_SECRET',
        value: 'my-secret-value',
        description: 'Test secret',
      });

      const retrieved = secrets.getSecret('TEST_SECRET');

      expect(retrieved).toBeTruthy();
      expect(retrieved?.name).toBe('TEST_SECRET');
      expect(retrieved?.value).toBe('my-secret-value');
      expect(retrieved?.description).toBe('Test secret');
    });

    it('should return null for non-existent secret', () => {
      const retrieved = secrets.getSecret('NON_EXISTENT');
      expect(retrieved).toBeNull();
    });

    it('should prevent duplicate secret names', () => {
      secrets.createSecret({
        name: 'DUPLICATE',
        value: 'value1',
      });

      expect(() => {
        secrets.createSecret({
          name: 'DUPLICATE',
          value: 'value2',
        });
      }).toThrow(/already exists/);
    });

    it('should list all secrets without values', () => {
      secrets.createSecret({
        name: 'SECRET_1',
        value: 'value1',
        description: 'First secret',
      });

      secrets.createSecret({
        name: 'SECRET_2',
        value: 'value2',
        description: 'Second secret',
      });

      const list = secrets.listSecrets();

      expect(list).toHaveLength(2);
      expect(list[0].name).toBeTruthy();
      expect(list[0].description).toBeTruthy();
      // Should not include encrypted fields
      expect((list[0] as any).encrypted_value).toBeUndefined();
      expect((list[0] as any).value).toBeUndefined();
    });

    it('should update/rotate a secret', () => {
      secrets.createSecret({
        name: 'ROTATE_TEST',
        value: 'old-value',
      });

      const updated = secrets.updateSecret('ROTATE_TEST', 'new-value', 'Rotated secret');

      expect(updated.name).toBe('ROTATE_TEST');
      expect(updated.description).toBe('Rotated secret');
      expect(updated.rotated_at).toBeTruthy();

      const retrieved = secrets.getSecret('ROTATE_TEST');
      expect(retrieved?.value).toBe('new-value');
    });

    it('should delete a secret', () => {
      secrets.createSecret({
        name: 'DELETE_TEST',
        value: 'value-to-delete',
      });

      const deleted = secrets.deleteSecret('DELETE_TEST');
      expect(deleted).toBe(true);

      const retrieved = secrets.getSecret('DELETE_TEST');
      expect(retrieved).toBeNull();
    });

    it('should return false when deleting non-existent secret', () => {
      const deleted = secrets.deleteSecret('NON_EXISTENT');
      expect(deleted).toBe(false);
    });
  });

  describe('Secret Substitution', () => {
    beforeEach(() => {
      secrets.createSecret({
        name: 'API_KEY',
        value: 'sk-1234567890',
      });

      secrets.createSecret({
        name: 'DB_PASSWORD',
        value: 'super-secret-password',
      });
    });

    it('should substitute single secret placeholder', () => {
      const text = 'API_KEY=${API_KEY}';
      const substituted = secrets.substituteSecrets(text);
      expect(substituted).toBe('API_KEY=sk-1234567890');
    });

    it('should substitute multiple secret placeholders', () => {
      const text = 'API_KEY=${API_KEY} DB_PASSWORD=${DB_PASSWORD}';
      const substituted = secrets.substituteSecrets(text);
      expect(substituted).toBe('API_KEY=sk-1234567890 DB_PASSWORD=super-secret-password');
    });

    it('should keep placeholder for non-existent secret', () => {
      const text = 'VALUE=${NON_EXISTENT}';
      const substituted = secrets.substituteSecrets(text);
      expect(substituted).toBe('VALUE=${NON_EXISTENT}');
    });

    it('should handle text without placeholders', () => {
      const text = 'No secrets here';
      const substituted = secrets.substituteSecrets(text);
      expect(substituted).toBe('No secrets here');
    });

    it('should substitute in URLs', () => {
      const url = 'https://api.example.com?token=${API_KEY}&key=${DB_PASSWORD}';
      const substituted = secrets.substituteSecrets(url);
      expect(substituted).toBe('https://api.example.com?token=sk-1234567890&key=super-secret-password');
    });
  });

  describe('Audit Logging', () => {
    it('should log secret creation', () => {
      secrets.createSecret({
        name: 'AUDIT_TEST',
        value: 'test-value',
      });

      const logs = secrets.getAuditLog(10);
      expect(logs.length).toBeGreaterThan(0);

      const createLog = logs.find(log => log.action === 'SECRET_CREATED');
      expect(createLog).toBeTruthy();
      expect(createLog?.secret_name).toBe('AUDIT_TEST');
    });

    it('should log secret access', () => {
      secrets.createSecret({
        name: 'ACCESS_TEST',
        value: 'test-value',
      });

      secrets.getSecret('ACCESS_TEST');

      const logs = secrets.getAuditLog(10);
      const accessLog = logs.find(log => log.action === 'SECRET_ACCESSED');
      expect(accessLog).toBeTruthy();
      expect(accessLog?.secret_name).toBe('ACCESS_TEST');
    });

    it('should log secret rotation', () => {
      secrets.createSecret({
        name: 'ROTATE_LOG_TEST',
        value: 'old-value',
      });

      secrets.updateSecret('ROTATE_LOG_TEST', 'new-value');

      const logs = secrets.getAuditLog(10);
      const rotateLog = logs.find(log => log.action === 'SECRET_ROTATED');
      expect(rotateLog).toBeTruthy();
      expect(rotateLog?.secret_name).toBe('ROTATE_LOG_TEST');
    });

    it('should log secret deletion', () => {
      secrets.createSecret({
        name: 'DELETE_LOG_TEST',
        value: 'test-value',
      });

      secrets.deleteSecret('DELETE_LOG_TEST');

      const logs = secrets.getAuditLog(10);
      const deleteLog = logs.find(log => log.action === 'SECRET_DELETED');
      expect(deleteLog).toBeTruthy();
      expect(deleteLog?.secret_name).toBe('DELETE_LOG_TEST');
    });

    it('should respect limit parameter', () => {
      // Create multiple secrets to generate logs
      for (let i = 0; i < 10; i++) {
        secrets.createSecret({
          name: `TEST_${i}`,
          value: `value-${i}`,
        });
      }

      const logs = secrets.getAuditLog(5);
      expect(logs.length).toBeLessThanOrEqual(5);
    });

    it('should never log decrypted values', () => {
      const secretValue = 'super-secret-value-12345';
      secrets.createSecret({
        name: 'SENSITIVE',
        value: secretValue,
      });

      secrets.getSecret('SENSITIVE');

      const logs = secrets.getAuditLog(100);

      // Check that no log contains the decrypted value
      logs.forEach(log => {
        expect(log.details).not.toContain(secretValue);
        expect(log.secret_name).not.toBe(secretValue);
      });
    });
  });

  describe('Master Password Validation', () => {
    it('should throw error if master password not set', () => {
      delete process.env.SECRETS_MASTER_PASSWORD;

      expect(() => {
        secrets.createSecret({
          name: 'TEST',
          value: 'value',
        });
      }).toThrow(/MASTER_PASSWORD.*not set/);
    });

    it('should throw error if master password too short', () => {
      process.env.SECRETS_MASTER_PASSWORD = 'short';

      expect(() => {
        secrets.createSecret({
          name: 'TEST',
          value: 'value',
        });
      }).toThrow(/at least 32 characters/);
    });
  });

  describe('Input Validation', () => {
    it('should reject empty secret name', () => {
      expect(() => {
        secrets.createSecret({
          name: '',
          value: 'test-value',
        });
      }).toThrow(/name is required/);
    });

    it('should reject empty secret value', () => {
      expect(() => {
        secrets.createSecret({
          name: 'TEST',
          value: '',
        });
      }).toThrow(/value is required/);
    });

    it('should accept secret without description', () => {
      const secret = secrets.createSecret({
        name: 'NO_DESC',
        value: 'test-value',
      });

      expect(secret.name).toBe('NO_DESC');
      expect(secret.description).toBeNull();
    });

    it('should reject secret names with special characters', () => {
      const invalidNames = [
        'SECRET@KEY',
        'SECRET.KEY',
        'SECRET KEY',
        'SECRET$KEY',
        'SECRET!KEY',
      ];

      invalidNames.forEach(name => {
        expect(() => {
          secrets.createSecret({
            name,
            value: 'test-value',
          });
        }).toThrow(/alphanumeric characters, hyphens, and underscores/);
      });
    });

    it('should accept valid secret names', () => {
      const validNames = [
        'API_KEY',
        'api-key',
        'ApiKey123',
        'KEY_123-test',
        'MY-SECRET_KEY_2024',
      ];

      validNames.forEach(name => {
        expect(() => {
          secrets.createSecret({
            name,
            value: 'test-value',
          });
        }).not.toThrow();
      });
    });

    it('should reject secret names exceeding max length', () => {
      const longName = 'A'.repeat(129);
      expect(() => {
        secrets.createSecret({
          name: longName,
          value: 'test-value',
        });
      }).toThrow(/must not exceed 128 characters/);
    });

    it('should accept secret names at max length', () => {
      const maxLengthName = 'A'.repeat(128);
      expect(() => {
        secrets.createSecret({
          name: maxLengthName,
          value: 'test-value',
        });
      }).not.toThrow();
    });

    it('should reject reserved secret names', () => {
      const reservedNames = [
        'ADMIN_TOKEN',
        'admin_token', // Should be case-insensitive
        'SECRETS_MASTER_PASSWORD',
        'DB_PATH',
        'NODE_ENV',
        'PORT',
        'ALLOWED_ORIGINS',
      ];

      reservedNames.forEach(name => {
        expect(() => {
          secrets.createSecret({
            name,
            value: 'test-value',
          });
        }).toThrow(/conflicts with reserved system variables/);
      });
    });

    it('should allow non-reserved names that contain reserved words', () => {
      // These should be allowed as they're not exact matches
      const allowedNames = [
        'MY_ADMIN_TOKEN',
        'DB_PATH_BACKUP',
        'PORT_NUMBER',
      ];

      allowedNames.forEach(name => {
        expect(() => {
          secrets.createSecret({
            name,
            value: 'test-value',
          });
        }).not.toThrow();
      });
    });
  });
});
