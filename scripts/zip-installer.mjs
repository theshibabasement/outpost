// Compacta o instalador NSIS gerado por `npm run dist` em um .zip versionado.
// Uso: `npm run zip` (ou `npm run release` para buildar + zipar).
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = pkg.version

const exe = join('dist', `Outpost Setup ${version}.exe`)
if (!existsSync(exe)) {
  console.error(`✗ Instalador não encontrado: ${exe}`)
  console.error('  Rode "npm run dist" primeiro (ou "npm run release" para fazer tudo).')
  process.exit(1)
}

const zip = join('dist', `Outpost-${version}-setup.zip`)
console.log(`Compactando "${exe}" -> "${zip}"…`)

execFileSync(
  'powershell',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `Compress-Archive -Path "${exe}" -DestinationPath "${zip}" -Force`,
  ],
  { stdio: 'inherit' },
)

console.log(`✓ Pronto: ${zip}`)
