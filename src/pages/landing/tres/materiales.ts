import {
  AddEquation, BoxGeometry, CanvasTexture, Color, CustomBlending, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry,
  PMREMGenerator, RepeatWrapping, BackSide, Scene, ShaderChunk, SRGBColorSpace, type Texture, type WebGLRenderer,
} from 'three'

import type { Paisaje } from './portada'

/** Colores de cada tema: de día la luz entra; en oscuro es la misma sala de noche. */
export interface Paleta {
  oscuro: boolean
  pared: string
  piso: string
  papel: string
  tinta: string
  tinta2: string
  linea: string
  azul: string
  verde: string
  rojo: string
  naranja: string
}

export const CLARO: Paleta = {
  oscuro: false, pared: '#e9ebed', piso: '#d9dbdd', papel: '#ffffff', tinta: '#1d1d1f', tinta2: '#5f6266', linea: 'rgba(29,29,31,.1)',
  azul: '#0071e3', verde: '#28a745', rojo: '#e5352b', naranja: '#b25000',
}
export const OSCURO: Paleta = {
  oscuro: true, pared: '#30343a', piso: '#1a1c1f', papel: '#1f2124', tinta: '#f5f5f7', tinta2: '#a9acb1', linea: 'rgba(245,245,247,.13)',
  azul: '#2b90ff', verde: '#30d158', rojo: '#ff5c50', naranja: '#ffb340',
}

