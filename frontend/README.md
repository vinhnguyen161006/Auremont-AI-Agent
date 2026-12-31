# Frontend

React 19, TypeScript and Vite. One application serves visitors, customers, Sales and Admins; the role in the token
decides which routes open.

```bash
cp .env.example .env     # VITE_API_URL, default http://localhost:8000/api/v1
npm ci
npm run dev              # http://localhost:5173
npm run lint
npm test
npm run build            # type-check, then build into dist/
```

| Folder | Content |
| --- | --- |
| `src/api` | One client per backend area; `client.ts` adds the token and refreshes it |
| `src/routes` | Pages. `admin/` and `sale/` load on demand |
| `src/components` | Shared components |
| `src/context`, `src/hooks` | Sign-in, theme and visitor session state |
| `src/styles` | Global and per-area CSS |

`VITE_API_URL` is fixed at build time, so rebuild after changing it. There are no automated tests yet.
