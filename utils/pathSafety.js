// @ts-check

/**
 * @module pathSafety - Path traversal and filename sanitization helpers
 */
import * as path from 'path'
import * as os from 'os'

/**
 * Sanitize an untrusted identifier or filename segment so it cannot contain
 * path separators, traversal sequences, or null bytes.
 * @param {string} value
 * @param {string} [fallback='output']
 * @returns {string}
 */
export function sanitizeFileName(value, fallback = 'output') {
    if (typeof value !== 'string') {
        return fallback
    }
    const raw = path.posix.basename(value.replace(/\\/g, '/').replace(/\0/g, '')).trim()
    if (!raw || raw === '.' || raw === '..') {
        return fallback
    }
    const baseName = raw.replace(/[<>:"/\\|?*]+/g, '_').replace(/\.\./g, '_').trim()
    if (!baseName || baseName === '.' || baseName === '..') {
        return fallback
    }
    return baseName
}

function isWithinRoot(resolved, root) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep
    return resolved === root || resolved.startsWith(prefix)
}

/**
 * Resolve a target directory or file path and verify it stays within an
 * allowed root directory (default: current working directory or OS temp dir).
 * @param {string} targetPath - Relative or absolute path to validate
 * @param {string} [baseDir] - Optional explicit allowed root directory
 * @returns {string} Validated absolute path
 */
export function resolveSafePath(targetPath, baseDir) {
    if (typeof targetPath !== 'string' || targetPath.includes('\0') || !targetPath.trim()) {
        throw new Error('Invalid file system path')
    }

    if (baseDir) {
        const root = path.resolve(baseDir)
        const resolved = path.resolve(root, targetPath)
        if (!isWithinRoot(resolved, root)) {
            throw new Error(`Path escapes allowed directory: ${targetPath}`)
        }
        return resolved
    }

    const cwdRoot = path.resolve(process.cwd())
    const tmpRoot = path.resolve(os.tmpdir())
    const resolved = path.resolve(cwdRoot, targetPath)
    if (!isWithinRoot(resolved, cwdRoot) && !isWithinRoot(resolved, tmpRoot)) {
        throw new Error(`Path escapes allowed directory: ${targetPath}`)
    }
    return resolved
}