/** Azar con semilla: la textura sale igual en cada visita. */
export function azar(semilla: number) {
  let s = semilla
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

export function lienzo(w: number, h: number, dibujar: (c: CanvasRenderingContext2D) => void, color = true): CanvasTexture {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  dibujar(el.getContext('2d')!)
  const t = new CanvasTexture(el)
  if (color) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  return t
}

const repetir = (t: Texture, x: number, y: number) => {
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(x, y)
  return t
}

/** Líneas finas a lo largo del perfil, como las deja el dado al extruir el aluminio. */
function vetas() {
  return lienzo(256, 256, (c) => {
    const r = azar(11)
    c.fillStyle = '#808080'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.02 + r() * 0.07})`
      c.fillRect(r() * 256 - 60, Math.floor(r() * 256), 60 + r() * 256, 1)
    }
  }, false)
}

/** Pañete pintado: grano muy fino con manchas suaves. */
function panete() {
  return lienzo(512, 512, (c) => {
    const r = azar(7)
    c.fillStyle = '#808080'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 260; i++) {
      const x = r() * 512
      const y = r() * 512
      const t = 20 + r() * 70
      const tono = r() > 0.5 ? '255,255,255' : '0,0,0'
      const g = c.createRadialGradient(x, y, 0, x, y, t)
      g.addColorStop(0, `rgba(${tono},.06)`)
      g.addColorStop(1, `rgba(${tono},0)`)
      c.fillStyle = g
      for (const [dx, dy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
        c.setTransform(1, 0, 0, 1, dx, dy)
        c.fillRect(x - t, y - t, t * 2, t * 2)
      }
      c.setTransform(1, 0, 0, 1, 0, 0)
    }
    const d = c.getImageData(0, 0, 512, 512)
    for (let i = 0; i < d.data.length; i += 4) {
      const n = (r() - 0.5) * 34
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n
    }
    c.putImageData(d, 0, 0)
  }, false)
}

/** Sombra de contacto: donde algo se apoya, la luz no entra. */
function manchaSuave() {
  return lienzo(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(0,0,0,.8)')
    g.addColorStop(0.35, 'rgba(0,0,0,.42)')
    g.addColorStop(0.7, 'rgba(0,0,0,.1)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}

/**
 * Vidrio claro sin `transmission`, que obliga a dibujar la escena dos veces: el cuerpo casi no
 * tiñe y los reflejos se suman enteros (no se apagan con la transparencia), más fuertes de canto
 * (Fresnel). Encima refleja un ventanal imaginario detrás de quien mira, y ese brillo se corre
 * de verdad cuando la cámara o el vidrio se mueven.
 */
export function crearVidrio(color: string, opacidad: number, brillo: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    color, metalness: 0, roughness: 0.03, transparent: true, opacity: opacidad, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  })
  const uBrillo = { value: brillo }
  m.userData.brillo = uBrillo
  m.onBeforeCompile = (s) => {
    s.uniforms.uBrillo = uBrillo
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `uniform float uBrillo;
float azar2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pasada(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(azar2(i), azar2(i + vec2(1, 0)), f.x), mix(azar2(i + vec2(0, 1)), azar2(i + 1.0), f.x), f.y); }
float franja(float x, float a, float b, float f) { return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
void main() {`)
      .replace('#include <opaque_fragment>', `
  vec3 mundo = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  vec3 rebote = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  float fres = 0.04 + 0.96 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
  float lejos = 5.0 / max(abs(rebote.z), 0.12);
  vec2 q = mundo.xy + rebote.xy * lejos;
  float s = q.x + q.y * 0.42;
  float hoja = franja(s, -2.6, -0.9, 0.05) + franja(s, -0.72, -0.1, 0.05) * 0.7 + franja(s, 2.2, 3.4, 0.08) * 0.8;
  hoja *= smoothstep(-3.4, 1.8, q.y) * step(0.0, rebote.z * sign(cameraPosition.z - mundo.z + 1e-4));
  // Las pasadas del trapo: solo se alcanzan a ver donde pega la luz.
  float trapo = pasada(vec2(mundo.x * 5.0 + mundo.y * 9.0, mundo.y * 2.6 - mundo.x)) * 0.6 + pasada(mundo.xy * vec2(26.0, 7.0)) * 0.4;
  hoja *= 0.84 + 0.24 * trapo;
  vec3 reflejo = totalSpecular + vec3(0.93, 0.97, 1.0) * hoja * fres * uBrillo;
  // El vidrio limpio no blanquea lo de atrás: lo oscurece apenas, con su tinte.
  gl_FragColor = vec4(totalDiffuse * opacity * 0.3 + reflejo, mix(opacity, 1.0, fres));`)
  }
  return m
}

/**
 * Espejo: refleja una sala imaginaria con un ventanal y el paisaje. Usa el rayo reflejado, así que
 * la imagen se corre dentro del marco cuando el espejo gira.
 */
export function crearEspejo(paisaje: Paisaje, oscuro: boolean): MeshStandardMaterial {
  const { razon, horizonte, centro } = paisaje.userData
  const m = new MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.04 })
  m.onBeforeCompile = (s) => {
    s.uniforms.uPaisaje = { value: paisaje }
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform sampler2D uPaisaje;\nvoid main() {')
      .replace('#include <opaque_fragment>', `
  vec3 mundo = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
  vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  vec2 q = mundo.xy + r.xy * (4.2 / max(abs(r.z), 0.15));
  float luz = ${oscuro ? '0.16' : '0.62'};
  vec3 sala = mix(vec3(0.86, 0.78, 0.68) * luz * 0.7, vec3(1.0, 1.0, 1.0) * luz, smoothstep(-1.5, -1.42, q.y));
  sala *= 0.82 + 0.18 * smoothstep(-3.0, 2.5, q.y);
  vec2 v = (q - vec2(-3.35, -0.3)) / vec2(1.25, 0.72);
  vec2 borde = smoothstep(vec2(1.0), vec2(0.985), abs(v));
  float dentro = borde.x * borde.y;
  float marco = smoothstep(0.93, 0.915, abs(v.x)) * smoothstep(0.9, 0.88, abs(v.y)) * smoothstep(0.022, 0.034, abs(v.x));
  vec3 afuera = texture2D(uPaisaje, vec2(${centro.toFixed(3)} + v.x * 0.16, ${(horizonte - 0.03).toFixed(3)} + v.y * ${(0.0922 * razon).toFixed(3)})).rgb${oscuro ? ' * 0.85' : ' * 1.12'};
  sala = mix(sala, mix(vec3(0.3, 0.32, 0.34) * (luz + 0.3), afuera, marco), dentro);
  gl_FragColor = vec4(sala * vec3(0.95, 0.985, 0.975) + totalSpecular * 0.05, 1.0);`)
  }
  return m
}

/**
 * El reflejo de fábrica supone que las luces están infinitamente lejos, y una cara plana sale de un
 * solo gris. Aquí el estudio tiene tamaño: cada punto del perfil ve los ventanales desde su sitio y
 * el brillo se desliza a lo largo de la pieza, como en el metal de verdad.
 */
function reflejoCercano(m: MeshStandardMaterial): MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ShaderChunk.envmap_physical_pars_fragment
      .replace('vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );', `
      vec3 sitio = cameraPosition + inverseTransformDirection( - vViewPosition, viewMatrix ) * length( vViewPosition );
      vec3 sala = vec3( 3.4, 2.3, 3.4 );
      sitio = clamp( sitio, - sala * 0.86, sala * 0.86 );
      vec3 pared = ( sign( reflectVec ) * sala - sitio ) / ( abs( reflectVec ) + 1e-4 ) * sign( reflectVec );
      reflectVec = normalize( sitio + reflectVec * min( min( pared.x, pared.y ), pared.z ) );
      vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
      // Los ventanales no queman el metal: se alcanza a ver la ranura dentro del brillo.
      envMapColor.rgb *= 1.12 / ( 1.0 + 0.3 * max( envMapColor.r, envMapColor.b ) );`))
  }
  return m
}

/** Copia de un aluminio con su reflejo: `clone` no se lleva el cambio del sombreador. */
export const copiarAluminio = (m: MeshStandardMaterial) => reflejoCercano(m.clone())

/** Muros y pisos reciben menos luz de ambiente que el metal; si no, el piso se quema y no hay sombras. */
export const MATE = 'mate'

export type Kit = ReturnType<typeof crearKit>

/** Materiales y luz de ambiente que comparten todas las escenas. */
export function crearKit(render: WebGLRenderer) {
  const tVetas = repetir(vetas(), 1.2, 14)
  const tPanete = panete()
  const tSombra = manchaSuave()
  const pmrem = new PMREMGenerator(render)

  /** Estudio: una caja clara con ventanales de luz. De ahí sale lo que refleja el aluminio. */
  const ambiente = (oscuro: boolean) => {
    const s = new Scene()
    const base = new Color(oscuro ? '#1b2026' : '#a4a9ae')
    s.add(new Mesh(new BoxGeometry(14, 8, 14), new MeshBasicMaterial({ color: base, side: BackSide })))
    const panel = (x: number, y: number, z: number, w: number, h: number, fuerza: number, tono = '#ffffff') => {
      const p = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tono).multiplyScalar(fuerza), side: DoubleSide }))
      p.position.set(x, y, z)
      p.lookAt(0, 0, 0)
      s.add(p)
    }
    const k = oscuro ? 0.5 : 1
    panel(-5, 2.6, 4, 3.2, 4.6, 7 * k, '#fff8ee')
    panel(5.6, 1.4, 1.5, 1.1, 5.4, 5 * k, '#eaf3ff')
    panel(0, 3.9, 0, 6, 3, 4.5 * k)
    panel(1.5, 0.6, 6.6, 0.7, 5, 3.2 * k)
    panel(-3, -3.9, 0, 9, 9, oscuro ? 0.06 : 0.5, '#d8d4cd')
    // Paneles negros: sin algo oscuro que reflejar, el metal parece plástico gris.
    panel(3.2, 0.6, 6.2, 1.5, 6, 0.02)
    panel(-6.4, 0, -1, 2.4, 6, 0.03)
    const t = pmrem.fromScene(s, 0.025).texture
    s.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose() } })
    return t
  }

  const metal = (color: string, roughness: number, extra = {}) =>
    reflejoCercano(new MeshStandardMaterial({ color, metalness: 1, roughness: roughness * 1.9, roughnessMap: tVetas, bumpMap: tVetas, bumpScale: 0.07, ...extra }))

  return {
    tPanete, tSombra, ambiente, repetir,
    aluminio: metal('#e6e8ea', 0.27),
    aluminioMate: metal('#c9cdd1', 0.42),
    herraje: new MeshStandardMaterial({ color: '#17191b', metalness: 0.65, roughness: 0.36 }),
    acero: new MeshStandardMaterial({ color: '#e6e8ea', metalness: 1, roughness: 0.2 }),
    caucho: new MeshStandardMaterial({ color: '#2a2c2e', metalness: 0, roughness: 0.82 }),
    vidrio: crearVidrio('#8fb9b6', 0.11, 3),
    canto: new MeshStandardMaterial({ color: '#2f9c86', metalness: 0, roughness: 0.12, emissive: '#1c7a66', emissiveIntensity: 0.32, transparent: true, opacity: 0.86 }),
    /** Vidrio esmerilado de verdad: desenfoca lo que tiene detrás. Solo en las escenas que lo necesitan. */
    esmerilado: new MeshPhysicalMaterial({ color: '#f4fbfb', metalness: 0, roughness: 0.5, transmission: 1, thickness: 0.03, ior: 1.3, specularIntensity: 0.7 }),
    pared: (color: string, rep = 1, fuerza = 0.5) => {
      const t = tPanete.clone()
      return new MeshStandardMaterial({ color, roughness: 0.94, metalness: 0, bumpMap: repetir(t, rep, rep), bumpScale: fuerza, envMapIntensity: 0.34, name: MATE })
    },
  }
}

/** Plano con sombra de contacto para poner bajo un objeto. */
export function sombraContacto(kit: Kit, w: number, d: number, fuerza: number): Mesh {
  const m = new Mesh(new PlaneGeometry(w, d), new MeshBasicMaterial({ map: kit.tSombra, transparent: true, opacity: fuerza, depthWrite: false }))
  m.rotation.x = -Math.PI / 2
  m.renderOrder = 1
  return m
}
