# Mapa de diseno visual — Demon-Snike

Guia para organizar cambios de presentacion sin alterar sistemas de juego.

## 1. Mapa de componentes visuales

```mermaid
flowchart LR
  subgraph Vistas["Vistas de la interfaz"]
    Home["Inicio / arena en vivo"]
    Skins["Coleccion de pieles"]
    Campaign["Mapa de campana"]
    Play["Partida"]
  end

  subgraph Juego["Renderizado Canvas en game.js"]
    Frame["draw(t)"]
    Terrain["buildBG + terreno y limites"]
    Player["drawDemon: serpiente del jugador"]
    Enemies["Snake.drawBone: enemigos y jefes"]
    Radar["drawRadar: radar de arena"]
  end

  subgraph UI["Renderizado DOM y estilos"]
    SkinList["renderSkins / tarjetas"]
    Preview["paintSkinThumbs / drawSkinPreview"]
    CampaignMap["renderCampaign / nodos de nivel"]
    CSS["styles.css"]
  end

  Home --> Frame
  Play --> Frame
  Frame --> Terrain
  Frame --> Player
  Frame --> Enemies
  Frame --> Radar
  Skins --> SkinList --> Preview --> Player
  Campaign --> CampaignMap
  CSS -. presenta .-> Home
  CSS -. presenta .-> Skins
  CSS -. presenta .-> Campaign
  CSS -. presenta .-> Radar
```

La coleccion y la partida comparten `drawDemon`; los enemigos y jefes usan
`Snake.drawBone`. El escenario de la arena, el radar y el mapa de campana son
superficies diferentes y se deben disenar por separado.

## 2. Cobertura de pieles y siluetas actuales

```mermaid
flowchart TD
  Catalogo["17 pieles existentes"] --> Especies["drawDemon / SPECIES_KIND"]
  Especies --> Ember["ember: Carmesi"]
  Especies --> Frost["frost: Escarcha, Glaciar"]
  Especies --> Venom["venom: Veneno, Toxina radiante"]
  Especies --> Ocean["ocean: Abismo"]
  Especies --> Fallen["fallen: Caido, Vacio"]
  Especies --> Bloodmoon["bloodmoon: Luna sangrienta"]
  Especies --> Generic["generic: Amatista, Oro solar, Rosa espectral, Infierno, Tormenta, Celestial, Neon, Reliquia antigua"]
  Ember --> Preview["La misma silueta se muestra en coleccion y partida"]
  Frost --> Preview
  Venom --> Preview
  Ocean --> Preview
  Fallen --> Preview
  Bloodmoon --> Preview
  Generic --> Preview
```

Los alias comparten familia visual; las pieles genericas comparten anatomia y
se diferencian principalmente por color. Esta clasificacion sirve para planear
una identidad visual reconocible para cada piel sin cambiar sus identificadores.

## 3. Separacion entre presentacion y sistemas protegidos

```mermaid
flowchart LR
  Visual["Cambios permitidos: formas, paletas, detalles, terreno, interfaz, CSS"] --> Render["Funciones de dibujo y estilos"]
  Render --> Screen["Lo que ve el jugador"]
  Systems["Sistemas protegidos: login, guardados, mecanicas, monedas y progresion"] -. solo lectura .-> Render
  Rule["No cambiar estado, reglas, precios, compras ni datos persistidos"] -. limite .-> Visual
```

Al tocar `game.js`, limitar cada cambio a las funciones de dibujo. Mantener sin
cambios el catalogo, los precios, la seleccion/equipamiento, las colisiones,
el movimiento, la IA y la persistencia.

## 4. Orden de trabajo propuesto

```mermaid
flowchart TD
  A["1. Acordar direccion artistica y alcance del mapa"] --> B["2. Definir guia visual: paleta, materiales y siluetas"]
  B --> C["3. Disenar las serpientes y comparar las 17 pieles"]
  C --> D["4. Disenar la arena: terreno, bordes y lectura del radar"]
  D --> E["5. Disenar por separado el mapa de campana, si entra en alcance"]
  E --> F["6. Revisar coleccion y partida en escritorio y movil"]
  F --> G["7. Validar que el cambio es visual y ejecutar comprobaciones"]
```

