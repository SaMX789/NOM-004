# Usa una imagen base de Node.js
FROM node:20

# Establece el directorio de trabajo
WORKDIR /usr/src/app

# Copia el package.json y el package-lock.json
COPY package*.json ./

# Instala las dependencias
RUN npm install

# Copia el resto del código
COPY . .

# Compila la aplicación para producción
RUN npm run build

# Exponer el puerto que se usará
EXPOSE 3000

# Comando para ejecutar la aplicación
CMD ["npm", "start"]
