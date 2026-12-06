import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { supabase } from '@/lib/supabase'
import { boton } from './estilos'

/**
 * El nombre del superadmin: sale en el menú del panel y en el saludo cuando entra a ver
 * una vidriería. Se guarda en los datos de su cuenta (no es un usuario de una vidriería).
 */
export function MiNombreDialog({
  open,
  onOpenChange,
  nombre,
  apellido,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  nombre: string
  apellido: string
}) {
  const { toast } = useToast()
  const [n, setN] = useState(nombre)
  const [a, setA] = useState(apellido)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (open) {
      setN(nombre)
      setA(apellido)
    }
  }, [open, nombre, apellido])

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!n.trim()) return
    setGuardando(true)
    const { error } = await supabase.auth.updateUser({ data: { nombre: n.trim(), apellido: a.trim() } })
    setGuardando(false)
    if (error) {
      toast({ title: 'No se pudo guardar', description: error.message, variant: 'destructive' })
      return
    }
    onOpenChange(false)
    toast({ title: 'Nombre actualizado', variant: 'success' })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Mi nombre</DialogTitle>
          <DialogDescription>Así te saluda el panel y así sales cuando entras a ver una vidriería.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mi-nombre">Nombre</Label>
              <Input id="mi-nombre" value={n} onChange={(e) => setN(e.target.value)} maxLength={40} autoFocus required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mi-apellido">Apellido</Label>
              <Input id="mi-apellido" value={a} onChange={(e) => setA(e.target.value)} maxLength={40} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={boton('contorno')} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton('tinta')} disabled={guardando || !n.trim()}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