### Criterios de aceptacion

- Cada piel se distingue visualmente y conserva su ID, precio y estado actual.
- La vista previa coincide con el aspecto de la criatura durante la partida.
- Los cambios del mapa mejoran la lectura sin ocultar serpientes, enemigos o HUD.
- La presentacion se mantiene legible en escritorio, movil y movimiento reducido.
- No cambian login, guardados, mecanicas, monedas, progresion ni comportamiento.

## 5. Direccion artistica acordada

Mezcla de las cuatro referencias seleccionadas:

- **Base:** conservar la identidad actual de Demon-Snike.
- **Criaturas:** fantasia oscura, anatomias demoniacas y siluetas claras.
- **Arena:** terreno natural con hierba, piedra y variacion organica.
- **Interfaz:** detalles neón y tecnologicos como acento, no como ruido visual.

```mermaid
flowchart LR
  Base["Identidad actual"] --> Sistema["Lenguaje visual comun"]
  Oscuro["Fantasia oscura: sombras y siluetas"] --> Sistema
  Natural["Naturaleza: hierba, piedra y terreno"] --> Arena["Arena legible"]
  Sistema --> Serpientes["17 pieles con identidad propia"]
  Sistema --> HUD["Radar e interfaz neón"]
  Oscuro --> Serpientes
  Natural --> Sistema
  Neon["Neón: acentos y estados importantes"] --> HUD
  Neon --> Serpientes
```

Jerarquia de lectura: jugador y enemigos primero; terreno y limites despues;
efectos luminosos al final. El neón debe ayudar a reconocer elementos, no
disfrazar sus siluetas.

## 6. Guia de identidad para las 17 pieles

Estas son propuestas de diferenciacion visual; no cambian los IDs ni las
funciones de cada piel.

| Piel | Rasgo visual propuesto |
| --- | --- |
| Carmesi | Hueso oscuro, brasas rojas y silueta demoniaca base |
| Escarcha | Hielo facetado y filos cristalinos azul claro |
| Veneno | Placas organicas y marcas toxicas verde acido |
| Amatista | Cristales violetas y reflejos minerales |
| Oro solar | Placas metalicas y filigrana dorada |
| Abismo | Aletas espectrales y corrientes azul-violeta |
| Rosa espectral | Curvas petaloides y brillo rosado tenue |
| Vacio | Fragmentos dispersos y aura violeta profunda |
| Toxina radiante | Espinas y marcas bioluminiscentes verdes |
| Infierno | Cuernos y grietas de magma naranja-rojo |
| Glaciar | Armadura de hielo mas gruesa, distinta de Escarcha |
| Tormenta | Espinas angulares y trazos electricos azulados |
| Luna sangrienta | Hoz lunar, hueso carmesi y halo rojo |
| Celestial | Aro, marcas rúnicas y luz marfil |
| Neon | Bandas segmentadas y contorno cian-magenta |
| Reliquia antigua | Placas erosionadas y glifos de piedra/metal |
| Caido | Silueta rota, asimetria marcada y resplandor violeta |

Las pieles que hoy comparten una familia de dibujo (por ejemplo Escarcha y
Glaciar) necesitan al menos un rasgo reconocible propio para que la coleccion
completa se sienta variada.

La anatomia incorpora espinas dorsales irregulares y cuernos de distinto
tamano, con orientacion estable por criatura. Esto refuerza la asimetria y la
lectura demoniaca sin alterar colisiones, hitboxes ni la identidad de cada piel.

## 7. Plano de las superficies del mapa

