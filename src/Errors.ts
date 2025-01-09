import logger from './log.js';

export function handleError(type: string, label?: string) {
  return async (e: any) => {
    logger.debug(`Error handler for '${type}'` + (label ? ` with label '${label}'` : ''));
    if (e?.message && e?.stack) {
      logger.error(e.message, { label });
      if (e.code !== undefined) logger.debug(`Error code: ${e.code}`);
    } else {
      logger.error('Unknown error format:');
      logger.error(e);
    }
  };
}
// Helper Functions
export function isError(e: any): e is Error {
  return e instanceof Error;
}
