import { Fragment } from 'react'
import { tramosConFormato } from '@/lib/formatoTexto'

/**
 * Texto libre con su negrita (`**así**`) y sus saltos de línea, para las
 * pantallas de detalle. Arma nodos de React: nada del texto entra como HTML.
 */
export function TextoConFormato({ texto }: { texto: string }) {
  const lineas = texto.split('\n')
  return (
    <>
      {lineas.map((linea, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {tramosConFormato(linea).map((t, j) =>
            t.negrita ? (
              <strong key={j} className="font-semibold text-foreground">
                {t.texto}
              </strong>
            ) : (
              <Fragment key={j}>{t.texto}</Fragment>
            )
          )}
        </Fragment>
      ))}
    </>
  )
}
