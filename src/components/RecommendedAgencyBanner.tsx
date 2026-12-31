import { ArrowUpRight, X } from 'lucide-react';
import type { AgencyMicrositeConfig } from '../lib/agencyMicrosite';
import { InversimediaLogo } from './InversimediaLogo';

interface RecommendedAgencyBannerProps {
  agency: AgencyMicrositeConfig;
  onOpenMicrosite: (slug: string) => void;
  onDismiss: () => void;
}

export function RecommendedAgencyBanner({
  agency,
  onOpenMicrosite,
  onDismiss,
}: RecommendedAgencyBannerProps) {
  const isInversimedia = agency.slug.toLowerCase() === 'inversimedia';

  return (
    <aside
      data-testid="recommended-agency-banner"
      aria-label={`Agencia recomendada: ${agency.name}`}
      className="my-2 overflow-hidden rounded-xl border transition-colors"
      style={{
        backgroundColor: agency.colors.primaryDark,
        borderColor: 'rgba(212, 173, 81, 0.35)',
      }}
    >
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5 sm:items-center">
          {isInversimedia ? (
            <InversimediaLogo variant="badge" className="px-3 py-2" />
          ) : (
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg font-editorial-serif text-base font-bold tracking-wide"
              style={{
                backgroundColor: agency.colors.accent,
                color: agency.colors.accentText,
              }}
              aria-hidden="true"
            >
              {agency.monogram}
            </div>
          )}
          <div className="min-w-0">
            <p
              className="text-[11px] font-semibold tracking-wide"
              style={{ color: agency.colors.accent }}
            >
              Agencia recomendada · {agency.city}
            </p>
            <p className="mt-0.5 font-display text-sm font-bold text-white sm:text-[15px]">
              {agency.name}{' '}
              <span className="font-normal text-white/75">
                — ¿Prefieres delegar la compra, venta o alquiler en un equipo local?
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
          <button
            type="button"
            data-testid="recommended-agency-cta"
            onClick={() => onOpenMicrosite(agency.slug)}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-xs font-extrabold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: agency.colors.accent,
              color: agency.colors.accentText,
            }}
          >
            <span>Visitar microsite</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Ocultar aviso de agencia recomendada"
            title="Ocultar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
