# Secrets Management Security Documentation

## Overview

OneRing MCP Hub includes a built-in encrypted secrets management system designed to securely store and manage sensitive data such as API keys, tokens, credentials, and other confidential information. This system uses industry-standard encryption to protect secrets at rest.

## Security Architecture

### Encryption Specifications

- **Algorithm**: AES-256-GCM (Galois/Counter Mode)
- **Key Length**: 256 bits (32 bytes)
- **IV Length**: 96 bits (12 bytes)
- **Authentication Tag**: 128 bits (16 bytes)
- **Key Derivation**: PBKDF2-HMAC-SHA256
- **KDF Iterations**: 600,000 rounds (OWASP 2023+ recommendation)
- **Salt Length**: 256 bits (32 bytes)

### Why These Choices?

1. **AES-256-GCM**: Provides both confidentiality and authenticity. GCM mode includes built-in authentication, preventing tampering.

2. **PBKDF2 with 600,000 iterations**: Derives a strong encryption key from the master password using the OWASP 2023+ recommended iteration count, making brute-force attacks computationally expensive. Higher iteration counts significantly increase the cost of password cracking attempts.

3. **Unique Salt per Secret**: Each secret has its own salt, preventing rainbow table attacks and ensuring identical values encrypt differently.

4. **Random IV**: Each encryption operation uses a fresh random IV, ensuring the same plaintext encrypts to different ciphertexts.

## Setup and Configuration

### 1. Generate Master Password

The master password is used to derive encryption keys for all secrets. Generate a strong password:

```bash
# Generate a 48-character base64 password
openssl rand -base64 48

# Or generate a 64-character hex password
openssl rand -hex 32
```

### 2. Configure Environment

Add to your `.env` file:

```bash
SECRETS_MASTER_PASSWORD=your-generated-password-here
```

**CRITICAL**:
- Keep this password secure and backed up
- If lost, all encrypted secrets become unrecoverable
- Never commit this to version control
- Use different passwords for different environments

### 3. Minimum Requirements

- Master password MUST be at least 32 characters
- Recommended: 48+ characters for production
- Use cryptographically random generation (not human-created passwords)

## API Usage

All secrets endpoints require admin authentication via `X-Admin-Token` header.

### Create a Secret

```bash
curl -X POST http://localhost:9000/api/secrets \
  -H "X-Admin-Token: your-admin-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "OPENAI_API_KEY",
    "value": "sk-...",
    "description": "OpenAI API key for production"
  }'
```

### List Secrets (metadata only)

```bash
curl http://localhost:9000/api/secrets \
  -H "X-Admin-Token: your-admin-token"
```

### Get Decrypted Secret

```bash
curl http://localhost:9000/api/secrets/OPENAI_API_KEY \
  -H "X-Admin-Token: your-admin-token"
```

### Rotate Secret (Update Value)

```bash
curl -X PUT http://localhost:9000/api/secrets/OPENAI_API_KEY \
  -H "X-Admin-Token: your-admin-token" \
  -H "Content-Type: application/json" \
  -d '{
    "value": "sk-new-key-...",
    "description": "Rotated on 2025-10-05"
  }'
```

### Delete Secret

```bash
curl -X DELETE http://localhost:9000/api/secrets/OPENAI_API_KEY \
  -H "X-Admin-Token: your-admin-token"
```

### View Audit Log

```bash
curl http://localhost:9000/api/secrets/audit/log?limit=50 \
  -H "X-Admin-Token: your-admin-token"
```

## Using Secrets in Server Configurations

Secrets can be automatically substituted into server configurations using `${SECRET_NAME}` syntax.

### Environment Variables

```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-admin-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "openai-mcp",
    "type": "stdio",
    "command": "npx",
    "args": ["-y", "@openai/mcp-server"],
    "env": {
      "OPENAI_API_KEY": "${OPENAI_API_KEY}",
      "MODEL": "gpt-4"
    }
  }'
```

