---
name: Docker Configuration
description: Mapeo de puertos en docker-compose.yml para el proyecto.
type: project
---
El puerto 4000 se mapea al puerto 3000 del contenedor:

```yaml
ports:
  - '4000:3000'
```
  docker-compose down
  docker-compose build
  docker-compose up
Verifica que el contenedor esté ejecutándose correctamente en este puerto.