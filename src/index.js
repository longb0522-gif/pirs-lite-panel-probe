'use strict';

/**
 * Minimal host-side installation probe.
 * Deliberately registers no routes, tools, commands, timers, or file access.
 */
module.exports = {
  name: 'pirs-lite-panel-probe',

  apply(ctx) {
    if (ctx && ctx.logger && typeof ctx.logger.info === 'function') {
      ctx.logger.info('[pirs-lite-panel-probe] activated (no-op)');
    }
  }
};
