import { RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import { FRANJA, traerCiudad } from '../fotosCiudad'
import { azar, lienzo } from './materiales'

export interface Paisaje extends Texture {
  /** `razon`: ancho sobre alto. `horizonte`: su altura en la foto, de abajo (0) a arriba (1). `centro`: dónde están las torres, de izquierda a derecha. */
  userData: { razon: number; horizonte: number; centro: number }
}

const listas = new Map<boolean, Promise<Paisaje>>()

/**
 * La ciudad vista desde un piso alto. Imágenes generadas, estilo Medellín: de día y de noche con el
 * mismo encuadre. Todas las escenas comparten la misma textura: en la gráfica pesa unos 15 MB.
 */
export function cargarPaisaje(deNoche: boolean): Promise<Paisaje> {
  let lista = listas.get(deNoche)
  if (!lista) {
    lista = traerCiudad(deNoche).then((img) => {
      const t = new Texture(img) as Paisaje
      t.userData = { razon: img.naturalWidth / img.naturalHeight, horizonte: 0.575, centro: FRANJA ? 0.5 : 0.622 }
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 4
      t.needsUpdate = true
      return t
    })
    listas.set(deNoche, lista)
    lista.catch(() => listas.delete(deNoche))
  }
  return lista
}

/** Nubes en una textura pequeña que se repite: calcularlas en cada píxel le cuesta mucho a una gráfica integrada. */
export const nubes = () => {
  const n = 256
  const t = lienzo(n, n, (c) => {
    const r = azar(29)
    const capas = [[8, 0.62], [18, 0.27], [40, 0.11]].map(([lado, peso]) => ({ lado, peso, v: Array.from({ length: lado * lado }, r) }))
    const suave = (x: number) => x * x * (3 - 2 * x)
    const img = c.createImageData(n, n)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let total = 0
      for (const { lado, peso, v } of capas) {
        const [px, py] = [(x / n) * lado, (y / n) * lado]
        const [i, j] = [Math.floor(px), Math.floor(py)]
        const [fx, fy] = [suave(px - i), suave(py - j)]
        const en = (a: number, b: number) => v[(b % lado) * lado + (a % lado)]
        total += peso * ((en(i, j) * (1 - fx) + en(i + 1, j) * fx) * (1 - fy) + (en(i, j + 1) * (1 - fx) + en(i + 1, j + 1) * fx) * fy)
      }
      const k = (y * n + x) * 4
      img.data[k] = img.data[k + 1] = img.data[k + 2] = total * 255
      img.data[k + 3] = 255
    }
    c.putImageData(img, 0, 0)
  }, false)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** Aire entre quien mira y la ciudad: lo lejano se aclara y se enfría, y las nubes dejan su sombra al pasar. */
export const AIRE = `
uniform float uTarde, uBruma, uNube;
uniform sampler2D uAnochecer, uManchas;
float manchas(vec2 p) { return texture2D(uManchas, p * 0.125).r; }
vec3 airear(vec3 c, vec2 uv, float lejania) {
  float gris = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(gris), c, 0.93);
  // La sombra se aplasta hacia el horizonte, como cae sobre un valle.
  float nube = smoothstep(0.46, 0.68, manchas(vec2(uv.x * 4.2 + uNube, uv.y * 11.0 / (1.15 - uv.y))));
  c *= mix(vec3(1.0), vec3(0.6, 0.66, 0.76), nube * 0.46 * smoothstep(0.66, 0.54, uv.y));
  c *= mix(vec3(1.05, 1.02, 0.96), vec3(1.0), lejania);
  float aire = lejania * smoothstep(0.86, 0.62, uv.y);
  return mix(c, vec3(0.7, 0.8, 0.9), aire * 0.26);
}
void main() {`