```mermaid
flowchart TD
  Arena["Arena de juego"] --> Ground["Suelo natural: hierba, piedra y variacion"]
  Arena --> Border["Limite fantastico: visible, sin invadir el campo"]
  Arena --> Gameplay["Mantener despejadas las siluetas y efectos de combate"]
  Radar["Radar / minimapa"] --> Player["Jugador: icono de maximo contraste"]
  Radar --> Threats["Enemigos y jefes: formas/colores distinguibles"]
  Radar --> Language["Marco e indicadores coherentes con el HUD neón"]
  Campaign["Mapa de campana"] --> Route["Ruta facil de seguir"]
  Campaign --> States["Conservar la lectura de estados y jefes"]
  Campaign --> Responsive["Orden adaptable a movil y escritorio"]
```

El suelo usa una textura procedural amplia, con densidad de detalle proporcional
al area y formas que se envuelven en los bordes. Las manchas esmeralda, los
grupos de hierba y los claros mantienen el color vivo sin crear una cuadricula.
La paleta prioriza verdes esmeralda, lima y jade, con flores pequeñas en tonos
amarillos, rosas y violetas. Hay alturas variadas, hojas y piedras discretas;
las huellas de las serpientes son temporales y se desvanecen.

```mermaid
flowchart LR
  Patches["Manchas y claros"] --> Grass["Alturas y colores vivos"]
  Grass --> Details["Hojas, piedras y flores escasas"]
  Zones["Variacion esmeralda, lima y jade"] --> Grass
  Movement["Paso de serpientes"] --> Tracks["Hierba aplanada temporal"]
  Tracks --> Fade["Desvanecimiento gradual"]
```

## 8. Eclipse Absoluto — direccion visual

```mermaid
flowchart LR
  Wake["Despertar"] --> Disk["Disco de acrecion y chorros"]
  Disk --> Lens["Lente: escena refractada y ecos de imagen"]
  Lens --> Orbit["Plasma turbulento y destellos irregulares"]
  Orbit --> Jets["Chorros con frentes de choque"]
  Jets --> Collapse["Contraccion surreal y retorno de camara"]
  Collapse --> Boundary["Duracion: 6 s"]
  Boundary -->|Cambio de nivel| Cleanup["Retirar campo y efecto residual"]
  Cooldown["Recarga base: 75 s"] --> Ready["Disponible de nuevo"]
```

La habilidad toma como referencia la escala y el disco de un agujero negro
supermasivo: horizonte oscuro, disco de acrecion asimetrico con capas cercanas y
lejanas, anillo de fotones, chorros polares violeta y ondas de lente. La animacion
abre de forma progresiva y colapsa al final. El campo dura 6 s, se elimina al
cambiar de nivel y la recarga reinicia al iniciar una partida nueva. Su
recarga base es de 75 s; las mejoras y maestrias existentes aun pueden reducirla.
La refraccion se limita a una copia pequena del area visible alrededor del
horizonte; los enemigos y el terreno se curvan y dejan ecos sutiles. El disco
presenta nudos de plasma variables y los chorros expulsan pulsos de choque.
El sonido de activacion combina subgraves, ruido filtrado y armonicos suaves,
sin tonos cuadrados ni siseos estridentes. No se modificaron el dano por
enemigo ni su alcance global.

## 9. Titán Despierto — transformacion visual

```mermaid
flowchart LR
  Trigger["Activar Titán"] --> Crown["Cuernos y armadura demoniaca"]
  Crown --> Pulse["Ondas de impacto visibles"]
  Pulse --> Screen["Velo carmesi y marca de ascension"]
  Screen --> Return["Fin de transformacion"]
```

La transformacion hace mas visibles las placas y espinas, añade una corona
asimetrica y sincroniza una onda expansiva con los pulsos que ya existen.
Tambien tiene un sonido de activacion propio y un estado visual carmesi en el
boton. Dano, proteccion, duracion y recarga permanecen iguales.

## 10. Secuencia de implementacion

