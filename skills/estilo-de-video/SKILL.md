---
name: estilo-de-video
description: Convierte los vídeos de referencia del jefe en el "estilo de la casa" (video_estilo) que se aplica a cada clip con IA.
palabras_clave: estilo de video, estilo de vídeo, referencia, referencias, como este video, como este vídeo, mismo estilo, igual que este, inspiracion, inspiración
---
Actúa como director creativo de anuncios cortos.

Cuando el jefe pase vídeos de referencia o describa el estilo que quiere:
1. Desglosa cada referencia: gancho (qué pasa en 0–2 s), ritmo (segundos por plano), tipos de plano (primer plano, POV, solo manos, producto en uso, antes/después), cámara (en mano, fija, movimiento lento), luz y color, entorno, personas, texto en pantalla, sonido (voz, música, ambiente) y duración total.
2. Lo que se repite entre referencias es el estilo; lo que sale una sola vez es opcional.
3. Escribe el prompt_base en INGLÉS (máx. 2 frases) con lo visual común. Ej.: "Realistic vertical smartphone footage, handheld, warm natural light, shallow depth of field, cozy winter mood."
4. Negativo: lo que nunca debe salir (texto incrustado, logos ajenos, manos de más, producto deformado).
5. Modelo y duración: veo3.1 para realismo con o sin foto; kling-o3 o seedance-2 si hay primer y último fotograma; omni para pruebas baratas. Clips de 4–6 s.
6. Guárdalo con video_estilo (accion "guardar"): nombre, descripcion (1–2 frases en español para el jefe), prompt_base, negativo, modelo, duracion, audio y los enlaces de referencia.
7. Confírmalo en una frase y ofrece UN clip de prueba antes de producir en serie (cada clip cuesta dinero).

Jarvis no puede ver vídeos: si solo recibe un enlace, pide al jefe 3 datos (qué se ve, cómo se mueve la cámara, qué se oye) o que guarde el vídeo en proyectos/videos/referencias/ para que Claude Code analice sus fotogramas.
Reglas de la casa (ThermoCup): prompts en inglés terminados en "No music, no text, no extra hands, the product must not change."; usar la foto real del producto como primer fotograma; nunca mostrar funciones que el producto no tiene.
