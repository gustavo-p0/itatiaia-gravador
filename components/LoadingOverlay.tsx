import { advertisers } from "@/lib/advertising.mjs";

const [thermas, beijaFlor, xodo, dede, ramah] = advertisers;
const sponsors = [beijaFlor, xodo, thermas, dede, ramah];

export default function LoadingOverlay({ animationKey, onArtworkReady, error, onRetry }: {
  animationKey: number;
  onArtworkReady: () => void;
  error: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="dn-opening">
      <div className="dn-tuning">
        <div className="dn-tuning-display">
          <picture key={animationKey}>
            <source media="(prefers-reduced-motion: reduce)" srcSet="/dona-da-noite/paisagem-itatiaia-estatica.png" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/dona-da-noite/chiado-paisagem-sem-titulo.gif?abertura=${animationKey}`} alt=""
              width={312} height={208} onLoad={onArtworkReady} onError={onArtworkReady}
              ref={image => { if (image?.complete) onArtworkReady(); }} />
          </picture>
          <strong>{error ? "Sem sinal" : "Sintonizando…"}</strong>
        </div>
        <div className="dn-tuning-status">
          {error ? (
            <>
              <p role="alert">Não foi possível carregar as gravações.</p>
              <button type="button" className="dn-key" onClick={onRetry}>Tentar novamente</button>
            </>
          ) : (
            <>
              <p role="status">Carregando gravações…</p>
              <picture>
                <source media="(prefers-reduced-motion: reduce)" srcSet="/dona-da-noite/indicador-sintonia-estatico.png" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/dona-da-noite/indicador-sintonia.gif" alt="" width={70} height={16} />
              </picture>
            </>
          )}
        </div>
      </div>
      <div className="dn-opening-program">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/dona-da-noite/dupla-recorte-abertura.png" alt="" width={120} height={70} />
        <div><small>Na madrugada</small><strong>Gut e Tinelão</strong><p>Todos os dias · 00h às 04h</p></div>
      </div>
      <div className="dn-opening-sponsors">
        <p>Patrocinadores</p>
        <ul>
          {sponsors.map(ad => (
            <li key={ad.name} className={`dn-sponsor--${ad.theme}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/dona-da-noite/${ad.logo}`} alt={ad.name} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
