// The app lives in app.html and answers /app, /eval and /usage; "/" is the landing page (index.html).
// Firebase Hosting does the same with rewrites (firebase.json). This makes `npm run dev` and `vite preview` match.
import type { Connect, Plugin } from 'vite'

const APP_PATHS = /^\/(?:app|eval|usage)(?:\/[^?#]*)?(?=[?#]|$)/

function rewrite(): Connect.NextHandleFunction {
  return (req, _res, next) => {
    if (req.url && APP_PATHS.test(req.url)) req.url = req.url.replace(APP_PATHS, '/app.html')
    next()
  }
}

export function appRoutes(): Plugin {
  return {
    name: 'cloak-app-routes',
    configureServer(server) {
      server.middlewares.use(rewrite())
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite())
    },
  }
}
