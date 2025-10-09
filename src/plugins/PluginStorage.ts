import { PluginStorage } from './types';

/**
 * Simple in-memory storage implementation for plugins
 * Each plugin gets its own isolated storage namespace
 */
export class PluginStorageImpl implements PluginStorage {
  private storage: Map<string, any> = new Map();

  constructor(private pluginName: string) {}

  get<T = any>(key: string): T | undefined {
    return this.storage.get(this.namespaceKey(key));
  }

  set<T = any>(key: string, value: T): void {
    this.storage.set(this.namespaceKey(key), value);
  }

  delete(key: string): boolean {
    return this.storage.delete(this.namespaceKey(key));
  }

  has(key: string): boolean {
    return this.storage.has(this.namespaceKey(key));
  }

  clear(): void {
    // Only clear keys for this plugin
    const prefix = `${this.pluginName}:`;
    for (const key of this.storage.keys()) {
      if (key.startsWith(prefix)) {
        this.storage.delete(key);
      }
    }
  }

  private namespaceKey(key: string): string {
    return `${this.pluginName}:${key}`;
  }
}
