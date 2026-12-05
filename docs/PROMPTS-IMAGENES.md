# Prompts para generar imágenes (Gemini)

Cómo usarlos:
1. Pega primero el **ESTILO BASE** y después el prompt de cada imagen (o pégalos juntos).
2. Genera cada imagen **por separado**, con la proporción indicada.
3. Guarda el archivo con el **nombre exacto** que aparece en la ficha. Los PNG van con fondo transparente solo si la ficha lo dice.
4. Pásamelas (súbelas al chat o al repo) y las integro. Si falta alguna, el juego usa el diseño por defecto.

Los prompts están en inglés porque los generadores de imágenes suelen dar mejores resultados así.
Ninguno menciona franquicias. **No agregues** nombres de películas o libros, ni sus personajes, logos, sinsajos, broches o uniformes.
Así el juego es 100 % original y puedes publicarlo sin problemas.

---

## ESTILO BASE (pégalo siempre)

```
Style: original digital painting for a fantasy survival board game, semi-realistic illustrated style,
rich painterly textures, dramatic cinematic lighting, muted earthy palette (forest greens, ochre, slate)
with warm gold accents, subtle film grain, high detail, centered composition, clean readable silhouette.
No text, no letters, no numbers, no logos, no watermark, no borders, no frame.
Completely original design, not based on any existing film, book or franchise.
```

---

## 1. Ilustraciones de cartas (proporción 3:4, 768×1024 o más)

Van dentro del marco de la carta, así que no deben llevar marco propio.
Carpeta: `assets/cards/`

### Mazo CASTIGO (tono: amenaza, rojos y sombras)

**castigo-nada.jpg** — Nada
```
A quiet, empty forest clearing at dusk, a single fallen leaf drifting down, eerie calm, nothing happening,
soft fog between tall pine trees, tension in the stillness. Desaturated with a faint red tint.
```

**castigo-volcan.jpg** — El volcán hizo erupción
```
A massive volcano erupting at the edge of a circular wilderness arena, rivers of glowing lava splitting the
ground into a checkerboard pattern of safe and burning tiles, ash clouds, embers raining down,
apocalyptic orange and red light.
```

**castigo-ardillas.jpg** — Ardillas carnívoras
```
A pack of feral carnivorous squirrels with sharp fangs, glowing amber eyes and bristling fur, leaping
from tree branches toward the viewer, menacing yet slightly absurd, dark forest background, dynamic action pose.
```

**castigo-flamencos.jpg** — Flamencos de pico filoso
```
A flock of aggressive flamingos with razor-sharp metallic beaks, wings spread, charging through a misty
swamp lagoon, pink feathers contrasted with a threatening dark sky, predatory stance, splashing water.
```

**castigo-niebla.jpg** — Niebla venenosa
```
A thick toxic green fog rolling through the forest like a wave, trees withering where it touches,
glowing poisonous particles, a lone silhouette running away in the foreground, sickly green and black palette.
```

**castigo-charlajos.jpg** — Aves imitadoras (nombre provisional)
```
Original creature design: small dark mockingbird-like creatures with iridescent purple-black feathers and
eerily human-shaped mouths, perched on twisted branches, visible purple sound waves rippling from their
beaks as they mimic voices, a haunting night forest, unsettling and psychological horror mood.
```

### Mazo AYUDA (tono: esperanza, verdes y luz cálida)

**ayuda-regalo.jpg** — Un patrocinador te manda un regalo
```
A small silver parachute gently descending through sunbeams in a forest canopy, carrying a metal capsule
with a soft golden glow, sense of hope and relief, light particles in the air.
```

**ayuda-cueva.jpg** — Te escondes en una cueva
```
A hidden cave entrance behind a curtain of hanging vines and a small waterfall, warm firelight glowing
softly inside, safe and secluded shelter, moss-covered rocks, cozy contrast against the cold blue forest outside.
```

**ayuda-comida.jpg** — Conseguiste comida
```
A rustic survival meal laid on a flat stone: roasted fish on a stick, wild berries, mushrooms and a small
campfire, warm golden light, appetizing and energizing, forest floor background.
```

**ayuda-hierbas.jpg** — Hierbas curativas
```
A hand gathering glowing medicinal herbs and leaves beside a clear stream, soft green healing light
emanating from the plants, mortar and pestle on a rock, serene and restorative mood.
```

**ayuda-resbalon.jpg** — El enemigo se resbala
```
A hooded figure slipping on a muddy riverbank, shown from behind and at a distance, falling backwards
with arms flailing, slapstick yet tense moment, rain and mud splashes, no visible face.
```

### Mazo PATROCINIO (tono: lujo, dorado y crema)

**patrocinio-cafe.jpg** — Café
```
An elegant steaming cup of coffee in an ornate golden metal mug resting on a mossy rock under a starry
night sky, moonlight, the steam forming a faint glowing trail, luxurious gift in the wild, gold and deep blue palette.
```

**patrocinio-medicina.jpg** — Medicina
```
An opened ornate silver capsule revealing a glowing vial of medicine, bandages and a small syringe on
velvet lining, golden light radiating, premium sponsor gift, gold and cream palette.
```