When the server starts, `${OPENAI_API_KEY}` will be replaced with the actual decrypted value from the secrets store.

### URL Authentication

```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-admin-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "authenticated-api",
    "type": "http",
    "url": "https://api.example.com/mcp?token=${API_TOKEN}"
  }'
```

### Command Arguments

```bash
curl -X POST http://localhost:9000/api/servers \
  -H "X-Admin-Token: your-admin-token" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "cli-tool",
    "type": "stdio",
    "command": "cli-tool",
    "args": ["--api-key", "${CLI_API_KEY}", "--region", "us-east-1"]
  }'
```

## Security Best Practices

### Master Password Management

1. **Generation**: Use cryptographic random generation
   ```bash
   openssl rand -base64 48
   ```

2. **Storage**:
   - Store in secure password manager
   - Use separate passwords for dev/staging/production
   - Never hardcode or commit to version control

3. **Backup**:
   - Securely back up the master password
   - Store in multiple secure locations
   - Document recovery procedures

4. **Rotation**:
   - Plan for periodic rotation (annually recommended)
   - Requires re-encrypting all secrets
   - Schedule during maintenance windows

### Secret Rotation

1. **Regular Rotation**: Rotate sensitive secrets every 90 days
2. **Compromised Secrets**: Rotate immediately if compromise suspected
3. **Track Rotation**: Use `rotated_at` field to monitor rotation status
4. **Audit Trail**: Review audit logs for rotation compliance

### Access Control

1. **Admin Token**: Protect admin token as carefully as secrets
2. **Network Security**: Use HTTPS in production
3. **CORS**: Configure `ALLOWED_ORIGINS` to restrict access
4. **Rate Limiting**: Built-in rate limiting on all endpoints

### Audit Logging

Every secret operation is logged:
- `SECRET_CREATED`: New secret added
- `SECRET_ACCESSED`: Secret value retrieved
- `SECRET_UPDATED`: Secret description updated
- `SECRET_ROTATED`: Secret value rotated
- `SECRET_DELETED`: Secret removed

**Note**: Audit logs NEVER contain decrypted secret values.

### What is Logged

- Action type
- Secret name (identifier only)
- Timestamp
- Secret ID
- Additional details (non-sensitive)

### What is NOT Logged

- Decrypted secret values
- Encryption keys or passwords
- Authentication tokens used in requests

## Database Security

### Storage Format

Secrets are stored in SQLite with these fields:

```
id              - UUID (unique identifier)
name            - Secret name (unique, indexed)
encrypted_value - AES-256-GCM encrypted value
iv              - Random initialization vector (hex)
auth_tag        - GCM authentication tag (hex)
salt            - Unique salt for key derivation (hex)
description     - Optional description (plaintext)
created_at      - Creation timestamp
updated_at      - Last update timestamp
rotated_at      - Last rotation timestamp
```

### Database File Protection

1. **File Permissions**: Restrict to owner only
   ```bash
   chmod 600 /app/data/onering.sqlite
   ```

2. **Backup Encryption**: Encrypt database backups
   ```bash
   tar czf - data/ | gpg -e -r admin@example.com > backup.tar.gz.gpg
   ```

3. **Network Access**: Never expose database file over network

## Threat Model

### Protected Against

✅ **Database Theft**: Encrypted values are useless without master password
✅ **Rainbow Tables**: Unique salts per secret prevent precomputed attacks
✅ **Tampering**: GCM authentication tag detects modifications
✅ **Brute Force**: PBKDF2 with 100k iterations makes brute force costly
✅ **Replay Attacks**: Random IVs prevent replay
✅ **Timing Attacks**: Constant-time comparisons in authentication

### NOT Protected Against

❌ **Master Password Compromise**: If master password is leaked, all secrets can be decrypted
❌ **Memory Dumps**: Decrypted secrets exist in memory during use
❌ **Admin Token Theft**: Valid admin token allows secret access via API
❌ **Server Compromise**: Attacker with server access can read secrets
❌ **Side-Channel Attacks**: Node.js crypto not hardened against advanced side-channels

