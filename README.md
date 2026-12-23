<!-- portfolio-language-guide -->
# next-ecommerce

**English** · [Deutsch](#deutsch) · [Français](#français)

Explore the next-ecommerce source code and existing documentation. · JavaScript

<details>
<summary>Deutsch</summary>

## Deutsch

Quellcode und vorhandene Dokumentation von next-ecommerce entdecken. · JavaScript

</details>

<details>
<summary>Français</summary>

## Français

Découvrir le code source et la documentation existante de next-ecommerce. · JavaScript

</details>

---

This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `pages/index.js`. The page auto-updates as you edit the file.

[API routes](https://nextjs.org/docs/api-routes/introduction) can be accessed on [http://localhost:3000/api/hello](http://localhost:3000/api/hello). This endpoint can be edited in `pages/api/hello.js`.

The `pages/api` directory is mapped to `/api/*`. Files in this directory are treated as [API routes](https://nextjs.org/docs/api-routes/introduction) instead of React pages.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
# next-ecommerce

## Security configuration

This is an administrator-only portfolio app. Configure the following server-side
environment variables before enabling it; do not commit values:

- `ADMIN_EMAILS`: comma-separated exact Google email addresses permitted to administer the app. No default is allowed; missing configuration denies sign-in and API access. Google sign-in requires a verified email. Existing sessions are also rechecked by every protected API handler.
- `SECRET`, `GOOGLE_ID`, `GOOGLE_SECRET`, `MONGODB_URI`: existing application settings.
- `S3_BUCKET`, `S3_REGION`, `S3_PUBLIC_BASE_URL`: your authorized storage bucket, region, and HTTPS image-serving URL. There is no hardcoded bucket or public URL. Grant the app only the necessary object permissions; the upload code does not request a public-read ACL. Configure authorized image delivery through your own bucket policy or CDN, and do not use another party's storage.
- `S3_ACCESS_KEY` and `S3_SECRET_ACCESS_KEY`: optional legacy credentials, supplied together through the environment. Prefer an appropriately scoped workload identity/role when available.

Image uploads accept at most five PNG, JPEG or WebP images and 10 MiB total;
the server uses file signature checks and generated names rather than supplied
extensions. Signature checks are not a full image decoder or malware scanner.
Clients should not assume a batch upload is atomic if storage fails.

Run `npm test` (Node.js 24) for dependency-free isolated security tests. They
exercise actual API modules with stubbed auth, database and storage; no live
Google, MongoDB or S3 services are contacted. A full application build and
integration test with authorized disposable services is still needed before
deployment.