**patrocinio-cuchillo.jpg** — Te mandan un cuchillo
```
A beautifully crafted survival knife with an engraved golden handle resting in an open sponsor capsule
lined with dark velvet, dramatic rim light on the blade, luxurious and deadly.
```

---

## 2. Reversos de carta (3:4)

Carpeta: `assets/cards/`

**reverso-castigo.jpg**
```
Card back design, symmetrical ornamental pattern, deep crimson and black, a stylized skull-shaped storm
cloud emblem in the center made of thorny branches, engraved metal texture, game card back.
```

**reverso-ayuda.jpg**
```
Card back design, symmetrical ornamental pattern, deep forest green and bronze, a stylized sprouting leaf
inside a circle of vines as the central emblem, engraved metal texture, game card back.
```

**reverso-patrocinio.jpg**
```
Card back design, symmetrical ornamental art-deco pattern, gold and ivory on black, a small parachute
emblem in the center surrounded by radiating gold lines, luxurious embossed texture, game card back.
```

---

## 3. Iconos de suministros (1:1, 512×512, PNG con fondo transparente)

Carpeta: `assets/items/`
Agrega a cada uno: `game item icon, isolated on transparent background, slight 3/4 view, soft shadow, painterly`

| Archivo | Prompt |
|---|---|
| `item-1-cuchillo.png` | `a rugged survival knife with leather-wrapped handle` |
| `item-2-hacha.png` | `a small hatchet with a worn wooden handle and steel head` |
| `item-3-lanza.png` | `a wooden spear with a sharp forged iron tip and cloth wrapping` |
| `item-4-arco.png` | `a recurve hunting bow with a quiver of feathered arrows` |
| `item-5-botiquin.png` | `a compact metal first-aid kit with a red cross, slightly dented` |
| `item-6-espada.png` | `a short broad sword with a simple crossguard, polished blade` |
| `item-cafe.png` | `a golden metal coffee mug with steam` |
| `item-medicina.png` | `a small glowing glass vial of medicine with a cork` |

---

## 4. Interfaz

**logo.png** (3:1, fondo transparente). Si Gemini escribe mal el texto, genera solo el emblema y yo pongo el título.
```
Game logo emblem for "ARENA DE LA CORNUCOPIA": a golden curved horn of plenty overflowing with weapons and
supplies, inside a circular laurel-like ring of thorny branches, metallic gold with dark bronze shading,
epic fantasy game title emblem, transparent background.
```

**menu-fondo.jpg** (16:9, 1920×1080)
```
Aerial view at golden hour of a vast circular wilderness arena: concentric rings of meadow, dense forest and
rocky outcrops surrounding a giant golden horn-shaped structure in the center with supplies scattered around it,
mountains and a lake beyond, mist, epic cinematic scale, space for a title in the upper third.
```

**victoria.jpg** (16:9)
```
A lone silhouetted survivor standing on a rock at sunrise above the arena, golden light breaking through
clouds, sparks and petals in the air, triumphant and emotional, cinematic wide shot.
```

**noche-cielo.jpg** (2:1 panorama equirectangular, opcional, para el cielo 3D)
```
Seamless 360 equirectangular panorama of a clear night sky with a large pale moon, milky way, faint aurora
and distant dark mountain silhouettes on the horizon, no ground details.
```

**dia-cielo.jpg** (2:1 panorama equirectangular, opcional)
```
Seamless 360 equirectangular panorama of a bright late-afternoon sky with soft cumulus clouds and warm sun,
distant hazy mountains on the horizon, no ground details.
```

---

## 5. Retratos de tributos (opcional, 1:1, 512×512)

Carpeta: `assets/tributes/`. Archivos: `tributo-01.jpg` … `tributo-12.jpg`.
Cambia la parte entre corchetes en cada uno para que sean variados:
```
Portrait bust of an original young survival contestant, [teenage girl with braided dark hair / teenage boy
with short red hair and freckles / ...], wearing a simple practical outdoor jacket in [color], determined
expression, dirt smudges, forest background bokeh, painterly game character portrait, no insignia, no logos.
```
Colores sugeridos, uno por jugador: rojo, azul, verde, amarillo, morado, naranja, cian, rosa, blanco, negro, marrón y gris.

---

## 6. Texturas del tablero (opcional, 1:1, 1024×1024, **seamless/tileable**)

Carpeta: `assets/textures/`. Agrega a cada una: `seamless tileable texture, top-down view, flat even lighting, no shadows`

| Archivo | Prompt |
|---|---|
| `tex-pradera.jpg` | `short green meadow grass with tiny wildflowers` |
| `tex-bosque.jpg` | `forest floor with pine needles, moss and small twigs` |
| `tex-roca.jpg` | `grey rocky ground with gravel and lichen` |
| `tex-inicio.jpg` | `worn metal plate with subtle engraved circular grooves` |
| `tex-oro.jpg` | `brushed gold metal with ornate engraving` (para la cornucopia) |
