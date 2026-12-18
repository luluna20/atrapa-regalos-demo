# Gran Carrera Navideña de Motos 🏍️🎄

Carrera automática con un carril por participante (hasta 15). El jefe registra a todos desde su celular, elige en secreto quién no puede ganar y arranca la carrera. El ganador se sortea en el servidor entre los demás.

## Arrancar (portátil conectado al TV)

**Windows:** instala Node.js (nodejs.org), doble clic en `iniciar.bat`, escribe la clave del jefe. Se abre el TV solo.
**Mac / Linux:** `npm install --omit=dev && ADMIN_PASSWORD=tuclave npm start`

La consola muestra dos direcciones:
- **Televisor:** `http://localhost:3000/tv` → toca la pantalla una vez (música + pantalla completa).
- **Panel del jefe:** `http://IP-DEL-PORTATIL:3000/jefe` → desde el celular, conectado a la **misma WiFi**. Si Windows pregunta por el firewall, dale "Permitir".

## Usar el panel

1. Escribe el nombre, toma la foto (Cámara) y ajusta la cara arrastrando y con el deslizador. **Agregar**.
2. Marca **No puede ganar** en una persona (opcional, máximo una). Solo lo ve el panel.
3. Elige duración (hay una **prueba de 1 minuto**) y **Iniciar**: presentación de pilotos → 3, 2, 1 → carrera → ¡TENEMOS GANADOR!
4. **Reiniciar** vuelve a la pantalla inicial con los mismos participantes. ✏️ corrige, 🗑 elimina.

## Cómo funciona el sorteo

Al iniciar, el servidor sortea al ganador con `crypto.randomInt` entre todos menos el excluido y arma la carrera para que llegue primero. El excluido recibe más obstáculos, mezclados con los de todos. El TV solo recibe posiciones y nunca la exclusión. Los datos quedan en `data/` (bórralos al terminar la fiesta).

`node test/plan.js` corre 300 sorteos y comprueba que el excluido nunca gane.
