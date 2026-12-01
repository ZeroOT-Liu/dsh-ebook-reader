/**
 * The row's configuration, normalized once at activation.
 *
 * Every field is optional in the patch, so this module is the single place that
 * decides what an absent value means. Unknown keys are ignored rather than
 * rejected: a patch written for a newer version must not fail to activate.
 */

/** @typedef {object} ReaderSettings
 * @property {number} maxFileBytes - inclusive cap on one book's size.
 * @property {string[]} allowedRoots - absolute directories the routes may read.
 * @property {string[]} allowHosts - extra hostnames accepted as the request authority.
 */

/** The default cap: generous enough for an illustrated book, small enough to bound a page. */
const DEFAULT_MAX_FILE_BYTES = 128 * 1024 * 1024

/**
 * Normalize the row config.
 * @param config - the raw `config` object from the bundle patch.
 * @returns the resolved settings.
 */
export function normalizeConfig(config) {
  const source = config !== null && typeof config === 'object' ? config : {}

  const bytes = Number(source.maxFileBytes)
  const maxFileBytes =
    Number.isFinite(bytes) && bytes > 0 ? Math.floor(bytes) : DEFAULT_MAX_FILE_BYTES

  return {
    maxFileBytes,
    allowedRoots: stringList(source.allowedRoots),
    allowHosts: stringList(source.allowHosts),
  }
}

/** Keep only the non-empty strings of a list-shaped field. */
function stringList(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry) => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}
