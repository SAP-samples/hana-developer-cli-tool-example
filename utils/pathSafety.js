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
        const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep
        const resolved = path.resolve(root, targetPath)
        if (resolved === root) {
            return root
        }
        if (resolved.startsWith(rootPrefix)) {
            return resolved
        }
        throw new Error(`Path escapes allowed directory: ${targetPath}`)
    }

    const cwdRoot = path.resolve(process.cwd())
    const cwdPrefix = cwdRoot.endsWith(path.sep) ? cwdRoot : cwdRoot + path.sep
    const tmpRoot = path.resolve(os.tmpdir())
    const tmpPrefix = tmpRoot.endsWith(path.sep) ? tmpRoot : tmpRoot + path.sep
    const resolved = path.resolve(cwdRoot, targetPath)
    if (resolved === cwdRoot) {
        return cwdRoot
    }
    if (resolved.startsWith(cwdPrefix)) {
        return resolved
    }
    if (resolved === tmpRoot) {
        return tmpRoot
    }
    if (resolved.startsWith(tmpPrefix)) {
        return resolved
    }
    throw new Error(`Path escapes allowed directory: ${targetPath}`)
}
