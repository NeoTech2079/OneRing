/**
 * OneRing Plugin System
 *
 * This module exports the plugin system API for use throughout the application.
 */

// Core types
export * from './types';

// Plugin manager
export {
  PluginManager,
  getPluginManager,
  initializePluginManager,
  shutdownPluginManager,
} from './PluginManager';

// Plugin loader (for advanced use cases)
export { PluginLoader } from './loader';

// Logger and storage implementations
export { PluginLoggerImpl } from './PluginLogger';
export { PluginStorageImpl } from './PluginStorage';
