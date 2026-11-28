import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import '../workspace/workspace.css'
import './landing.css'
import { appRedirect, SECTIONS } from './content.ts'
import { LandingPage } from './LandingPage.tsx'

// Old links to the app ("/?ai=real", or a "#" that isn't a section here) go to /app, query and hash intact.
const target = appRedirect(location.search, location.hash, SECTIONS)
if (target) location.replace(target)
else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LandingPage />
    </StrictMode>,
  )
}
