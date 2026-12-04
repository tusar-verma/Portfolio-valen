import Link from 'next/link'

// Placeholder until Phase 2 (P2.T4) builds the museum entrance (D-01).
export default function EntrancePage() {
  return (
    <main className="placeholder">
      <h1>Museo en construcción</h1>
      <p className="ctx-plaque placeholder-plaque">
        <Link href="/admin">Entrar al panel de administración</Link>
      </p>
    </main>
  )
}
