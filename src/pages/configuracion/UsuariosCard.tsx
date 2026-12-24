import { useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Check, Copy, KeyRound, Loader2, MoreHorizontal, Plus, Trash2, UserCog, UserCheck, UserX } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import {
  useActualizarUsuario, useCrearUsuario, useRestablecerPassword, useUsuariosEmpresa,
} from '@/hooks/useUsuariosEmpresa'
import { mensajeError, nombreCompleto } from '@/lib/utils'
import { ROLES, esRolAdministracion, nombreRol, type Rol } from '@/lib/roles'
import type { Usuario } from '@/types/database'
import { BorrarUsuarioDialog } from './BorrarUsuarioDialog'

/**
 * Quién entra al sistema y con qué rol. No confundir con Trabajadores (nómina):
 * un trabajador puede no tener usuario y un usuario puede no estar en nómina.
 *
 * Las cuentas de administración (dueño y admin) solo las maneja el dueño; la Edge
 * Function y la base lo exigen igual, aquí solo se esconde lo que no puede hacer.
 */
export function UsuariosCard() {
  const { usuario: yo } = useAuth()
  const soyDueno = yo?.rol === 'dueno'
  const rolesAsignables = ROLES.filter((r) => soyDueno || !esRolAdministracion(r.valor))
  const { data: usuarios, isLoading } = useUsuariosEmpresa()
  const actualizar = useActualizarUsuario()
  const restablecer = useRestablecerPassword()
  const { toast } = useToast()

  const [crearOpen, setCrearOpen] = useState(false)
  const [confirmarDesactivar, setConfirmarDesactivar] = useState<Usuario | null>(null)
  const [confirmarRestablecer, setConfirmarRestablecer] = useState<Usuario | null>(null)
  const [borrando, setBorrando] = useState<Usuario | null>(null)
  const [credencial, setCredencial] = useState<{ email: string; password: string; nueva: boolean } | null>(null)

  const cambiarRol = async (u: Usuario, rol: Rol) => {
    try {
      await actualizar.mutateAsync({ id: u.id, rol })
      toast({ title: `${u.nombre} ahora es ${nombreRol(rol).toLowerCase()}`, variant: 'success' })
    } catch (err) {
      toast({ title: 'No se pudo cambiar el rol', description: mensajeError(err, ''), variant: 'destructive' })
    }
  }

  const cambiarActivo = async (u: Usuario, activo: boolean) => {
    try {
      await actualizar.mutateAsync({ id: u.id, activo })
      toast({ title: activo ? `${u.nombre} puede volver a entrar` : `${u.nombre} ya no puede entrar`, variant: 'success' })
      setConfirmarDesactivar(null)
    } catch (err) {
      toast({ title: 'No se pudo cambiar la cuenta', description: mensajeError(err, ''), variant: 'destructive' })
    }
  }

  const handleRestablecer = async () => {
    const u = confirmarRestablecer
    if (!u) return
    try {
      const { password } = await restablecer.mutateAsync(u.id)
      setConfirmarRestablecer(null)
      setCredencial({ email: u.email, password, nueva: false })
    } catch (err) {
      toast({ title: 'No se pudo restablecer', description: mensajeError(err, ''), variant: 'destructive' })
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCog className="h-4 w-4 text-muted-foreground" />
            Usuarios del sistema
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Quién puede entrar a VidrioSystem y qué puede hacer.
            {!soyDueno && ' Las cuentas de administración solo las maneja el dueño.'}
          </p>
        </div>
        <Button size="sm" onClick={() => setCrearOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Agregar usuario
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <LoadingSpinner className="py-12" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">Nombre</th>
                  <th className="hidden px-4 py-3 md:table-cell">Correo</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Rol</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {(usuarios ?? []).map((u) => {
                  const esYo = u.id === yo?.id
                  const puedoManejar = !esYo && (soyDueno || !esRolAdministracion(u.rol))
                  return (
                    <tr key={u.id} className={`border-b last:border-0 ${u.activo ? '' : 'text-muted-foreground'}`}>
                      <td className="px-4 py-3 font-medium">
                        {nombreCompleto(u)}
                        {esYo && <Badge variant="outline" className="ml-2">Tú</Badge>}
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">{u.email}</td>
                      <td className="hidden px-4 py-3 sm:table-cell">{nombreRol(u.rol)}</td>
                      <td className="px-4 py-3">
                        {!u.activo ? (
                          <Badge variant="secondary">Desactivado</Badge>
                        ) : u.debe_cambiar_password ? (
                          <Badge variant="warning" title="Aún no ha entrado a cambiar su contraseña temporal">
                            Primer ingreso pendiente
                          </Badge>
                        ) : (
                          <Badge variant="success">Activo</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {puedoManejar && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" aria-label={`Acciones de ${u.nombre}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {u.activo && (
                                <>
                                  <DropdownMenuLabel>Cambiar rol</DropdownMenuLabel>
                                  {rolesAsignables.map((r) => (
                                    <DropdownMenuItem
                                      key={r.valor}
                                      disabled={r.valor === u.rol}
                                      onSelect={() => cambiarRol(u, r.valor)}
                                    >
                                      {r.valor === u.rol ? <Check className="mr-2 h-4 w-4" /> : <span className="mr-2 w-4" />}
                                      {r.nombre}
                                    </DropdownMenuItem>
                                  ))}
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onSelect={() => setConfirmarRestablecer(u)}>
                                    <KeyRound className="mr-2 h-4 w-4" />
                                    Restablecer contraseña
                                  </DropdownMenuItem>
                                  <DropdownMenuItem className="text-destructive" onSelect={() => setConfirmarDesactivar(u)}>
                                    <UserX className="mr-2 h-4 w-4" />
                                    Desactivar
                                  </DropdownMenuItem>
                                </>
                              )}
                              {!u.activo && (
                                <DropdownMenuItem onSelect={() => cambiarActivo(u, true)}>
                                  <UserCheck className="mr-2 h-4 w-4" />
                                  Reactivar
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive" onSelect={() => setBorrando(u)}>
                                <Trash2 className="mr-2 h-4 w-4" />
                                Borrar usuario
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <CrearUsuarioDialog
        open={crearOpen}
        onOpenChange={setCrearOpen}
        roles={rolesAsignables}
        onCreado={(email, password) => setCredencial({ email, password, nueva: true })}
      />

      <PasswordTemporalDialog credencial={credencial} onClose={() => setCredencial(null)} />

      <BorrarUsuarioDialog usuario={borrando} onClose={() => setBorrando(null)} />

      <ConfirmDialog
        open={confirmarDesactivar !== null}
        onOpenChange={(abierto) => !abierto && setConfirmarDesactivar(null)}
        title={`¿Desactivar a ${confirmarDesactivar?.nombre ?? ''}?`}
        description="Se cierra su sesión y no podrá volver a entrar. Lo que registró se conserva. Puedes reactivarlo cuando quieras."
        confirmLabel="Desactivar"
        variant="destructive"
        loading={actualizar.isPending}
        onConfirm={() => confirmarDesactivar && cambiarActivo(confirmarDesactivar, false)}
      />

      <ConfirmDialog
        open={confirmarRestablecer !== null}
        onOpenChange={(abierto) => !abierto && setConfirmarRestablecer(null)}
        title={`¿Restablecer la contraseña de ${confirmarRestablecer?.nombre ?? ''}?`}
        description="Se genera una contraseña temporal que deberás entregarle. La actual deja de funcionar y al entrar tendrá que elegir una nueva."
        confirmLabel="Restablecer"
        loading={restablecer.isPending}
        onConfirm={handleRestablecer}
      />
    </Card>
  )
}

const schema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es requerido'),
  apellido: z.string().trim(),
  email: z.string().trim().toLowerCase().email('Ingresa un correo válido'),
  rol: z.enum(['dueno', 'admin', 'vendedor', 'bodega']),
})
type FormData = z.infer<typeof schema>

function CrearUsuarioDialog({
  open,
  onOpenChange,
  roles,
  onCreado,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  roles: typeof ROLES
  onCreado: (email: string, password: string) => void
}) {
  const crear = useCrearUsuario()
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nombre: '', apellido: '', email: '', rol: 'vendedor' },
  })

  const cerrar = (abierto: boolean) => {
    if (!abierto) {
      reset()
      setError(null)
    }
    onOpenChange(abierto)
  }

  const onSubmit = async (datos: FormData) => {
    setError(null)
    try {
      const { password } = await crear.mutateAsync(datos)
      cerrar(false)
      onCreado(datos.email, password)
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear el usuario'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={cerrar}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar usuario</DialogTitle>
          <DialogDescription>
            Se crea con una contraseña temporal que verás al terminar. Al entrar por primera vez tendrá que cambiarla.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="usuario-nombre">Nombre</Label>
              <Input id="usuario-nombre" autoFocus {...register('nombre')} />
              {errors.nombre && <p className="text-xs text-destructive">{errors.nombre.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="usuario-apellido">Apellido</Label>
              <Input id="usuario-apellido" {...register('apellido')} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="usuario-email">Correo</Label>
            <Input id="usuario-email" type="email" autoComplete="off" placeholder="correo@ejemplo.com" {...register('email')} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div className="space-y-2">
            <Label>Rol</Label>
            <Controller
              control={control}
              name="rol"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.valor} value={r.valor}>
                        <span className="font-medium">{r.nombre}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{r.descripcion}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => cerrar(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Crear usuario
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Muestra la contraseña temporal una sola vez, con botón para copiar el mensaje completo. */
function PasswordTemporalDialog({
  credencial,
  onClose,
}: {
  credencial: { email: string; password: string; nueva: boolean } | null
  onClose: () => void
}) {
  const [copiado, setCopiado] = useState(false)
  if (!credencial) return null

  const mensaje =
    `Tu acceso a VidrioSystem:\n${window.location.origin}\n` +
    `Correo: ${credencial.email}\nContraseña temporal: ${credencial.password}\n` +
    'Al entrar te pedirá crear tu propia contraseña.'

  const copiar = async () => {
    await navigator.clipboard.writeText(mensaje)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{credencial.nueva ? 'Usuario creado' : 'Contraseña restablecida'}</DialogTitle>
          <DialogDescription>
            Entrégale estos datos a la persona (por WhatsApp, por ejemplo). La contraseña no se vuelve a mostrar.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
          <p><span className="text-muted-foreground">Correo:</span> {credencial.email}</p>
          <p>
            <span className="text-muted-foreground">Contraseña temporal:</span>{' '}
            <code className="rounded bg-background px-2 py-0.5 font-mono text-base tracking-wider">{credencial.password}</code>
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={copiar}>
            {copiado ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
            {copiado ? 'Copiado' : 'Copiar mensaje'}
          </Button>
          <Button onClick={onClose}>Listo</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
