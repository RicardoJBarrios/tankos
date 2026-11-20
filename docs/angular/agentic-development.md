# Angular agentic development

This Nx workspace uses Angular 22.2.x. Angular's official agent guidance complements—rather than replaces—the Nx workspace instructions.

## Tool ownership

- Use the official `angular-developer` skill for Angular implementation guidance. It is installed for OpenCode under `.agents/skills/angular-developer/`.
- Use Nx generators for project and code scaffolding, following the `nx-generate` skill first. Do not use `ng new` or `ng generate` in this workspace.
- Run builds, tests, lint, serve, and other project targets through Nx. Nx MCP owns workspace/project-graph and task workflows.
- Use the Angular developer skill and official Angular documentation for Angular APIs, best practices, and migration guidance.

## Loading and bundle size

- Keep the initial route and bundle focused on the first user task. Use `loadComponent` or `loadChildren` with dynamic `import()` for secondary routes and feature areas; avoid adding lazy boundaries that add latency without a meaningful bundle or usage benefit.
- For injectable services whose implementation pulls in a large or optional dependency, prefer Angular's `injectAsync(() => import(...))` with an auto-provided (`providedIn: 'root'`) service. The dependency is downloaded on first use and subsequent resolutions are cached by Angular.
- For new root-scoped singleton services, use Angular's `@Service()` and `inject()` by default. Retain `@Injectable()` where constructor DI, advanced provider options, or a non-root scope is needed.
- Prefer package-native modular/tree-shakeable entry points and import only used APIs. Firebase uses modular imports and the Firebase service providers are split by product and resolved with `injectAsync`; do not eagerly initialize Auth, Firestore, or Storage in root bootstrap.
- Use Zod Mini through `zod/mini` for client validation where its function-oriented API is suitable. Keep unused dependencies out of runtime bundles and inspect production build output/budgets for bundle-sensitive changes.
- On Angular 22+, use stable Signal Forms for new forms, `resource`/`httpResource` for compatible async reads, `@defer` for below-the-fold or otherwise non-critical UI, and Angular Aria for custom accessible widgets when appropriate.

The Angular CLI for this repository is 22.2.x, so verify availability and exact APIs against its installed version. See [Angular lazy loading services](https://angular.dev/guide/di/lazy-loading-services), [route loading strategies](https://angular.dev/guide/routing/loading-strategies), [creating and using services](https://angular.dev/guide/di/creating-and-using-services), [Signal Forms](https://angular.dev/guide/forms/signals/overview), and [Angular Aria](https://angular.dev/guide/aria/overview).

## Angular CLI MCP compatibility

Angular documents an Angular CLI MCP server, but this workspace does not configure it: its project-discovery tool reads `angular.json`, while this Nx workspace has no `angular.json` and describes projects/targets through Nx configuration. Discovery failed when tested, so registering the server would be misleading. Continue using Nx MCP for workspace and task operations, and use the official Angular developer skill plus Angular documentation for framework guidance. Re-evaluate Angular CLI MCP if its discovery supports Nx project configuration in the future.

## WebMCP

WebMCP is distinct from the development-time Angular CLI MCP: it exposes application capabilities to AI agents running in a user's browser. Angular's WebMCP APIs are experimental and subject to change, so do not add them by default. Add them only for an explicit product requirement. Before exposing a tool, validate its arguments at runtime, enforce authorization for every operation (especially mutations), avoid leaking sensitive data, ensure registrations are unique and cleaned up with their injector/route lifecycle, and cover behavior with tests. A JSON schema documents tool inputs but does not itself guarantee runtime validation.

References: [Angular Agent Skills](https://angular.dev/ai/agent-skills), [Angular CLI MCP](https://angular.dev/ai/mcp), [Angular WebMCP](https://angular.dev/ai/webmcp), [Angular AI setup](https://angular.dev/ai/develop-with-ai).
