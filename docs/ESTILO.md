# Estilo de VidrioSystem

Desde el PR #94 la app de las vidrierías y el panel `/plataforma` siguen el **estilo de Apple**:
vidrio, controles y movimiento del sistema, palabras sencillas y un modo oscuro que funciona
en todas las pantallas. **Toda pantalla nueva o modificada debe seguir esta guía.**

La idea de fondo: quien usa la app atiende un mostrador o está en el taller, muchas veces
desde el celular. Tiene que entender todo de un vistazo, sin palabras técnicas y sin
deslizar la pantalla hacia el lado.

---

## 1. Textos

- **Sin tecnicismos.** Se dice Inicio (no Dashboard), materiales, existencias (no stock)
  y Descargar (no Exportar). Si un vidriero no lo diría, no va en pantalla.
- **Frases normales, sin MAYÚSCULAS sostenidas**, ni en rótulos ni en títulos de columna.
- **Comillas «»** y puntos suspensivos tipográficos (`…`, no `...`).
- **Fechas** como «2 dic 2026», con `formatFecha` / `formatFechaHora` de `src/lib/utils.ts`.
  Dinero con `formatCOP` y cantidades con `formatMiles` / `formatCantidad`.
- **Errores de la base traducidos** con `mensajeError(err, 'No se pudo guardar')`. Nunca se
  muestra el texto crudo de Postgres.
- Un listado vacío lo dice en palabras («Esta cotización no tiene ítems»). No basta con una
  tabla en blanco.

## 2. Colores y modo oscuro

La app tiene apariencia **Clara, Oscura o Automática** (menú del avatar, `src/lib/tema.ts`).
El modo oscuro solo cambia variables CSS de `src/index.css`, así que **únicamente funciona si
se usan los colores del tema**:

| Para | Usar | Nunca |
|---|---|---|
| Fondo de tarjetas, menús, diálogos | `bg-superficie` (con `/80`, `/95`…) | `bg-white` |
| Textos y grises | `text-gris-900` (tinta), `text-gris-500` (secundario), `gris-50…900` | `text-black`, `slate-*`, `gray-*` |
| Líneas finas | `border-gris-900/[0.06]`, `divide-gris-900/[0.06]` | `border-gray-200` |
| Color de acento o fondo | `apple-azul`, `apple-verde`, `apple-rojo`, `apple-naranja`, `apple-morado`, `apple-indigo` | `blue-500`, `#hex` sueltos |
| Texto en color | la variante `-texto`: `text-apple-rojo-texto`, `text-apple-verde-texto`… | `text-apple-rojo` en texto pequeño (no se lee) |

Después de un cambio visual, revisa la pantalla también en **Oscuro**.

## 3. Estados y cifras

- **Estados con punto de color y texto**, sin cápsula. Dentro de una tabla basta con usar
  `<Badge variant="…">`: el CSS lo convierte en punto y texto. Fuera de tablas, usa un punto
  `h-2 w-2 rounded-full` junto al texto.
- `secondary` es gris (lo neutro o terminado), `success` verde, `warning` naranja y
  `destructive` rojo. El color se reserva para lo que exige atención.
- **Cifras con la fuente del sistema y `tabular-nums`**, nunca con letra monoespaciada.
- Un cero no lleva signo (no «-$0») y va en gris.
- Varias cifras juntas van en **`FranjaCifras`**, una sola franja con líneas finas, y no en
  tarjetas sueltas. Cada cifra puede llevar una `nota` que diga qué cambió o qué falta, y
  `tono` solo cuando importa (lo vencido, lo que falta).

## 4. Celular

Todas las pantallas se prueban a **375 px y 390 px** de ancho. Reglas:

- **Nada se desliza hacia el lado.** Nada más ancho que 375 px.
- **Las tablas pasan a ser listas** bajo `md`, como en Mail o Contactos, con
  `ListaMovil` + `FilaMovil` (`src/components/shared/ListaMovil.tsx`). La `<table>` se oculta
  con `hidden md:block`. Ejemplo: `src/pages/clientes/ClientesPage.tsx`.
