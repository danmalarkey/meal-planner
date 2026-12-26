# Save to Meal Planner

The toolbar action reads the structured recipe from the active tab when clicked. In Chrome it opens **Review recipe** beside the original page. The panel uses the Meal Planner sign-in from the same Chrome profile and shows the destination household before saving. The extension checks the connection when first installed, so anyone who needs to sign in can do it before capturing a recipe.

## Try it locally

From `apps/web`, run `npm start` and `npm run build:extension`. The unpacked extension is in `dist/recipe-extension/local` and connects to `http://localhost:4300`.

- **Chrome** — Open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and select the `local` folder. Open the local Meal Planner website in the same Chrome profile to sign in if needed. Pin **Save to Meal Planner (local)** and click it while viewing a recipe page. The local build expects Meal Planner’s development Supabase project.
- **Safari on Mac** — Run `npm run build:extension -- local safari` and load `dist/recipe-extension/local-safari` using Safari’s temporary extension loader. This build opens the review drawer in a Meal Planner tab. [Apple’s local testing instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

## Package for release

| Command | Meal Planner environment |
| --- | --- |
| `npm run build:extension -- local` | Local app |
| `npm run build:extension -- dev` | Hosted development |
| `npm run build:extension -- production` | Production |

Each output connects to one environment. Deploy the matching web app and `import-recipe` function before distributing its extension. For the Chrome Web Store, zip the Chrome `production` build with `manifest.json` at the archive root. Build Safari with `npm run build:extension -- production safari` and package `production-safari` into a signed containing app. [Apple’s packaging instructions](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
