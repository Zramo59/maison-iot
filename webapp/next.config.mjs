// Export statique : le dashboard est publie sur GitHub Pages (aucun serveur Node).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

// garde-fou : le build est public, il ne doit jamais contenir de mot de passe
if (/\/\/[^/@]*@/.test(process.env.NEXT_PUBLIC_MQTT_URL || '') && process.env.NODE_ENV === 'production') {
  throw new Error("NEXT_PUBLIC_MQTT_URL contient des identifiants : ils finiraient dans le site publie. Retire-les (le mot de passe est saisi dans la page).")
}

/** @type {import('next').NextConfig} */
export default {
  output: 'export',
  basePath,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  trailingSlash: true,
}
