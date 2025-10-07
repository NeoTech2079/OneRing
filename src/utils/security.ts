export function isPrivateIP(hostname: string): boolean {
  // Check for localhost
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return true;
  }

  // Check for private IP ranges
  const ipv4Regex = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/;
  const match = hostname.match(ipv4Regex);

  if (match) {
    const [, a, b] = match.map(Number);

    // 10.0.0.0/8
    if (a === 10) return true;

    // 172.16.0.0/12
    if (a === 172 && b >= 16 && b <= 31) return true;

    // 192.168.0.0/16
    if (a === 192 && b === 168) return true;

    // 169.254.0.0/16 (link-local/cloud metadata)
    if (a === 169 && b === 254) return true;

    // 127.0.0.0/8
    if (a === 127) return true;
  }

  return false;
}

export function sanitizeServerName(name: string): string {
  return name.trim();
}

export function validateServerName(name: string): void {
  if (!name || name.trim().length === 0) {
    throw new Error('Server name is required');
  }

  // Validate name length
  if (name.length > 64) {
    throw new Error('Server name must be 64 characters or less');
  }

  // Validate name format: alphanumeric, hyphens, underscores only
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
    throw new Error('Server name can only contain letters, numbers, hyphens, and underscores');
  }

  // Prevent path traversal attempts
  if (name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error('Server name contains invalid characters');
  }

  // Reserved names
  const reservedNames = ['admin', 'root', 'system', 'all', 'default'];
  if (reservedNames.includes(name.toLowerCase())) {
    throw new Error('Server name is reserved');
  }
}
