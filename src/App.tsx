import { useEffect, useState } from 'react'
import { Login } from './pages/Login'
import { Preview } from './pages/Preview'
import { Home } from './pages/Home'
import { UpdatePrompt } from './components/UpdatePrompt'
import { Brand } from './components/Brand'
import { getSupabase } from './lib/supabase'
import { checkConfig, config } from './lib/config'
import { restoreSession, signIn, signOut, type Profile } from './lib/auth'

export default function App() {
  const sb = getSupabase()
  const cfg = checkConfig(config)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(!!sb)
  const [startupError, setStartupError] = useState('')
  const [preview, setPreview] = useState(false)

  useEffect(() => {
    if (!sb) return
    let alive = true
    restoreSession(sb).then((r) => {
      if (!alive) return
      if (r?.ok) setProfile(r.profile)
      else if (r && !r.ok) setStartupError(r.error)
      setLoading(false)
    })
    return () => { alive = false }
  }, [sb])

  let screen
  if (loading) {
    screen = <main className="login"><Brand /></main>
  } else if (sb && profile) {
    screen = (
      <Home
        sb={sb}
        profile={profile}
        onSignOut={async () => { await signOut(sb); setProfile(null) }}
      />
    )
  } else if (sb) {
    screen = (
      <>
        {startupError && <p className="notice notice--top" role="alert">{startupError}</p>}
        <Login
          onSignIn={async (u, p) => {
            const r = await signIn(sb, u, p)
            if (r.ok) { setStartupError(''); setProfile(r.profile); return null }
            return r.error
          }}
        />
      </>
    )
  } else if (preview) {
    screen = <Preview onExit={() => setPreview(false)} />
  } else {
    screen = (
      <Login
        onPreview={() => setPreview(true)}
        configError={cfg.status === 'unsafe' ? cfg.reason : undefined}
      />
    )
  }

  return (
    <>
      {screen}
      <UpdatePrompt />
    </>
  )
}
