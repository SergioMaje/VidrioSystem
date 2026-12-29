# Regresión de la API de DB Factus (sandbox)

Prueba contra el **sandbox** de DB Factus (`https://dbfactus.com/api/v1`) los fallos que
encontramos y listamos en `docs/DBFACTUS-PRUEBAS.md` (puntos 1 a 13), más unos casos de control.
Sirve para saber, cuando DB Factus avise que corrigió algo, qué quedó **ARREGLADO** y qué
**SIGUE IGUAL**.

## Cómo correrlo

```
node scripts/dbfactus/regresion.mjs
```

- Necesita `DBFACTUS_LLAVE=dbf_test_...` en `supabase/functions/.env` (o como variable de entorno).
  Si la llave no empieza por `dbf_test_`, el script se niega a correr: solo sandbox.
- **Gasta documentos de prueba** (~30 peticiones: emite una factura y notas sobre ella). No tienen
  validez fiscal ni cobro, pero consumen numeración del sandbox.
- Va de a una petición con 3,5 s de pausa; tarda unos 2 minutos. No hacer pruebas de carga.
- Por cada caso imprime lo esperado, lo que respondió y el veredicto. Al final, un resumen.
  Sale con código 1 si algo sigue igual o falla.
- El detalle JSON queda en `scripts/dbfactus/salida/` (ignorada por git). La llave sale como `***`.

`dbf.mjs` es un cliente suelto para sondear a mano: `node scripts/dbfactus/dbf.mjs GET /cuenta`.