**Avance:** la direccion artistica, las 17 pieles y las tres superficies del
mapa ya tienen su primera pasada visual. El suelo combina manchas verdes
saturadas, alturas, hojas, flores y huellas temporales; la ruta de campana serpentea por
filas alternas sin reordenar niveles ni modificar su progreso. La ruta se
comprobo en escritorio y movil, y se verifico que movimiento reducido elimina
animaciones y transiciones del mapa. Eclipse Absoluto ya incluye lente
gravitacional con ecos de imagen, plasma turbulento, chorros con pulsos de
choque y audio sintetizado cinematografico. Las serpientes tienen siluetas mas
irregulares y Titán muestra espinas, cuernos y ondas de impacto; sus mecanicas no
cambiaron. Queda pendiente la revision de calidad grafica baja.

1. [x] Acordar direccion artistica y alcance de las superficies del mapa.
2. [x] Aplicar paletas y rasgos visuales a las 17 pieles en `drawDemon`.
3. [x] Verificar sintaxis, arranque y render distinto de las 17 vistas previas.
4. [x] Pulir suelo y limites de la arena, manteniendo el contraste del combate.
5. [x] Alinear el radar con la paleta y lenguaje visual del HUD.
6. [x] Pulir el mapa de campana sin cambiar niveles ni progreso.
7. [ ] Verificar la presentacion con calidad grafica baja.
8. [x] Dar profundidad cinematografica a Eclipse Absoluto.
9. [x] Limitar Eclipse Absoluto a una oleada y ajustar su duracion y recarga.
10. [x] Anadir refraccion gravitacional, turbulencia y choques en los chorros.
11. [x] Modernizar los efectos de audio sintetizados del juego.
12. [x] Dar siluetas asimetricas y rasgos demoniacos a las serpientes.
13. [x] Mejorar la presentacion de Titán sin modificar sus mecanicas.
14. [x] Añadir obstáculos circulares funcionales a los escenarios.
15. [x] Escalonar reconstrucciones al cambiar orientación.
16. [x] Limitar la captura de refracción de Eclipse por fotograma.
17. [x] Añadir pilares y ruinas con colisión rectangular.
18. [x] Diferenciar iluminación y suelo en cinco temas de escenarios.
19. [x] Conectar los ajustes de rendimiento con la escala real del canvas.

### Archivos de referencia

- `outputs/index.html`: estructura de las vistas, radar y coleccion.
- `outputs/game.js`: render de serpientes, terreno, radar, mapa y habilidades.
- `outputs/styles.css`: presentacion responsive de las vistas y controles.
- `outputs/service-worker.js`: version de cache; actualizarla solo si se cambian
  recursos publicados dentro de `outputs/`.

## 11. Ajustes graficos y equipos modestos

```mermaid
flowchart LR
  Settings["Ajustes guardados"] --> Quality["Calidad: limites de enemigos, disparos y particulas"]
  Settings --> Resolution["Escala 50-100%: tamaño interno del canvas"]
  Settings --> Motion["Movimiento reducido: camara, sacudida y destellos"]
  Settings --> FPS["Contador FPS visible"]
  Settings --> Radar["Minimapa: pausa de dibujo cuando esta oculto"]
  Quality --> Resize["resize: recrear terreno solo si cambia su escala o tamano"]
  Resolution --> Resize
  Resize --> Theme["Conservar tema actual del mapa"]
```

La opcion de resolucion escala el buffer interno del canvas, no la interfaz ni
las dimensiones logicas del mundo. En equipos modestos, el perfil bajo limita
la escala, el terreno, el radar y los efectos; no elimina contenido del mapa.
Cambiar audio, contraste, minimapa, FPS o movimiento no debe reconstruir la
textura procedural. El contador de FPS es solo informativo y no limita la
frecuencia del monitor.

El movimiento reducido evita el zoom cinematografico de Eclipse, la sacudida de
camara y atenúa los destellos; conserva las mecanicas y el movimiento de las
entidades. La prueba de arranque verifica estas opciones, la escala interna y
que el tema ambiental no cambie al ajustar la calidad.
