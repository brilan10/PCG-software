export default function OficinaVantaPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900/90 border border-purple-500/30 px-5 py-3.5 shadow-lg">
        <div>
          <h1 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
            <span>🏢</span> Oficina Virtual 3D · PCG SpA
          </h1>
          <p className="text-xs text-slate-400">
            Vista interactiva de tu equipo Oficina Vanta (15 agentes). Toca cualquier escritorio para ver detalles.
          </p>
        </div>
        <a
          href="/oficina-3d.html"
          target="_blank"
          rel="noreferrer"
          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow transition"
        >
          ↗ Abrir en pantalla completa
        </a>
      </div>

      <div className="rounded-3xl overflow-hidden border border-purple-500/30 bg-slate-950 shadow-2xl" style={{ height: 'calc(100vh - 190px)', minHeight: '620px' }}>
        <iframe
          src="/oficina-3d.html"
          title="Oficina Virtual 3D PCG SpA"
          className="w-full h-full border-0"
          allow="fullscreen"
        />
      </div>
    </div>
  )
}
