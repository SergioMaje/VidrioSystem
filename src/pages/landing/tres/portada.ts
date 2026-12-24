import { Color, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, SRGBColorSpace, TextureLoader, type Texture } from 'three'
import { suavizar, tramo } from '../useAvanceScroll'
import { losa, Marco, paredConVano, seccionRiel } from './geometria'
import { azar, crearVidrio, lienzo } from './materiales'
import type { Constructor, Encuadre } from './motor'
import { pantallaCotizaciones } from './papeles'
import { desagues, Hoja, lamina, sol, tornillo } from './piezas'
import dia from './img/ciudad-dia.webp'
import noche from './img/ciudad-noche.webp'

/** Alto de la ventana en metros y distancia de quien mira. */
const ALTO = 2.4
const LEJOS = 4.2
const FONDO = -14

export interface Paisaje extends Texture {
  /** `razon`: ancho sobre alto. `horizonte`: su altura en la foto, de abajo (0) a arriba (1). `centro`: dónde están las torres, de izquierda a derecha. */
  userData: { razon: number; horizonte: number; centro: number }
}

/** La ciudad vista desde un piso alto. Imágenes generadas, estilo Medellín: de día y de noche con el mismo encuadre. */
export const cargarPaisaje = async (deNoche: boolean): Promise<Paisaje> => {
  const t = await new TextureLoader().loadAsync(deNoche ? noche : dia) as Texture as Paisaje
  t.userData = { razon: t.image.width / t.image.height, horizonte: 0.575, centro: 0.622 }
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Lo que tarda la bruma en despejarse al llegar (ms). */
const DESPEJA = 2300

/** Nubes en una textura pequeña que se repite: calcularlas en cada píxel le cuesta mucho a una gráfica integrada. */
const nubes = () => {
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
const AIRE = `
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

/**
 * La corrediza de la portada. La página manda en la composición: cada perfil toma la medida y el
 * lugar de su elemento en HTML, y por eso el título queda pegado al vidrio en cualquier pantalla.
 */
export const portada = (alCierre: boolean): Constructor => async (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.75 : 0.85
  const camara = new PerspectiveCamera(32, 1.6, 0.1, 60)
  const esNoche = alCierre || pal.oscuro

  // De día, el cierre empieza con sol y atardece mientras la ventana se cierra.
  const atardece = alCierre && !pal.oscuro
  const [mapa, anochecer] = await Promise.all([cargarPaisaje(esNoche && !atardece), atardece ? cargarPaisaje(true) : null])
  const mapaDeDia = !esNoche || atardece
  const paisaje = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: mapa, toneMapped: false }))
  const uTarde = { value: 0 }
  // Como propiedad del material, el motor la sube a la gráfica antes de llegar a esta escena.
  if (anochecer) Object.assign(paisaje.material, { anochecer })
  const uBruma = { value: 0 }
  const tNubes = nubes()
  const uNube = { value: 0 }
  // Sin esta clave, la portada y el cierre compartirían un solo sombreador y no atardecería.
  paisaje.material.customProgramCacheKey = () => `paisaje-${mapaDeDia}-${!!anochecer}-${pal.oscuro}`
  paisaje.material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTarde, uBruma, uNube, uAnochecer: { value: anochecer }, uManchas: { value: tNubes } })
    s.fragmentShader = s.fragmentShader.replace('void main() {', AIRE).replace('#include <map_fragment>', `
  float lejania = smoothstep(0.24, 0.6, vMapUv.y);
  // Con bruma también se pierde el foco: se lee la foto desde sus copias más pequeñas.
  vec3 cruda = texture2D(map, vMapUv, uBruma * 5.0).rgb;
  vec3 dia = ${mapaDeDia ? 'airear(cruda, vMapUv, lejania)' : 'cruda'};
${anochecer ? `
  vec3 tarde = texture2D(uAnochecer, vMapUv).rgb;
  // Primero cae la luz; las ventanas y las calles se encienden después, cada cuadra a su hora.
  float foco = smoothstep(0.02, 0.2, tarde.r - cruda.r * 0.62) * smoothstep(0.605, 0.57, vMapUv.y);
  float hora = 0.5 + 0.4 * fract(sin(dot(floor(vMapUv * vec2(150.0, 84.0)), vec2(127.1, 311.7))) * 43758.5453);
  float cielo = smoothstep(0.0, 0.85, uTarde);
  float luces = smoothstep(hora - 0.05, hora + 0.05, uTarde);
  vec3 apagada = min(tarde, dia * vec3(0.34, 0.32, 0.42));
  dia = mix(dia, mix(tarde, mix(apagada, tarde, luces), foco), cielo);` : ''}
  // La niebla se levanta de cerca hacia lejos.
  float niebla = smoothstep(0.0, 1.0, uBruma * (0.75 + 0.7 * lejania) + (manchas(vMapUv * vec2(4.0, 7.0) + uNube) - 0.5) * 0.35 * uBruma);
  diffuseColor.rgb *= mix(dia, ${pal.oscuro ? 'vec3(0.075, 0.08, 0.13)' : 'vec3(0.78, 0.86, 0.94)'}, niebla * 0.8);`)
  }
  if (pal.oscuro) paisaje.material.color = new Color(0.86, 0.86, 0.9)
  escena.add(paisaje)

  const luz = sol(escena, pal, -2.4, 3, 3.4, 3.4, esNoche ? 1.5 : 2.2, esNoche ? '#ffd3a6' : '#fff6ea')
  const sol0 = { color: new Color('#fff6ea'), fuerza: luz.intensity * (2.2 / 1.5) }
  const sol1 = { color: luz.color.clone(), fuerza: luz.intensity }
  luz.shadow.radius = 5
  luz.shadow.normalBias = 0.03

  const muro = new Mesh(undefined, kit.pared(pal.pared, 0.6))
  muro.receiveShadow = true
  const ventana = new Group()
  escena.add(muro, ventana)

  const pantalla = new Group()
  escena.add(pantalla)

  let firma = ''
  let ancho = 0
  let corre: Hoja
  let correX = 0
  let seguro: Group
  let recorrido = 0
  let movil = false
  let destino = { x: 0, y: 0 }
  /** Cuánto baja la pantalla para que, con la ventana cerrada, solo se asome su parte de arriba. */
  let baja = 0
  /** Llegada: 0 con bruma, 1 despejado. */
  let llegada = alCierre ? 1 : 0
  let nacio = 0
  let k = 1

  const tSello = lienzo(512, 128, (c) => {
    c.fillStyle = c.strokeStyle = 'rgba(255,255,255,.72)'
    c.lineWidth = 4
    c.beginPath()
    c.roundRect(6, 6, 500, 116, 16)
    c.stroke()
    c.textAlign = 'center'
    c.font = '600 44px "Segoe UI", system-ui, sans-serif'
    c.fillText('VIDRIO TEMPLADO', 256, 58)
    c.font = '500 34px "Segoe UI", system-ui, sans-serif'
    c.fillText('6 mm', 256, 101)
  })
  const vidrioMate = kit.esmerilado.clone()
  vidrioMate.roughness = 0.56
  // La hoja que corre es transparente: la ciudad se ve desde que abre la página. Es áspera para la
  // luz del estudio, que si no quema la pantalla blanca de atrás; el reflejo lo pone la franja.
  const claro = crearVidrio('#8fb9b6', 0.06, alCierre ? 1.05 : 1.9)
  claro.roughness = 0.9
  const velo = new MeshBasicMaterial({ color: pal.oscuro ? '#0f1215' : '#ffffff', transparent: true, opacity: pal.oscuro ? 0.55 : 0.58, depthWrite: false, toneMapped: false })

  /** Rehace la ventana cuando cambia el tamaño de la página. */
  const construir = (e: Encuadre) => {
    const q = (s: string) => e.raiz.querySelector<HTMLElement>(s)!
    const caja = q('.lp-fijo').getBoundingClientRect()
    const vano = q('.lp-vano')
    const rv = vano.getBoundingClientRect()
    const fijaEl = q('.lp-fija')
    const correEl = q('.lp-corre')
    const uiEl = q('.lp-pantalla')
    const ui = uiEl.getBoundingClientRect()
    movil = window.innerWidth < 900
    ancho = caja.width
    k = ALTO / caja.height
    const X = (px: number) => (px - caja.width / 2) * k
    const Y = (py: number) => (caja.height / 2 - py) * k
    // Los rectángulos de las hojas van con offset*: así no cuentan el corrimiento de la animación.
    const rect = (el: HTMLElement) => {
      const x = rv.left - caja.left + el.offsetLeft
      const y = rv.top - caja.top + el.offsetTop
      return { cx: X(x + el.offsetWidth / 2), cy: Y(y + el.offsetHeight / 2), w: el.offsetWidth * k, h: el.offsetHeight * k }
    }
    const v = { cx: X(rv.left - caja.left + rv.width / 2), cy: Y(rv.top - caja.top + rv.height / 2), w: rv.width * k, h: rv.height * k }

    ventana.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose() })
    ventana.clear()
    pantalla.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); if (o.material instanceof MeshBasicMaterial) o.material.map?.dispose() } })
    pantalla.clear()
    muro.geometry.dispose()

    // El marco mide lo que deja el HTML alrededor del vano.
    const g = parseFloat(getComputedStyle(q('.lp-marco')).paddingBottom) * k
    muro.geometry = paredConVano(14, 8, { x: v.cx, y: v.cy, w: v.w + g * 2 - 0.01, h: v.h + g * 2 - 0.01 }, 0.22)
    muro.position.z = 0.055
    const marco = new Marco(seccionRiel(g, 0.17, movil ? [-0.03] : [0.036, -0.036]), kit.aluminio, v.w + g * 2, v.h + g * 2)
    marco.position.set(v.cx, v.cy, 0)
    ventana.add(marco)

    const perfil = parseFloat(getComputedStyle(correEl).borderLeftWidth) * k
    const f = rect(fijaEl)
    const c = rect(correEl)
    const fija = new Hoja(kit, f.w, f.h, perfil, 0.05, vidrioMate)
    fija.position.set(f.cx, f.cy, 0.036)
    const pelicula = new Mesh(new PlaneGeometry(f.w - perfil * 2, f.h - perfil * 2), velo)
    pelicula.position.z = 0.005
    fija.add(pelicula)
    corre = new Hoja(kit, c.w, c.h, perfil, 0.05, claro)
    corre.position.set(c.cx, c.cy, movil ? 0 : -0.036)
    correX = c.cx
    // Mismo cálculo que el CSS: deja a la vista solo el perfil de la manija.
    recorrido = perfil * (movil ? 1 : 2) - c.w
    if (movil) {
      // En vertical la hoja de arriba es un montante fijo: un travesaño la separa de la que corre.
      const t = new Mesh(losa(v.w, g * 0.9, 0.12, 0.004), kit.aluminio)
      t.castShadow = true
      t.position.set(v.cx, c.cy + c.h / 2 + 0.004, 0)
      ventana.add(t)
    }

    // Manija embutida con su seguro.
    const alto = Math.min(0.34, c.h * 0.3)
    const mx = c.w / 2 - perfil / 2
    const placa = new Mesh(losa(perfil * 0.7, alto, 0.006, perfil * 0.34, 0.002), kit.herraje)
    placa.position.set(mx, 0, 0.027)
    const hueco = new Mesh(losa(perfil * 0.42, alto * 0.62, 0.004, perfil * 0.2, 0.001), kit.caucho)
    hueco.position.set(mx, -alto * 0.09, 0.0305)
    seguro = new Group()
    const palanca = new Mesh(losa(perfil * 0.2, alto * 0.24, 0.012, perfil * 0.09, 0.003), kit.acero)
    palanca.position.y = alto * 0.09
    palanca.castShadow = true
    seguro.add(palanca)
    seguro.position.set(mx, alto * 0.2, 0.037)
    corre.add(placa, hueco, seguro)
    for (const y of [-1, 1]) {
      const t = tornillo(perfil * 0.075, kit, y * 0.5)
      t.position.set(mx, y * alto * 0.455, 0.0315)
      corre.add(t)
    }
    // El sello que trae todo vidrio templado en una esquina.
    const sello = lamina(0.17, 0.0425, tSello)
    sello.position.set(-c.w / 2 + perfil + 0.12, c.h / 2 - perfil - 0.055, 0.008)
    corre.add(sello)
    desagues(marco, kit, 0.0853, -g * 0.6, v.w * 0.3, 0.045)
    ventana.add(fija, corre)

    // La pantalla del sistema: un panel delgado con marco de aluminio que flota afuera.
    const uw = ui.width * k
    const uh = ui.height * k
    const cuerpo = new Mesh(losa(uw + 0.02, uh + 0.02, 0.022, 0.05, 0.005), kit.aluminio)
    const cara = new Mesh(losa(uw, uh, 0.004, 0.042, 0.0008, 10), new MeshBasicMaterial({ map: pantallaCotizaciones(ui.width, ui.height, pal), toneMapped: false }))
    cara.position.z = 0.012
    const halo = lamina(uw * 1.35, uh * 1.5, kit.tSombra)
    halo.material.opacity = esNoche ? 0.55 : 0.4
    halo.material.toneMapped = false
    halo.position.set(0.03, -uh * 0.1, -0.12)
    halo.renderOrder = 0
    pantalla.add(halo, cuerpo, cara)
    destino = { x: X(ui.left - caja.left + ui.width / 2), y: Y(ui.top - caja.top + ui.height / 2) }

    // Se asoma hasta donde termina una fila entera: las cifras, o la primera cotización si no caben.
    const cifras = q('.lp-cifras').getBoundingClientRect()
    const corte = cifras.height ? cifras : uiEl.querySelector('li')?.getBoundingClientRect()
    const asoma = corte ? (corte.bottom - ui.top) * k : uh * 0.36
    baja = destino.y + uh / 2 - (c.cy - c.h / 2 + perfil + asoma + 0.055)

    // El paisaje cubre todo lo que se alcanza a ver, con el centro de la ciudad detrás de la hoja que se
    // abre y el horizonte cerca de la altura de los ojos, como se ve desde un rascacielos.
    const { razon, horizonte, centro } = mapa.userData
    const lejos = (LEJOS - FONDO) / LEJOS
    const ph = Math.max(ALTO * lejos * (movil ? 1.62 : 1.18), (ancho * k * lejos * 1.18) / razon)
    paisaje.scale.set(ph * razon, ph, 1)
    const libre = ph * razon - ancho * k * lejos * 1.08
    const x = movil ? ph * razon * (0.5 - centro) : destino.x * lejos + ph * razon * (0.5 - centro)
    paisaje.position.set(Math.max(-libre / 2, Math.min(libre / 2, x)), (0.5 - horizonte) * ph + (movil ? -1.5 : 1.4), FONDO)
  }

  return {
    escena,
    camara,
    exposicion: pal.oscuro ? 0.9 : 1,
    encuadrar(e) {
      const nueva = `${e.w}x${e.h}`
      if (nueva !== firma) { construir(e); firma = nueva }
      camara.fov = (2 * Math.atan(ALTO / 2 / LEJOS) * 180) / Math.PI
      camara.aspect = e.w / e.h
    },
    llegar(ahora, sinAnimar) {
      if (llegada >= 1) return false
      nacio ||= ahora
      llegada = sinAnimar ? 1 : Math.min(1, (ahora - nacio) / DESPEJA)
      return true
    },
    mover(p, raton) {
      const despeja = 1 - (1 - llegada) ** 3
      uBruma.value = 1 - despeja
      // El tiempo pasa rápido al llegar y después avanza con el scroll.
      uNube.value = (1 - despeja) * -1.1 + p * 0.9
      const abre = alCierre ? 1 - suavizar(tramo(p, 0.05, 0.75)) : suavizar(tramo(p, 0.06, 0.55))
      const gira = alCierre ? 1 - tramo(p, 0.75, 0.85) : tramo(p, 0, 0.1)
      if (atardece) {
        const t = suavizar(tramo(p, 0.04, 0.8))
        uTarde.value = t
        luz.color.lerpColors(sol0.color, sol1.color, t)
        luz.intensity = sol0.fuerza + (sol1.fuerza - sol0.fuerza) * t
      }
      corre.position.x = correX + abre * recorrido
      seguro.rotation.z = -gira * Math.PI
      const llega = alCierre ? 1 : 1 - (1 - tramo(p, 0.08, 0.62)) ** 3
      const z = -0.32 - (1 - llega) * 1.1
      const s = (LEJOS - z) / LEJOS
      pantalla.position.set(destino.x * s, (destino.y - (1 - llega) * (baja + (1 - suavizar(tramo(llegada, 0.25, 0.85))) * 0.9)) * s, z)
      pantalla.scale.setScalar(s)
      pantalla.rotation.set(raton.y * 0.03, raton.x * 0.05 - (1 - llega) * 0.04, 0)
      // La cámara se corre pero el plano del vidrio queda fijo en la página: se mueve la
      // profundidad (el paisaje, los perfiles, el panel) y el título no.
      const ex = raton.x * 0.24 + (1 - abre) * -0.1
      const ey = raton.y * -0.12
      const aZ = 0.036
      camara.position.set(ex, ey, LEJOS + aZ)
      const alto = ALTO / k
      camara.setViewOffset(ancho, alto, -ex / k, ey / k, ancho, alto)
    },
  }
}
