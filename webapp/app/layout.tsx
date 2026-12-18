import type { Metadata, Viewport } from 'next'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-mono/400.css'
import './globals.css'

const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23141415'/%3E%3Ccircle cx='16' cy='16' r='6' fill='%23e8a23a'/%3E%3C/svg%3E"

export const metadata: Metadata = {
  title: 'Maison IoT',
  description: 'Température, humidité, détection de mouvement et alerte de la maison en temps réel.',
  icons: { icon },
}
export const viewport: Viewport = { themeColor: '#141415' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  )
}
