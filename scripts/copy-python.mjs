// Copies the Python runtime (Pyodide) out of node_modules so the app serves it
// itself and works without calling any outside server.
import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const from = path.join(root, 'node_modules', 'pyodide')
const to = path.join(root, 'public', 'pyodide')

const files = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']

await mkdir(to, { recursive: true })
await Promise.all(files.map((file) => copyFile(path.join(from, file), path.join(to, file))))
console.log(`Python runtime copied to ${path.relative(root, to)}`)
