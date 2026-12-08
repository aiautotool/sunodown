# Rubic 0.1 demo

Standalone original HTML demo (all CSS, JavaScript, scanner, solver and lessons in public/index.html).
This is a temporary isolated deployment in branch rubic-demo. No calendar Worker config is changed.
Deploy from this folder with `npx wrangler deploy --config wrangler.toml` using an authorized Cloudflare token.
GitHub Actions uses CLOUDFLARE_API_TOKEN or CF_API_TOKEN. The token must permit deployment of Worker rubic and its custom domain.
Camera needs HTTPS and physical-device testing. This standalone version executes the solver on the main thread and omits the modular build's service worker.
