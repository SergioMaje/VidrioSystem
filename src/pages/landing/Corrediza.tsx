import type { ReactNode } from 'react'
import { PantallaCotizaciones } from './PantallaCotizaciones'

/**
 * Ventana corrediza a pantalla completa: la hoja fija lleva el texto y la otra corre detrás de
 * ella según `--abre` (0 cerrada, 1 abierta). `--seguro` gira la manija.
 */
export function Corrediza({ alTocarManija, children }: { alTocarManija?: () => void; children: ReactNode }) {
  return (
    <div className="lp-fijo">
      <canvas className="lp-lienzo" aria-hidden />
      <div className="lp-marco">
        <div className="lp-vano">
          <div className="lp-vista" role="img" aria-label="Ejemplo de la lista de cotizaciones de VidrioSystem">
            <PantallaCotizaciones className="w-full max-w-[660px]" />
          </div>

          <div className="lp-hoja lp-corre">
            <span className="lp-vidrio" aria-hidden />
            {alTocarManija ? (
              <button type="button" className="lp-manija" onClick={alTocarManija} aria-label="Abrir o cerrar la ventana">
                <span className="lp-seguro" aria-hidden />
              </button>
            ) : (
              <span className="lp-manija" aria-hidden><span className="lp-seguro" /></span>
            )}
          </div>

          <div className="lp-hoja lp-fija">
            <span className="lp-vidrio" aria-hidden />
            <div className="lp-texto">{children}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
