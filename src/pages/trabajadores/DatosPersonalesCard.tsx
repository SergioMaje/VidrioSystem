import { Pencil, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatFecha, hoyBogota } from '@/lib/utils'
import type { Empleado } from '@/types/database'

/** Años cumplidos a hoy (hora Colombia), comparando yyyy-mm-dd sin pasar por UTC. */
function edadDe(fechaNacimiento: string, hoy = hoyBogota()): number {
  const [a, m, d] = fechaNacimiento.split('-').map(Number)
  const [ah, mh, dh] = hoy.split('-').map(Number)
  return ah - a - (mh < m || (mh === m && dh < d) ? 1 : 0)
}

interface Contacto {
  nombre: string | null
  parentesco: string | null
  telefono: string | null
}

function contactosDe(e: Empleado): Contacto[] {
  return [
    { nombre: e.contacto1_nombre, parentesco: e.contacto1_parentesco, telefono: e.contacto1_telefono },
    { nombre: e.contacto2_nombre, parentesco: e.contacto2_parentesco, telefono: e.contacto2_telefono },
  ].filter((c) => c.nombre || c.parentesco || c.telefono)
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

export function DatosPersonalesCard({ empleado, onEditar }: { empleado: Empleado; onEditar: () => void }) {
  const contactos = contactosDe(empleado)
  const hayDatos =
    empleado.fecha_nacimiento || empleado.tipo_sangre || empleado.eps || empleado.direccion ||
    empleado.observaciones || contactos.length > 0

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base">Datos personales</CardTitle>
        {!hayDatos && (
          <Button variant="outline" size="sm" onClick={onEditar}>
            <Pencil className="mr-2 h-4 w-4" />
            Agregar
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!hayDatos ? (
          <p className="text-sm text-muted-foreground">Sin datos personales.</p>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {empleado.fecha_nacimiento && (
                <Dato etiqueta="Nacimiento">
                  {formatFecha(empleado.fecha_nacimiento)}{' '}
                  <span className="text-muted-foreground">({edadDe(empleado.fecha_nacimiento)} años)</span>
                </Dato>
              )}
              {empleado.tipo_sangre && <Dato etiqueta="Tipo de sangre"><span className="font-semibold">{empleado.tipo_sangre}</span></Dato>}
              {empleado.eps && <Dato etiqueta="EPS">{empleado.eps}</Dato>}
              {empleado.direccion && <Dato etiqueta="Dirección">{empleado.direccion}</Dato>}
            </dl>

            {contactos.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Contactos de emergencia</p>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {contactos.map((c, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 rounded-[10px] bg-gris-900/[0.045] px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{c.nombre || 'Sin nombre'}</p>
                        {c.parentesco && <p className="truncate text-xs text-muted-foreground">{c.parentesco}</p>}
                      </div>
                      {c.telefono && (
                        <a
                          href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`}
                          className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-apple-azul hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          {c.telefono}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {empleado.observaciones && (
              <Dato etiqueta="Observaciones">
                <span className="whitespace-pre-wrap">{empleado.observaciones}</span>
              </Dato>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
