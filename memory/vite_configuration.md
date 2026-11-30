---
name: Vite Configuration
description: Configuración para el proyecto Vite para usar el puerto 4000 y permitir accesibilidad en la red.
type: project
---
Configuración del archivo vite.config.js para establecer el puerto.

```javascript
server: {
    port: 4000, // Especifica el puerto a usar
    host: true,  // Permite acceso en la red
}
```