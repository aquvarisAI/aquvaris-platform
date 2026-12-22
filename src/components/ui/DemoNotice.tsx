import React from 'react';
import { Info } from 'lucide-react';

/** Aviso fixo para telas que ainda mostram números de exemplo, não medições reais. */
export function DemoNotice({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
      <Info size={16} className="mt-0.5 shrink-0 text-amber-400" />
      <p>
        <strong className="font-semibold text-amber-300">Exemplo ilustrativo.</strong>{' '}
        {children ?? 'Os números desta tela mostram como o painel vai funcionar. Ainda não são medições reais de nenhuma empresa.'}
      </p>
    </div>
  );
}

/** Estado vazio honesto, usado quando ainda não há dados cadastrados. */
export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-md text-center space-y-2">
        <p className="text-base font-semibold text-white">{title}</p>
        <p className="text-sm text-slate-400">{text}</p>
      </div>
    </div>
  );
}
