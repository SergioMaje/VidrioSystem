import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { SelectorColorCliente } from '@/components/shared/AvatarCliente'
import { useCrearCliente, useEditarCliente } from '@/hooks/useClientes'
import { useToast } from '@/hooks/useToast'
import { useAuth } from '@/hooks/useAuth'
import { mensajeError } from '@/lib/utils'
import type { Cliente } from '@/types/database'
import { esAdministrador } from '@/lib/roles'

const schema = z.object({
  nombre: z.string().trim().min(1, 'Requerido').max(120, 'Máximo 120 caracteres'),
  apellido: z.string().max(80, 'Máximo 80 caracteres').optional(),
  empresa: z.string().max(120, 'Máximo 120 caracteres').optional(),
  tipo: z.enum(['natural', 'juridico']),
  // Cédula (hasta 10 dígitos), NIT con dígito de verificación o pasaporte/CE con letras.
  documento: z.string().trim().max(15, 'Máximo 15 caracteres').regex(/^[0-9A-Za-z.\- ]*$/, 'Solo números, letras, puntos y guiones').optional(),
  telefono: z.string().max(25, 'Máximo 25 caracteres').optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  direccion: z.string().max(200, 'Máximo 200 caracteres').optional(),
  ciudad: z.string().max(60, 'Máximo 60 caracteres').optional(),
  dias_credito: z.coerce.number().int('Días enteros').min(0, 'Mínimo 0').max(365, 'Máximo 365'),
  /** Solo dígitos; vacío = sin tope. */
  cupo_credito: z.string(),
  /** Color de la esfera; null = gris por defecto. */
  color: z.string().nullable(),
})

type FormData = z.infer<typeof schema>

interface ClienteFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  cliente?: Cliente | null
  /** Se llama solo al crear (no al editar), con el cliente ya guardado. */
  onCreado?: (cliente: Cliente) => void
}

export function ClienteFormDialog({ open, onOpenChange, cliente, onCreado }: ClienteFormDialogProps) {
  const crearCliente = useCrearCliente()
  const editarCliente = useEditarCliente()
  const { toast } = useToast()
  const { usuario } = useAuth()
  // Cosmético: el trigger clientes_proteger_credito rechaza el cambio si no es admin.
  const esAdmin = esAdministrador(usuario?.rol)

  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { tipo: 'natural', dias_credito: 30, cupo_credito: '', color: null },
  })

  useEffect(() => {
    if (open) {
      if (cliente) {
        reset({
          nombre: cliente.nombre,
          apellido: cliente.apellido,
          empresa: cliente.empresa ?? '',
          tipo: cliente.tipo,
          documento: cliente.documento ?? '',
          telefono: cliente.telefono ?? '',
          email: cliente.email ?? '',
          direccion: cliente.direccion ?? '',
          ciudad: cliente.ciudad ?? '',
          dias_credito: cliente.dias_credito,
          cupo_credito: cliente.cupo_credito != null ? String(Math.round(cliente.cupo_credito)) : '',
          color: cliente.color ?? null,
        })
      } else {
        reset({ nombre: '', apellido: '', tipo: 'natural', dias_credito: 30, cupo_credito: '', color: null })
      }
    }
  }, [open, cliente, reset])

  const onSubmit = async (data: FormData) => {
    try {
      const { dias_credito, cupo_credito, ...datos } = data
      // Solo el admin manda el crédito: así editar un cliente nunca lo toca por accidente.
      const credito = esAdmin
        ? { dias_credito, cupo_credito: cupo_credito ? Number(cupo_credito) : null }
        : {}
      const payload = {
        ...datos,
        ...credito,
        apellido: (data.apellido ?? '').trim(),
        empresa: data.empresa || null,
        documento: data.documento || null,
        telefono: data.telefono || null,
        email: data.email || null,
        direccion: data.direccion || null,
        ciudad: data.ciudad || null,
        activo: true,
      }
      if (cliente) {
        await editarCliente.mutateAsync({ id: cliente.id, data: payload })
        toast({ title: 'Cliente actualizado', variant: 'success' })
      } else {
        const creado = await crearCliente.mutateAsync(payload)
        toast({ title: 'Cliente creado', variant: 'success' })
        onOpenChange(false)
        onCreado?.(creado)
        return
      }
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al guardar'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{cliente ? 'Editar cliente' : 'Nuevo cliente'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" data-campos-flechas>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Nombre</Label>
              <Input maxLength={120} {...register('nombre')} />
              {errors.nombre && <p className="text-xs text-destructive">{errors.nombre.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Apellido (opcional)</Label>
              <Input maxLength={80} {...register('apellido')} />
              {errors.apellido && <p className="text-xs text-destructive">{errors.apellido.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo</Label>
              {/* Controlado: al editar una empresa debe mostrar «Persona jurídica», no el valor inicial. */}
              <Controller
                control={control}
                name="tipo"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(v) => field.onChange(v as 'natural' | 'juridico')}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="natural">Persona natural</SelectItem>
                      <SelectItem value="juridico">Persona jurídica</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1">
              <Label>Documento</Label>
              <Input maxLength={15} inputMode="text" {...register('documento')} />
              {errors.documento && <p className="text-xs text-destructive">{errors.documento.message}</p>}
            </div>
          </div>
          <div className="space-y-1">
            <Label>Empresa (opcional)</Label>
            <Input maxLength={120} {...register('empresa')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Teléfono</Label>
              <Input maxLength={25} {...register('telefono')} />
            </div>
            <div className="space-y-1">
              <Label>Correo electrónico</Label>
              <Input type="email" maxLength={120} {...register('email')} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Dirección</Label>
              <Input maxLength={200} {...register('direccion')} />
            </div>
            <div className="space-y-1">
              <Label>Ciudad</Label>
              <Input maxLength={60} {...register('ciudad')} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Color</Label>
            <Controller
              control={control}
              name="color"
              render={({ field }) => <SelectorColorCliente value={field.value} onChange={field.onChange} />}
            />
          </div>
          {esAdmin && (
            <div className="space-y-3 rounded-md border p-3">
              <p className="text-sm font-medium">Cuenta de cobro (pago en $0)</p>
              <p className="text-xs text-muted-foreground">
                Si apruebas una cotización suya con un pago de $0, su cuenta de cobro vence a estos días
                contados desde la entrega. El cupo limita cuánto puede deber así.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Plazo (días)</Label>
                  <Input type="number" min={0} max={365} {...register('dias_credito')} />
                  {errors.dias_credito && <p className="text-xs text-destructive">{errors.dias_credito.message}</p>}
                </div>
                <div className="space-y-1">
                  <Label>Cupo (opcional)</Label>
                  <Controller
                    control={control}
                    name="cupo_credito"
                    render={({ field }) => (
                      <InputDinero value={field.value} onChange={field.onChange} placeholder="Sin tope" />
                    )}
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {cliente ? 'Guardar cambios' : 'Crear cliente'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
