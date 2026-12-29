# Framework support

Detectors match a library or framework pattern. They do not match a function because of its name.

| Pattern | Tier | Fixture |
| --- | --- | --- |
| JSX in `.js` files | 1 | `backend/src/__tests__/tier1.fixtures.test.ts` parses `App.js` |
| Express `router.METHOD`, `Router()`, mounts | 1 | same file, route registration |
| `router.route(path).get().post(middleware..., handler)` and `asyncHandler` / `catchAsync` / `wrap` | 1 | same file |
| React Router `<Link>`, `<NavLink>`, `<Navigate>`, `<Route>`, `createBrowserRouter` JSX children | 1 | same file |
| `fetch`, `axios(config)`, `axios.get`, `axios.create({ baseURL })` | 1 | same file |
| Redux Toolkit Query `createApi` / `injectEndpoints` / `builder.query` / `builder.mutation` and `useXxxQuery` / `useXxxMutation` | 1 | same file |
| TanStack Query `useQuery` / `useMutation` `queryFn`, SWR `useSWR` | 1 | same file |
| Mongoose `mongoose.model`, including `save` on a document created with `new Model()` | 1 | `backend/src/__tests__/evidence.extractors.test.ts` and `tier1.fixtures.test.ts` |
| Handler wrappers `asyncHandler` / `catchAsync` / `wrap` keep the outer function name | 1 | `tier1.fixtures.test.ts` |
| RTK Query constant URLs and mutation triggers called from another file | 1 | `tier1.fixtures.test.ts` |
| Prisma `new PrismaClient()` then `prisma.model.operation` | 1 | tier1 fixture |
| Sequelize `sequelize.define` | 1 | tier1 extractor |
| knex, `pg` `Pool.query`, `mysql2` | 1 | tier1 extractor |
| stripe, paypal, nodemailer, twilio, resend, mailgun, SendGrid, firebase-admin, AWS SES/SNS | 1 | tier1 fixture |
| `res.redirect` only when `res` is a function parameter | 1 | tier1 extractor |

Tier 2 (not in this build): Next.js, NestJS, Fastify, Koa, TypeORM.

Tier 3 is listed in `docs/IDEAS.md`.
