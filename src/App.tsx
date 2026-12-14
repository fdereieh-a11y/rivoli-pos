import { useState } from 'react'
import { Login } from './pages/Login'
import { Preview } from './pages/Preview'
import { UpdatePrompt } from './components/UpdatePrompt'

export default function App() {
  const [screen, setScreen] = useState<'login' | 'preview'>('login')
  return (
    <>
      {screen === 'login' ? (
        <Login onPreview={() => setScreen('preview')} />
      ) : (
        <Preview onExit={() => setScreen('login')} />
      )}
      <UpdatePrompt />
    </>
  )
}
