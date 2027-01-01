import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { etiquetaQuincena, quincenaSiguiente, type FrecuenciaPrestamo } from '@/lib/quincenas'
import { formatCOP } from '@/lib/utils'

interface Props {
  cuotas: string
  onCuotas: (v: string) => void
  frecuencia: FrecuenciaPrestamo
  onFrecuencia: (v: FrecuenciaPrestamo) => void
  desde: string
  onDesde: (v: string) => void
  /** Primera quincena sin liquidar: antes de esa no se puede cobrar. */
  primeraQuincena: string
  plan: { quincena: string; monto: number }[]
}

/** Cómo se cobra un préstamo: cuotas, cada cuánto, desde cuándo y el plan que resulta. */
export function CamposCuotas({
  cuotas, onCuotas, frecuencia, onFrecuencia, desde, onDesde, primeraQuincena, plan,
}: Props) {
  // Un año menos un mes: la base no acepta empezar más allá de un año desde hoy.
  const opciones = [primeraQuincena]
  while (opciones.length < 22) opciones.push(quincenaSiguiente(opciones[opciones.length - 1]))

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="prestamo-cuotas">Cuotas</Label>
          <Input
            id="prestamo-cuotas"
            inputMode="numeric"
            value={cuotas}
            onChange={(e) => onCuotas(e.target.value.replace(/\D/g, '').slice(0, 2))}
            className="text-right font-mono"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prestamo-frecuencia">Se cobra</Label>
          <Select value={frecuencia} onValueChange={(v) => onFrecuencia(v as FrecuenciaPrestamo)}>
            <SelectTrigger id="prestamo-frecuencia"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="quincenal">Cada quincena</SelectItem>
              <SelectItem value="mensual">Una vez al mes</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="prestamo-desde">Primera cuota en la quincena</Label>
        <Select value={desde} onValueChange={onDesde}>
          <SelectTrigger id="prestamo-desde"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-64">
            {opciones.map((q) => (
              <SelectItem key={q} value={q}>{etiquetaQuincena(q)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {plan.length > 0 && (
        <div className="max-h-48 overflow-y-auto rounded-md border p-2 text-sm">
          <p className="mb-1 text-xs text-muted-foreground">Se le descuenta</p>
          <ul className="space-y-0.5">
            {plan.map((c) => (
              <li key={c.quincena} className="flex justify-between">
                <span>{etiquetaQuincena(c.quincena)}</span>
                <span className="font-mono">{formatCOP(c.monto)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
