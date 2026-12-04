/**
 * Apariencia clara, oscura o «automática» (la del sistema), como en macOS.
 * La preferencia se guarda en este navegador; index.html la aplica antes de pintar
 * para que no haya un destello blanco al abrir la app de noche.
 */
import { useSyncExternalStore } from 'react'

export type Apariencia = 'claro' | 'oscuro' | 'sistema'
const CLAVE = 'vidriosystem.apariencia'
const consulta = () => window.matchMedia('(prefers-color-scheme: dark)')
const oyentes = new Set<() => void>()

export function leerApariencia(): Apariencia {
  const v = localStorage.getItem(CLAVE)
  return v === 'claro' || v === 'oscuro' ? v : 'sistema'
}

function aplicar() {
  const a = leerApariencia()
  const oscuro = a === 'oscuro' || (a === 'sistema' && consulta().matches)
  const raiz = document.documentElement
  // Sin transiciones durante el cambio: todo pasa de golpe, como en macOS.
  raiz.classList.add('cambiando-tema')
  raiz.classList.toggle('dark', oscuro)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0d0d0f' : '#f5f5f7')
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.remove('cambiando-tema')))
  oyentes.forEach((o) => o())
}

export function cambiarApariencia(a: Apariencia) {
  if (a === 'sistema') localStorage.removeItem(CLAVE)
  else localStorage.setItem(CLAVE, a)
  aplicar()
}

/** Llamar una vez al arrancar: sigue al sistema si la preferencia es «automática». */
export function iniciarTema() {
  aplicar()
  consulta().addEventListener('change', () => leerApariencia() === 'sistema' && aplicar())
}

const suscribir = (o: () => void) => (oyentes.add(o), () => oyentes.delete(o))

/** Preferencia elegida y si ahora mismo se ve oscuro (para gráficos que no leen CSS). */
export function useApariencia() {
  const apariencia = useSyncExternalStore(suscribir, leerApariencia)
  const oscuro = useSyncExternalStore(suscribir, () => document.documentElement.classList.contains('dark'))
  return { apariencia, oscuro }
}
