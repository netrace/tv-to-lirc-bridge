'use strict';

module.exports = function loadModule(candidates) {
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') {
        throw error;
      }
    }
  }

  throw new Error(`Unable to load one of these modules: ${candidates.join(', ')}`);
};
