// @ts-check
import { expect } from 'chai'
import * as path from 'path'
import * as os from 'os'
import { sanitizeFileName, resolveSafePath } from '../../utils/pathSafety.js'

describe('pathSafety.js - Path Traversal & Filename Sanitization', () => {
    describe('sanitizeFileName()', () => {
        it('keeps clean filenames intact', () => {
            expect(sanitizeFileName('MY_TABLE_01')).to.equal('MY_TABLE_01')
        })

        it('strips directory traversal and path separators', () => {
            expect(sanitizeFileName('../../etc/passwd')).to.equal('passwd')
            expect(sanitizeFileName('..\\..\\windows\\system32\\cmd')).to.equal('cmd')
        })

        it('returns fallback for invalid inputs', () => {
            expect(sanitizeFileName('')).to.equal('output')
            expect(sanitizeFileName('..', 'safe')).to.equal('safe')
            expect(sanitizeFileName(null, 'safe')).to.equal('safe')
        })
    })

    describe('resolveSafePath()', () => {
        it('allows paths inside current working directory', () => {
            const resolved = resolveSafePath('tests/.tmp/export')
            expect(resolved).to.equal(path.resolve(process.cwd(), 'tests/.tmp/export'))
        })

        it('allows paths inside OS temp directory', () => {
            const tmpTarget = path.join(os.tmpdir(), 'hana-cli-test-dir')
            expect(resolveSafePath(tmpTarget)).to.equal(path.resolve(tmpTarget))
        })

        it('rejects paths escaping explicit baseDir', () => {
            const baseDir = path.resolve(process.cwd(), 'tests')
            expect(() => resolveSafePath('../package.json', baseDir)).to.throw(/escapes allowed directory/)
        })

        it('rejects null bytes', () => {
            expect(() => resolveSafePath('foo\0bar')).to.throw(/Invalid file system path/)
        })
    })
})
