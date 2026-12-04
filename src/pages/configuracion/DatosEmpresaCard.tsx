import type { ConfiguracionEmpresa } from '@/types/database'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Building2, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import {
  useConfiguracionEmpresa,
  useGuardarConfiguracionEmpresa,
  useSubirLogoEmpresa,
  useEliminarLogoEmpresa,
  useLogoEmpresaDataUri,
} from '@/hooks/useConfiguracionEmpresa'
import { useToast } from '@/hooks/useToast'
import { mensajeError } from '@/lib/utils'
import { ANTICIPO_MIN_PCT } from '@/lib/pagos'
import { MENSAJE_RECIBO_DEFECTO, MENSAJE_RECIBO_MAX, textoAgradecimiento } from '@/lib/recibos'
import { CONDICIONES_DEFECTO, CONDICIONES_MAX } from '@/lib/condiciones'

const MIN_PCT = ANTICIPO_MIN_PCT * 100

const schema = z.object({
  nombre: z.string().min(1, 'El nombre es requerido'),
  eslogan: z.string().optional(),
  nit: z.string().optional(),
  direccion: z.string().optional(),
  ciudad: z.string().optional(),
  telefono: z.string().optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  // Texto del input: vacío = no se muestra en la cotización. El piso es el
  // mínimo que exige el cobro; el check de la base dice lo mismo.
  anticipo_solicitado_pct: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (/^\d+$/.test(v) && Number(v) >= MIN_PCT && Number(v) <= 100),
      `Debe ser un número entero entre ${MIN_PCT} y 100`
    ),
  // Vacío = el agradecimiento por defecto. Mismo largo que el check de la base.
  mensaje_recibo: z.string().trim().max(MENSAJE_RECIBO_MAX, `Máximo ${MENSAJE_RECIBO_MAX} caracteres`),
  // Vacío = las condiciones por defecto.
  condiciones_cotizacion: z.string().trim().max(CONDICIONES_MAX, `Máximo ${CONDICIONES_MAX} caracteres`),
  usa_iva: z.boolean(),
  // Solo se valida si cobra IVA; apagado, se guarda el que ya había.
  iva_pct: z.string().trim(),
}).refine(
  (d) => !d.usa_iva || (/^\d{1,3}([.,]\d{1,2})?$/.test(d.iva_pct) && Number(d.iva_pct.replace(',', '.')) <= 100),
  { path: ['iva_pct'], message: 'Debe ser un número entre 0 y 100' }
)

type FormData = z.infer<typeof schema>

/** El bucket rechaza cualquier cosa mayor, pero el mensaje que devuelve no dice el limite. */
const MAX_LOGO_BYTES = 2 * 1024 * 1024
const TIPOS_LOGO = ['image/png', 'image/jpeg', 'image/webp']

interface DatosEmpresaCardProps {
  esAdmin: boolean
}

/** Datos del membrete que la vidriería todavía no llenó. */
function faltantes(e: ConfiguracionEmpresa) {
  return [
    !e.logo_path && 'logo',
    !e.nit && 'NIT',
    !e.direccion && 'dirección',
    !e.telefono && 'teléfono',
  ].filter((x): x is string => !!x)
}

