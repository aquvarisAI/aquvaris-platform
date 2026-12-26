import { useEffect, useState } from 'react';
import { GoogleMap, InfoWindowF, MarkerF, useJsApiLoader } from '@react-google-maps/api';
import { GOOGLE_MAPS_API_KEY } from '../lib/maps';
import { evaluationOf, NOT_EVALUATED } from '../lib/evaluation';
import { EnvironmentalRisk, type UnitIntelligence } from '../types';
import { GlassCard } from './ui/GlassCard';

const RISK: Record<EnvironmentalRisk, { label: string; pin: string }> = {
  LOW: { label: 'Baixo risco', pin: '#10B981' },
  MEDIUM: { label: 'Risco médio', pin: '#F59E0B' },
  HIGH: { label: 'Alto risco', pin: '#F97316' },
  CRITICAL: { label: 'Crítico', pin: '#EF4444' },
};
const appearance = (unit: UnitIntelligence) => {
  const evaluation = evaluationOf(unit);
  return evaluation ? RISK[evaluation.risk] : { label: NOT_EVALUATED.label, pin: NOT_EVALUATED.pin };
};

/** Só mostra as unidades que a pessoa logada pode ver. Nunca usa empresas de exemplo. */
export function EnvironmentalMap({ units }: { units: UnitIntelligence[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const { isLoaded, loadError } = useJsApiLoader({ googleMapsApiKey: GOOGLE_MAPS_API_KEY });

  const placed = units.filter((u) => Number.isFinite(u.lat) && Number.isFinite(u.lng));
  const selected = placed.find((u) => u.id === selectedId);
  const positions = placed.map((u) => `${u.lat},${u.lng}`).join('|');

  // Enquadra as unidades quando a lista de posições muda.
  useEffect(() => {
    if (!map || placed.length === 0) return;
    if (placed.length === 1) {
      map.setCenter({ lat: placed[0].lat, lng: placed[0].lng });
      map.setZoom(14);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    placed.forEach((u) => bounds.extend({ lat: u.lat, lng: u.lng }));
    map.fitBounds(bounds, 48);
  }, [map, positions]);

  const message = placed.length === 0
    ? 'Nenhuma unidade cadastrada ainda. As suas unidades aparecem aqui depois do cadastro.'
    : loadError ? 'O mapa não carregou. Recarregue a página para tentar de novo.'
    : !isLoaded ? 'Carregando mapa…' : null;

  return (
    <GlassCard className="overflow-hidden">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-white">Mapa das unidades</h2>
        <p className="text-sm text-slate-400">Unidades cadastradas, por nível de risco</p>
      </div>

      {message ? (
        <div className="flex h-[500px] items-center justify-center rounded-xl bg-white/5 px-6 text-center text-sm text-slate-300">{message}</div>
      ) : (
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '500px' }}
          center={{ lat: placed[0].lat, lng: placed[0].lng }}
          zoom={12}
          onLoad={setMap}
          onUnmount={() => setMap(null)}
        >
          {placed.map((unit) => (
            <MarkerF
              key={unit.id}
              position={{ lat: unit.lat, lng: unit.lng }}
              title={unit.name}
              icon={{ path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: appearance(unit).pin, fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2 }}
              onClick={() => setSelectedId(unit.id)}
            />
          ))}
          {selected && (
            <InfoWindowF position={{ lat: selected.lat, lng: selected.lng }} onCloseClick={() => setSelectedId(null)}>
              <div className="min-w-[200px] text-slate-900">
                <h3 className="font-bold">{selected.name}</h3>
                <p>{selected.address}</p>
                <p className="mt-2 font-semibold">{appearance(selected).label}</p>
              </div>
            </InfoWindowF>
          )}
        </GoogleMap>
      )}

      <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-300">
        {[...Object.values(RISK), { label: NOT_EVALUATED.label, pin: NOT_EVALUATED.pin }].map(({ label, pin }) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: pin }} aria-hidden="true" />{label}
          </span>
        ))}
      </div>
    </GlassCard>
  );
}