## Disaster Recovery

### Backup Strategy

1. **Database Backup**:
   ```bash
   # Backup encrypted database
   cp data/onering.sqlite backups/onering-$(date +%Y%m%d).sqlite

   # Encrypted backup
   gpg -e -r admin@example.com data/onering.sqlite > backup.gpg
   ```

2. **Master Password Backup**:
   - Store in corporate password manager
   - Print and store in safe (offline backup)
   - Encrypt and store in secure cloud storage

3. **Test Recovery**:
   - Regularly test backup restoration
   - Verify decryption with master password
   - Document recovery procedures

### Recovery Procedures

#### Lost Master Password

**If master password is lost, secrets CANNOT be recovered.**

Recovery steps:
1. Delete all existing secrets
2. Generate new master password
3. Re-create all secrets with new values
4. Update all server configurations
5. Rotate all credentials in external services

#### Corrupted Database

1. Stop OneRing server
2. Restore from latest backup
3. Verify master password works
4. Test secret decryption
5. Restart server

#### Master Password Compromise

1. **Immediate Actions**:
   - Rotate master password
   - Re-encrypt all secrets
   - Rotate all secret values
   - Audit access logs
   - Investigate breach

2. **Re-encryption Process**:
   ```bash
   # Export secrets with old password
   curl http://localhost:9000/api/secrets \
     -H "X-Admin-Token: token" > secrets_backup.json

   # Update SECRETS_MASTER_PASSWORD in .env

   # Re-create secrets with new password
   # (requires manual recreation)
   ```

## Compliance Considerations

### GDPR / Data Protection

- Secrets may contain personal data
- Implement data retention policies
- Support data deletion requests
- Maintain audit trails
- Encrypt backups

### SOC 2 / Security Standards

- Document key management procedures
- Implement key rotation schedules
- Maintain access logs (audit trail)
- Regular security reviews
- Incident response procedures

### Industry-Specific

- **PCI DSS**: For payment credentials, consider additional HSM integration
- **HIPAA**: Encrypt backups, restrict access, audit logging
- **FedRAMP**: May require FIPS 140-2 validated crypto modules

## Monitoring and Alerts

### Recommended Monitoring

1. **Failed Decryption Attempts**: May indicate tampering or password issues
2. **Unusual Access Patterns**: Spike in secret access
3. **Audit Log Anomalies**: Unexpected deletions or rotations
4. **Master Password Changes**: Alert on environment variable changes

### Alert Configuration

```javascript
// Example: Alert on excessive secret access
if (accessCount > 100 per hour) {
  alert("Unusual secret access pattern detected")
}

// Alert on failed decryption
if (decryptionError) {
  alert("Secret decryption failed - possible tampering or password issue")
}
```

## Future Enhancements

Potential security improvements for future versions:

1. **Hardware Security Module (HSM)**: Integration with cloud HSMs
2. **Key Rotation Automation**: Automated re-encryption with new keys
3. **Multi-Factor Authentication**: MFA for secret access
4. **Secret Versioning**: Keep historical secret values
5. **External Key Management**: AWS KMS, Azure Key Vault, HashiCorp Vault integration
6. **Envelope Encryption**: Master key encrypts data encryption keys
7. **Secret Expiration**: Time-based secret expiration
8. **IP Whitelisting**: Restrict secret access by IP

## Support and Questions

For security concerns or questions:

1. Review this documentation
2. Check audit logs for suspicious activity
3. File security issues privately (not in public issues)
4. Follow responsible disclosure practices

## References

- [NIST SP 800-38D](https://csrc.nist.gov/publications/detail/sp/800-38d/final) - GCM Recommendation
- [NIST SP 800-132](https://csrc.nist.gov/publications/detail/sp/800-132/final) - Password-Based Key Derivation
- [Node.js Crypto Documentation](https://nodejs.org/api/crypto.html)
- [OWASP Key Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html)
