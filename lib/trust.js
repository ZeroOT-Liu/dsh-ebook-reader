/**
 * The request fence these routes apply before answering.
 *
 * The routes are registered as exact paths, which wins over the connection's
 * `/api` prefix and therefore does not inherit that layer's browser-session
 * check. They hand out the contents of the user's own files, so the trust rules
 * are applied here explicitly: the request must be aimed at this machine, and a
 * cross-site origin must not be driving it.
 */

/** Hostname of a `Host`/`Origin` authority, without its port. */
function authorityHostname(authority) {
  const value = String(authority ?? '')
  if (value.startsWith('[')) {
    const end = value.indexOf(']')
    return end > 0 ? value.slice(1, end).toLowerCase() : ''
  }
  const colon = value.lastIndexOf(':')
  return (colon > 0 ? value.slice(0, colon) : value).toLowerCase()
}

function isLoopbackName(name) {
  if (name === 'localhost' || name === '::1') return true
  if (name.endsWith('.localhost')) return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name)
}

/**
 * Whether a request may read local files.
 * @param req - the incoming request.
 * @param extraHosts - additional hostnames to accept, from the row config.
 * @returns whether the caller is trusted.
 */
export function isTrustedCaller(req, extraHosts = []) {
  const host = req?.headers?.host
  if (typeof host !== 'string' || host.length === 0) return false
  const hostname = authorityHostname(host)
  if (!isLoopbackName(hostname) && !extraHosts.includes(hostname)) return false

  const origin = req?.headers?.origin
  if (typeof origin === 'string' && origin.length > 0) {
    let originAuthority
    try {
      originAuthority = new URL(origin).host
    } catch {
      return false
    }
    if (originAuthority.toLowerCase() !== host.toLowerCase()) return false
  }
  if (String(req?.headers?.['sec-fetch-site'] ?? '').toLowerCase() === 'cross-site') return false
  return true
}
