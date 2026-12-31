# Dependencies

Licenses of everything bundled in the site are in the [third-party notices](../THIRD_PARTY_NOTICES.md).

| Package                           | Why                                                                       |
| --------------------------------- | ------------------------------------------------------------------------- |
| `react`                           | Interface and, through React Three Fiber, the scene graph                 |
| `react-dom`                       | Renders the interface in the browser                                      |
| `three`                           | 3D rendering (WebGL2)                                                     |
| `@react-three/fiber`              | React renderer for three.js: the scene as components, work in `useFrame`  |
| `@react-three/drei`               | Camera controls, shared views and lines for the scene                     |
| `zustand`                         | App state shared by the scene and the interface (player, camera, helpers) |
| `wouter`                          | Small router for the site's pages                                         |
| `@fontsource/shippori-mincho`     | Shippori Mincho, the one typeface (SIL OFL), served from the bundle       |
| `@commitlint/cli`                 | Checks commit messages                                                    |
| `@commitlint/config-conventional` | Conventional Commits rules for commitlint                                 |
| `@playwright/test`                | Browser tests                                                             |
| `@types/node`                     | Node types for config files and scripts                                   |
| `@types/react`                    | React types                                                               |
| `@types/react-dom`                | React DOM types                                                           |
| `@types/three`                    | three.js types                                                            |
| `@vitejs/plugin-react`            | React support in Vite                                                     |
| `husky`                           | Runs the check and the commit-message rules as git hooks                  |
| `oxlint`                          | Linter                                                                    |
| `prettier`                        | Formatter                                                                 |
| `typescript`                      | Type checking                                                             |
| `vite`                            | Dev server and build                                                      |