/** «logo, NIT y teléfono». */
const listaNatural = (xs: string[]) =>
  xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`

export function DatosEmpresaCard({ esAdmin }: DatosEmpresaCardProps) {
  const { data: empresa, isLoading } = useConfiguracionEmpresa()
  const { data: logo } = useLogoEmpresaDataUri()
  const guardar = useGuardarConfiguracionEmpresa()
  const subirLogo = useSubirLogoEmpresa()
  const eliminarLogo = useEliminarLogoEmpresa()
  const { toast } = useToast()

  const logoInputRef = useRef<HTMLInputElement>(null)
  const [subiendo, setSubiendo] = useState(false)

  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting, isDirty } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })
  const usaIva = watch('usa_iva')

  useEffect(() => {
    if (!empresa) return
    reset({
      nombre: empresa.nombre,
      eslogan: empresa.eslogan ?? '',
      nit: empresa.nit ?? '',
      direccion: empresa.direccion ?? '',
      ciudad: empresa.ciudad ?? '',
      telefono: empresa.telefono ?? '',
      email: empresa.email ?? '',
      anticipo_solicitado_pct: empresa.anticipo_solicitado_pct?.toString() ?? '',
      mensaje_recibo: empresa.mensaje_recibo ?? '',
      condiciones_cotizacion: empresa.condiciones_cotizacion ?? '',
      usa_iva: empresa.usa_iva,
      iva_pct: Number(empresa.iva_pct).toString(),
    })
  }, [empresa, reset])

  const onSubmit = async (data: FormData) => {
    if (!empresa) return
    try {
      await guardar.mutateAsync({
        id: empresa.id,
        data: {
          nombre: data.nombre,
          eslogan: data.eslogan || null,
          nit: data.nit || null,
          direccion: data.direccion || null,
          ciudad: data.ciudad || null,
          telefono: data.telefono || null,
          email: data.email || null,
          anticipo_solicitado_pct: data.anticipo_solicitado_pct ? Number(data.anticipo_solicitado_pct) : null,
          mensaje_recibo: data.mensaje_recibo || null,
          condiciones_cotizacion: data.condiciones_cotizacion || null,
          usa_iva: data.usa_iva,
          iva_pct: data.usa_iva ? Number(data.iva_pct.replace(',', '.')) : empresa.iva_pct,
        },
      })
      toast({ title: 'Datos de la empresa actualizados', variant: 'success' })
    } catch (error) {
      toast({
        title: 'Error al guardar',
        description: mensajeError(error, 'No se pudieron guardar los datos de la empresa.'),
        variant: 'destructive',
      })
    }
  }

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Se limpia de inmediato para poder volver a elegir el mismo archivo tras un error.
    e.target.value = ''
    if (!file || !empresa) return

    if (!TIPOS_LOGO.includes(file.type)) {
      toast({ title: 'Formato no admitido', description: 'El logo debe ser PNG, JPG o WEBP.', variant: 'destructive' })
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast({ title: 'Imagen muy pesada', description: 'El logo no puede superar los 2 MB.', variant: 'destructive' })
      return
    }

    setSubiendo(true)
    try {
      await subirLogo.mutateAsync({ empresa, file })
      toast({ title: 'Logo actualizado', variant: 'success' })
    } catch (error) {
      toast({
        title: 'Error al subir el logo',
        description: mensajeError(error, 'No se pudo subir el archivo.'),
        variant: 'destructive',
      })
    } finally {
      setSubiendo(false)
    }
  }

  const handleQuitarLogo = async () => {
    if (!empresa) return
    try {
      await eliminarLogo.mutateAsync(empresa)
      toast({ title: 'Logo eliminado', variant: 'success' })
    } catch (error) {
      toast({
        title: 'Error al eliminar el logo',
        description: mensajeError(error, 'No se pudo eliminar el logo.'),
        variant: 'destructive',
      })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          Datos de la empresa
        </CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          El logo y estos datos forman el membrete de las cotizaciones, recibos, cuentas de cobro y fichas de producción.
        </p>
        {empresa && faltantes(empresa).length > 0 && (
          <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Tus documentos salen sin {listaNatural(faltantes(empresa))}. Complétalos para que se vean más profesionales.
          </p>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <LoadingSpinner className="py-12" />
        ) : !empresa ? (
          <p className="py-6 text-sm text-muted-foreground">
            No se encontró la configuración de la empresa. Revisa que la migración se haya aplicado.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-24 w-44 items-center justify-center overflow-hidden rounded-md border bg-muted/30">
                {logo ? (
                  <img src={logo} alt="Logo de la empresa" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="px-2 text-center text-xs text-muted-foreground">Sin logo</span>
                )}
              </div>
              {esAdmin && (
                <div className="space-y-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleLogoChange}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={subiendo}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      {subiendo
                        ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        : <ImagePlus className="mr-2 h-4 w-4" />}
                      {empresa.logo_path ? 'Cambiar logo' : 'Subir logo'}
                    </Button>
                    {empresa.logo_path && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={eliminarLogo.isPending}
                        onClick={handleQuitarLogo}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Quitar
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">PNG, JPG o WEBP, hasta 2 MB.</p>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Nombre</Label>
                <Input placeholder="VidrioSystem" disabled={!esAdmin} {...register('nombre')} />
                {errors.nombre && <p className="text-xs text-destructive">{errors.nombre.message}</p>}
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Eslogan (opcional)</Label>
                <Input placeholder="Vidriería y aluminio" disabled={!esAdmin} {...register('eslogan')} />
              </div>
              <div className="space-y-1">
                <Label>NIT (opcional)</Label>
                <Input placeholder="900.123.456-7" disabled={!esAdmin} {...register('nit')} />
              </div>
              <div className="space-y-1">
                <Label>Teléfono (opcional)</Label>
                <Input placeholder="300 123 4567" disabled={!esAdmin} {...register('telefono')} />
              </div>
              <div className="space-y-1">
                <Label>Dirección (opcional)</Label>
                <Input placeholder="Calle 10 # 5-20" disabled={!esAdmin} {...register('direccion')} />
              </div>
              <div className="space-y-1">
                <Label>Ciudad (opcional)</Label>
                <Input placeholder="Bogotá" disabled={!esAdmin} {...register('ciudad')} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Correo (opcional)</Label>
                <Input placeholder="contacto@vidriosystem.com" disabled={!esAdmin} {...register('email')} />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor="anticipo-pct">Condiciones de pago: % anticipado para producción (opcional)</Label>
                <div className="relative">
                  <Input
                    id="anticipo-pct"
                    type="number"
                    inputMode="numeric"
                    min={MIN_PCT}
                    max={100}
                    step={1}
                    placeholder="100"
                    className="pr-8"
                    disabled={!esAdmin}
                    {...register('anticipo_solicitado_pct')}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
                </div>
                {errors.anticipo_solicitado_pct ? (
                  <p className="text-xs text-destructive">{errors.anticipo_solicitado_pct.message}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Se muestra en la cotización. Al cobrar, el sistema acepta desde el {MIN_PCT}%.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <input
                    id="usa-iva"
                    type="checkbox"
                    className="h-4 w-4"
                    disabled={!esAdmin}
                    {...register('usa_iva')}
                  />
                  <Label htmlFor="usa-iva" className="font-normal">Cobro IVA en las cotizaciones</Label>
                </div>
                {usaIva && (
                  <div className="flex items-center gap-2 pt-1">
                    <Label htmlFor="iva-pct" className="shrink-0 font-normal text-muted-foreground">% de IVA por defecto</Label>
                    <div className="relative w-24">
                      <Input
                        id="iva-pct"
                        type="text"
                        inputMode="decimal"
                        placeholder="19"
                        className="pr-7 text-right"
                        disabled={!esAdmin}
                        {...register('iva_pct')}
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
                    </div>
                  </div>
                )}
                {errors.iva_pct ? (
                  <p className="text-xs text-destructive">{errors.iva_pct.message}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {usaIva
                      ? 'Las cotizaciones nuevas arrancan con este %; se puede cambiar en cada una.'
                      : 'Las cotizaciones nuevas salen sin IVA y sin el campo para agregarlo.'}
                  </p>
                )}
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="mensaje-recibo">Mensaje de agradecimiento del recibo (opcional)</Label>
                <Input
                  id="mensaje-recibo"
                  placeholder={MENSAJE_RECIBO_DEFECTO}
                  maxLength={MENSAJE_RECIBO_MAX}
                  disabled={!esAdmin}
                  {...register('mensaje_recibo')}
                />
                {errors.mensaje_recibo ? (
                  <p className="text-xs text-destructive">{errors.mensaje_recibo.message}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Va al final de cada recibo de pago. Escribe {'{empresa}'} donde quieras el nombre de la vidriería.
                    Vacío: el mensaje por defecto.
                  </p>
                )}
                <p className="rounded-md border border-dashed px-3 py-2 text-center text-sm font-semibold text-primary">
                  {textoAgradecimiento({ nombre: watch('nombre') ?? empresa?.nombre ?? '', mensaje_recibo: null }, watch('mensaje_recibo'))}
                </p>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="condiciones-cotizacion">Condiciones de la cotización (opcional)</Label>
                <textarea
                  id="condiciones-cotizacion"
                  className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
                  rows={5}
                  placeholder={CONDICIONES_DEFECTO}
                  maxLength={CONDICIONES_MAX}
                  disabled={!esAdmin}
                  {...register('condiciones_cotizacion')}
                />
                {errors.condiciones_cotizacion ? (
                  <p className="text-xs text-destructive">{errors.condiciones_cotizacion.message}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Salen al pie de cada cotización, una por línea: garantía, tiempo de entrega, instalación…
                    Vacío: las que ves en gris.
                  </p>
                )}
              </div>
            </div>

            {esAdmin && (
              <div className="flex justify-end">
                <Button type="submit" disabled={isSubmitting || !isDirty}>
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar cambios
                </Button>
              </div>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  )
}