- Si la tabla se queda en el celular, las columnas secundarias llevan
  `hidden sm:table-cell` y su dato se muestra debajo del principal, en `text-gris-500`.
- **Los botones bajan de línea** (`flex-wrap`) en vez de salirse. En encabezados apretados,
  la acción secundaria queda solo con el ícono (p. ej. Imprimir).
- Usa `100dvh`, no `100vh`, para que la barra del navegador no corra la página.
- Los campos ya tienen 16 px en el celular (`index.css`) para que iOS no haga zoom: no les bajes la letra.
- Diálogos con `grid-cols-[minmax(0,1fr)]` para que el contenido no los ensanche.

Para probar en un celular real durante el desarrollo, abre la app por la IP de tu PC en la
red. Vite pasa las peticiones a la base local por `/supabase-local`.

## 5. Listas largas y datos

- **Supabase corta toda consulta en 1.000 filas, también en producción, y no avisa.** Las
  listas y los reportes que puedan pasar de ahí se piden con `traerTodo`
  (`src/lib/traerTodo.ts`), con un orden estable y único:

  ```ts
  const filas = await traerTodo((desde, hasta) =>
    supabase.from('clientes').select('id, nombre').order('nombre').order('id').range(desde, hasta))
  ```

- Se piden **solo las columnas que se muestran**, no `select('*')`, en listas grandes.
- Las listas largas muestran 50 filas con **«Ver 50 más»** (`useMostrarMas` + `MostrarMas`).
  Nada de scroll infinito.
- Para ids en el navegador se usa `src/lib/uuid.ts`, **no `crypto.randomUUID`**, que no existe
  sin https ni en iPhones con iOS < 15.4.
- Los formularios limitan cada campo al tope de la base (`maxLength`, mínimos y máximos) y
  explican el límite.

## 6. Componentes para reusar

Antes de crear algo, revisa si ya existe:

| Componente | Dónde | Para qué |
|---|---|---|
| `FranjaCifras` | `components/shared` | Cifras resumen de una página |
| `ListaMovil`, `FilaMovil` | `components/shared` | Tablas en el celular |
| `MostrarMas` + `useMostrarMas` | `components/shared`, `hooks` | «Mostrando 50 de N» y «Ver 50 más» |
| `CampoFecha` | `components/shared` | Elegir fechas |
| `LoadingSpinner` | `components/shared` | Indicador de carga de Apple |
| `FondoApple`, `Marca` | `components/shared` | Fondo de acceso y panel, logo |
| `SelectorApariencia` | `components/shared` | Claro, Oscuro, Automático |
| `ConfirmDialog` | `components/shared` | Confirmar acciones, con texto claro de qué pasa |
| `Button`, `Badge`, `Tabs`, `Input`… | `components/ui` | Ya vienen con el estilo, no los sobrescribas con colores fijos |
| `contacto.ts` | `lib` | Iniciales del avatar y formato de teléfono y documento |

En `Button`, la variante `default` (azul) se usa para **una sola acción principal por
pantalla**. Lo demás va en `outline`, `secondary` o `ghost`.

La ficha de un cliente sigue el modelo de **Contactos**: avatar con iniciales y botones de
Llamar, WhatsApp y Correo.

## 7. Antes de abrir un PR con cambios visuales

- [ ] Sin `bg-white`, `gray-*`, `slate-*` ni colores `#hex` sueltos en el código nuevo.
- [ ] Revisado en Claro y en Oscuro.
- [ ] Revisado a 375 px: nada se sale y nada se desliza hacia el lado.
- [ ] Textos sin tecnicismos, con comillas «» y fechas «2 dic 2026».
- [ ] Listas que pueden crecer: `traerTodo` y «Ver 50 más».
