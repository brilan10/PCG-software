import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'

const execFileAsync = promisify(execFile)

const JOBS_URL = process.env.PCG_JOBS_URL || 'https://pcginformatica.cl/backend/api/vanta_jobs.php'
const TOKEN = process.env.VANTA_WORKER_TOKEN || ''
const POLL_MS = Math.max(5, Number(process.env.POLL_SECONDS || 15)) * 1000
const HOST = process.env.WORKER_HOST || os.hostname() || 'omv-pcg'

if (!TOKEN) {
  console.error('❌ Falta VANTA_WORKER_TOKEN en .env')
  process.exit(1)
}

async function reportComplete(id, status, result, error) {
  await fetch(`${JOBS_URL}?action=complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Worker-Token': TOKEN,
    },
    body: JSON.stringify({ id, status, result, error }),
  })
}

async function runJob(job) {
  const p = job.payload || {}
  if (job.type === 'ping') {
    return { pong: true, host: HOST, at: new Date().toISOString() }
  }

  if (job.type === 'editar_reel_cliente') {
    if (!p.manifest_url) throw new Error('Falta manifest_url en el trabajo')
    const args = [
      'motor/editar-cliente.mjs',
      '--url', String(p.manifest_url),
      '--voz', String(p.voz || 'es-CL-LorenzoNeural'),
      '--audio', String(p.audio || 'voz_off'),
      '--subir',
    ]
    if (p.guion) {
      args.push('--guion', String(p.guion))
    }
    const { stdout, stderr } = await execFileAsync('node', args, {
      cwd: '/app',
      maxBuffer: 10 * 1024 * 1024,
      timeout: 10 * 60 * 1000,
    })
    return {
      slug: p.slug || '',
      log: (stdout || stderr || '').slice(-1500),
    }
  }

  if (job.type === 'repo_check') {
    const repo = String(p.repo || '')
    if (!/^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(\.git)?$/.test(repo)) {
      throw new Error('URL de repo GitHub inválida')
    }
    const name = repo.split('/').pop().replace(/\.git$/, '')
    const dir = `/app/repos/${name}`
    const cmd = `[ -d "${dir}/.git" ] && (cd "${dir}" && git pull --ff-only) || git clone --depth 1 "${repo}" "${dir}"`
    const { stdout, stderr } = await execFileAsync('sh', ['-lc', cmd], { timeout: 5 * 60 * 1000 })
    return { repo: name, log: (stdout || stderr || '').slice(-1500) }
  }

  throw new Error(`Tipo de trabajo desconocido: ${job.type}`)
}

async function loop() {
  console.log(`🚀 PCG Vanta Worker OMV iniciado (${HOST}) -> ${JOBS_URL} cada ${POLL_MS / 1000}s`)
  while (true) {
    try {
      const r = await fetch(`${JOBS_URL}?action=poll&host=${encodeURIComponent(HOST)}`, {
        headers: { 'X-Worker-Token': TOKEN },
      })
      if (r.ok) {
        const data = await r.json()
        if (data.ok && data.job) {
          const job = data.job
          console.log(`⚙️ Ejecutando ${job.id} (${job.type})...`)
          try {
            const result = await runJob(job)
            await reportComplete(job.id, 'done', result, null)
            console.log(`✅ Terminado ${job.id}`)
          } catch (err) {
            console.error(`❌ Error en ${job.id}:`, err.message)
            await reportComplete(job.id, 'failed', null, err.message)
          }
          continue // Revisar de inmediato si hay otro en cola
        }
      } else {
        console.warn(`⚠️ Poll HTTP ${r.status}`)
      }
    } catch (err) {
      console.warn('⚠️ Sin conexión temporal con pcginformatica.cl:', err.message)
    }
    await new Promise((res) => setTimeout(res, POLL_MS))
  }
}

loop()
