/**
 * Chave do Google Maps — único ponto de leitura no app.
 *
 * Esta chave É pública por natureza (o Maps JavaScript API roda no navegador).
 * A proteção é feita no Google Cloud Console, na própria chave:
 *   - Restrições de aplicativo → Sites: aquvaris-platform.vercel.app/* e localhost:3000/*
 *   - Restrições de API → apenas Maps JavaScript API
 *
 * Defina em .env.local e no Vercel: VITE_GOOGLE_MAPS_API_KEY
 */
export const GOOGLE_MAPS_API_KEY: string = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
