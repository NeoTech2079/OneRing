import { substituteSecrets } from '../secrets';

/**
 * Substitutes ${SECRET_NAME} placeholders in environment variables
 */
export function substituteEnvSecrets(env: Record<string, string> | undefined): Record<string, string> {
  if (!env) {
    return {};
  }

  const substituted: Record<string, string> = {};

  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string' && value.includes('${')) {
      substituted[key] = substituteSecrets(value);
    } else {
      substituted[key] = value;
    }
  }

  return substituted;
}

/**
 * Substitutes ${SECRET_NAME} placeholders in URL
 */
export function substituteUrlSecrets(url: string | undefined): string | undefined {
  if (!url) {
    return url;
  }

  if (url.includes('${')) {
    return substituteSecrets(url);
  }

  return url;
}

/**
 * Substitutes ${SECRET_NAME} placeholders in command arguments
 */
export function substituteArgsSecrets(args: string[] | undefined): string[] | undefined {
  if (!args || args.length === 0) {
    return args;
  }

  return args.map(arg => {
    if (typeof arg === 'string' && arg.includes('${')) {
      return substituteSecrets(arg);
    }
    return arg;
  });
}

/**
 * Substitutes all secrets in server configuration before spawning/connecting
 */
export function substituteServerSecrets(config: {
  url?: string;
  env?: Record<string, string>;
  args?: string[];
}): {
  url?: string;
  env?: Record<string, string>;
  args?: string[];
} {
  return {
    url: substituteUrlSecrets(config.url),
    env: substituteEnvSecrets(config.env),
    args: substituteArgsSecrets(config.args),
  };
}
