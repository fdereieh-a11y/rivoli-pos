// يفحص ملفات النشر (dist) ويفشل إذا وجد مفتاحاً سرياً لـ Supabase.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2] || 'dist'
const files = []
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f)
  statSync(p).isDirectory() ? walk(p) : files.push(p)
})
walk(dir)

let bad = 0
for (const f of files) {
  if (!/\.(js|html|css|json|webmanifest|map)$/.test(f)) continue
  const text = readFileSync(f, 'utf8')
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) { console.error(`مفتاح sb_secret في ${f}`); bad++ }
  for (const jwt of text.match(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) || []) {
    try {
      const role = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).role
      if (role === 'service_role') { console.error(`مفتاح service_role في ${f}`); bad++ }
    } catch { /* ليس JWT صالحاً */ }
  }
}
if (bad) process.exit(1)
console.log(`لا مفاتيح سرية في ${files.length} ملف.`)
