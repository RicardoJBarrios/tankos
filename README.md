# TankOS

Monorepositorio Nx para aplicaciones y bibliotecas TypeScript y Angular, y la futura gestión de Firebase.

## Requisitos

- Node.js 26 LTS, versión 26.13.0 o posterior de la rama 26. Con nvm: `nvm install && nvm use`.
- pnpm 11.17.0, fijado en `packageManager`.

```sh
pnpm install --frozen-lockfile
pnpm nx show projects
```

## Desarrollo

Crear aplicaciones y bibliotecas con los generadores de Nx. Consultar sus opciones antes de generar:

```sh
pnpm nx list @nx/angular
pnpm nx generate @nx/angular:application --help
pnpm nx generate @nx/angular:library --help
```

Ejecutar las tareas a través de Nx, por ejemplo `pnpm nx run-many -t build lint test`. Actualizar Nx y sus plugins coordinadamente mediante `pnpm nx migrate`.

El SDK modular de Firebase está integrado: desarrollo local usa `demo-tankos` y sus emuladores; los builds de producción usan la app web registrada en el proyecto real `tankos`. La configuración web es pública y las reglas locales siguen denegando acceso por defecto. Consulta [docs/firebase/README.md](docs/firebase/README.md); no se crearon ni modificaron recursos remotos.
