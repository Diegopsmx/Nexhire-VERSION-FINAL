# Frontend de NexHire

Esta carpeta contiene la aplicación desarrollada con React, TypeScript y Vite.

Desde la raíz del proyecto, ejecuta `npm run dev` para iniciar el servidor de
desarrollo y `npm run check` para analizar el código y generar la compilación de
producción. Para ejecutar comandos solo del frontend desde esta carpeta, usa
`npm run dev`, `npm run lint` o `npm run build`.

## Estructura del código

- `src/main.tsx`: punto de entrada del navegador y estilos globales.
- `src/App.tsx`: estructura principal y dashboard administrativo.
- `src/components/AdminModule.tsx`: vistas reutilizables para administrar módulos.
- `src/components/LoginPage.tsx`: inicio de sesión del panel.
- `src/services/api.ts`: comunicación con la API de Django y protección CSRF.
- `src/App.css` y `src/index.css`: estilos de la aplicación y estilos globales.
- `src/assets/`: recursos del frontend.

Las carpetas `components`, `layouts`, `pages`, `routes` y `services` están
disponibles para futuras funciones. `components` y `services` ya contienen la
interfaz administrativa y su cliente de API.
